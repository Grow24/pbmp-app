"""FastAPI is the only door. Channels call this. They do not call the MCP server or LiteLLM."""

import os
import secrets
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from pbmp_agent import __version__
from pbmp_agent.definitions import AGENTS, AgentDefinition
from pbmp_agent.factory import runnable_agents
from pbmp_agent.graph import run_agent
from pbmp_agent.harness import run_harness
from pbmp_agent.llm import llm_mode
from pbmp_agent.mcp_client import call_registered_tool
from pbmp_agent.spec import CAPABILITIES, public_specs

def setup_telemetry(application: FastAPI) -> None:
    mode = os.environ.get("PBMP_OTEL", "").strip()
    if not mode:
        return
    from opentelemetry import trace
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter

    if mode == "local":
        exporter = ConsoleSpanExporter()
    elif mode.startswith("http://") or mode.startswith("https://"):
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

        endpoint = mode if mode.rstrip("/").endswith("/v1/traces") else mode.rstrip("/") + "/v1/traces"
        exporter = OTLPSpanExporter(endpoint=endpoint)
    else:
        return
    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(exporter))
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
    application.state.queue = None
    valkey_url = os.environ.get("PBMP_VALKEY_URL", "").strip()
    if valkey_url:
        try:
            from pbmp_agent.queue import AgentQueue

            queue = AgentQueue(valkey_url)

            async def run_job(job: dict) -> dict:
                return await run_agent(
                    job["message"],
                    job["user_id"],
                    job["society_id"],
                    mode=llm_mode(),
                    call_tool=call_registered_tool,
                    thread_id=job.get("thread_id"),
                    checkpointer=application.state.checkpointer,
                )

            await queue.open(run_job)
            application.state.queue = queue
        except Exception as error:
            application.state.queue = None
            print(f"Valkey queue is not available: {error}")
    try:
        yield
    finally:
        queue_to_close = getattr(application.state, "queue", None)
        if queue_to_close is not None:
            await queue_to_close.close()
        if saver_cm is not None and application.state.checkpointer is not None:
            await saver_cm.__aexit__(None, None, None)


app = FastAPI(title="PBMP Agent Service", version=__version__, lifespan=lifespan)
setup_telemetry(app)


class IntentionRequest(BaseModel):
    message: str = Field(min_length=1, max_length=16000)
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


class HarnessRequest(BaseModel):
    message: str = Field(min_length=1, max_length=16000)
    user_id: str
    thread_id: str | None = None


class HarnessResponse(BaseModel):
    ok: bool
    needs_approval: bool = False
    response: str
    agent_id: str | None = None
    specs: list[dict] = Field(default_factory=list)


class HealthResponse(BaseModel):
    service: Literal["pbmp-agent-service"] = "pbmp-agent-service"
    version: str
    llm_mode: str
    agents: list[str]
    harness: bool = True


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
    return runnable_agents()


@app.post("/intentions", response_model=IntentionResponse)
async def intentions(
    body: IntentionRequest,
    authorization: str | None = Header(default=None),
) -> IntentionResponse:
    require_channel_token(authorization)
    queue = getattr(app.state, "queue", None)
    if queue is not None:
        from uuid import uuid4

        try:
            state = await queue.submit({
                "job_id": str(uuid4()),
                "message": body.message,
                "user_id": body.user_id,
                "society_id": body.society_id,
                "thread_id": body.thread_id,
            })
        except TimeoutError as error:
            raise HTTPException(status_code=504, detail=str(error)) from error
        except Exception as error:
            print(f"Valkey job failed, running the agent directly: {error}")
            queue = None
    if queue is None:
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
        tool=state.get("tool") or None,
        result=state.get("tool_result") or None,
        response=state.get("response") or "",
    )


@app.get("/harness/specs")
def harness_specs(authorization: str | None = Header(default=None)) -> dict:
    require_channel_token(authorization)
    return {
        "capabilities": [{"id": item[0], "name": item[1]} for item in CAPABILITIES],
        "agents": public_specs(),
    }


@app.post("/harness", response_model=HarnessResponse)
async def harness(
    body: HarnessRequest,
    authorization: str | None = Header(default=None),
) -> HarnessResponse:
    require_channel_token(authorization)
    try:
        result = await run_harness(
            body.message,
            body.user_id,
            body.thread_id or body.user_id,
            checkpointer=getattr(app.state, "checkpointer", None),
        )
    except Exception as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return HarnessResponse(
        ok=bool(result.get("ok")),
        needs_approval=bool(result.get("needs_approval")),
        response=str(result.get("response") or ""),
        agent_id=result.get("agent_id"),
        specs=result.get("specs") or [],
    )


def main() -> None:
    import uvicorn

    host = os.environ.get("PBMP_AGENT_HOST", "127.0.0.1")
    port = int(os.environ.get("PBMP_AGENT_PORT", "8091"))
    uvicorn.run("pbmp_agent.api:app", host=host, port=port)


if __name__ == "__main__":
    main()
