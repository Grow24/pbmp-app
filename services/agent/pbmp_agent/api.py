"""FastAPI is the only door. Channels call this. They do not call the MCP server or LiteLLM."""

import os
import secrets
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from pbmp_agent import __version__
from pbmp_agent.definitions import AGENTS, AgentDefinition
from pbmp_agent.graph import run_agent
from pbmp_agent.llm import llm_mode
from pbmp_agent.mcp_client import call_registered_tool

def setup_telemetry(application: FastAPI) -> None:
    if os.environ.get("PBMP_OTEL", "").strip() != "local":
        return
    from opentelemetry import trace
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter

    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))
    trace.set_tracer_provider(provider)
    FastAPIInstrumentor.instrument_app(application)


@asynccontextmanager
async def lifespan(application: FastAPI):
    application.state.checkpointer = None
    url = os.environ.get("PBMP_CHECKPOINT_URL", "").strip()
    saver_cm = None
    if url:
        try:
            from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

            saver_cm = AsyncPostgresSaver.from_conn_string(url)
            saver = await saver_cm.__aenter__()
            await saver.setup()
            application.state.checkpointer = saver
        except Exception as error:
            application.state.checkpointer = None
            print(f"Checkpoint store is not available: {error}")
    try:
        yield
    finally:
        if saver_cm is not None and application.state.checkpointer is not None:
            await saver_cm.__aexit__(None, None, None)


app = FastAPI(title="PBMP Agent Service", version=__version__, lifespan=lifespan)
setup_telemetry(app)


class IntentionRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    user_id: str
    society_id: str
    thread_id: str | None = None


class IntentionResponse(BaseModel):
    agent_id: str | None = None
    intention: str | None = None
    authorized: bool
    tool: str | None = None
    result: str | None = None
    response: str


class HealthResponse(BaseModel):
    service: Literal["pbmp-agent-service"] = "pbmp-agent-service"
    version: str
    llm_mode: str
    agents: list[str]


def _expected_token() -> str:
    token = os.environ.get("PBMP_AGENT_TOKEN", "").strip()
    if not token:
        raise HTTPException(status_code=503, detail="PBMP_AGENT_TOKEN is not set.")
    return token


def require_channel_token(authorization: str | None) -> None:
    expected = _expected_token()
    presented = ""
    if authorization and authorization.lower().startswith("bearer "):
        presented = authorization[7:].strip()
    if not presented or not secrets.compare_digest(presented, expected):
        raise HTTPException(status_code=401, detail="The channel is not authorized.")


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        version=__version__,
        llm_mode=llm_mode(),
        agents=[agent.agent_id for agent in AGENTS],
    )


@app.get("/agents", response_model=list[AgentDefinition])
def agents(authorization: str | None = Header(default=None)) -> list[AgentDefinition]:
    require_channel_token(authorization)
    return list(AGENTS)


@app.post("/intentions", response_model=IntentionResponse)
async def intentions(
    body: IntentionRequest,
    authorization: str | None = Header(default=None),
) -> IntentionResponse:
    require_channel_token(authorization)
    state = await run_agent(
        body.message,
        body.user_id,
        body.society_id,
        mode=llm_mode(),
        call_tool=call_registered_tool,
        thread_id=body.thread_id,
        checkpointer=getattr(app.state, "checkpointer", None),
    )
    return IntentionResponse(
        agent_id=state.get("agent_id"),
        intention=state.get("intention"),
        authorized=bool(state.get("authorized")),
        tool=state.get("tool"),
        result=state.get("tool_result"),
        response=state.get("response") or "",
    )


def main() -> None:
    import uvicorn

    host = os.environ.get("PBMP_AGENT_HOST", "127.0.0.1")
    port = int(os.environ.get("PBMP_AGENT_PORT", "8091"))
    uvicorn.run("pbmp_agent.api:app", host=host, port=port)


if __name__ == "__main__":
    main()
