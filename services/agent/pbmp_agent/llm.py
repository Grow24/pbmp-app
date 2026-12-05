"""LLM calls go to LiteLLM aliases. They never receive a database password or SQL."""

import json
import os
import re

from pbmp_agent.intention import IntentionProposal

INTERPRET_INSTRUCTIONS = """Convert the user message into one JSON object for PBMP.
Allowed intention values are only "list_projects", "get_project", "get_project_actuals", "get_project_risks", and "get_project_benefits".
Use get_project_actuals for stored budget or spend. Use get_project_risks for risks. Use get_project_benefits for benefits.
Fields: intention (string), project_id (string or null), limit (integer or null), offset (integer or null).
If the user did not give a project id, project_id must be null. Do not invent one.
If the message is not one of those project reads, set intention to "unsupported".
Return JSON only."""

FORMULATE_INSTRUCTIONS = """Write a short answer using only the PBMP tool result in the user message.
Do not add amounts, dates, project ids, or statuses that are not in that result.
If the result says the project was not found, say that. Do not guess another project."""


def llm_mode() -> str:
    return os.environ.get("PBMP_LLM_MODE", "litellm").strip().lower()


def _chat(alias: str, instructions: str, message: str) -> str:
    base_url = os.environ.get("LITELLM_BASE_URL", "").strip()
    api_key = os.environ.get("LITELLM_MASTER_KEY", "").strip()
    if not base_url or not api_key:
        raise RuntimeError("LiteLLM is not configured. Set LITELLM_BASE_URL and LITELLM_MASTER_KEY.")
    from langchain_openai import ChatOpenAI

    model = ChatOpenAI(model=alias, base_url=base_url, api_key=api_key, temperature=0)
    reply = model.invoke([
        {"role": "system", "content": instructions},
        {"role": "user", "content": message},
    ])
    return str(reply.content or "")


def _json_object(text: str) -> dict:
    match = re.search(r"\{.*\}", text, re.DOTALL)
    raw = match.group(0) if match else text
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError("The interpreter did not return a JSON object.")
    return parsed


def interpret(message: str, mode: str | None = None) -> IntentionProposal:
    selected = mode or llm_mode()
    if selected == "deterministic":
        return _interpret_for_tests(message)
    proposal = IntentionProposal.model_validate(_json_object(_chat("pbmp-intention", INTERPRET_INSTRUCTIONS, message)))
    return proposal


def formulate(intention: str, tool_result: str, mode: str | None = None) -> str:
    selected = mode or llm_mode()
    if selected == "deterministic":
        return f"PBMP result for {intention}: {tool_result}"
    return _chat(
        "pbmp-communication",
        FORMULATE_INSTRUCTIONS,
        f"Intention: {intention}\nPBMP tool result:\n{tool_result}",
    ).strip()


def _interpret_for_tests(message: str) -> IntentionProposal:
    """Used by tests and by PBMP_LLM_MODE=deterministic. Not the production interpreter."""
    text = message.strip().lower()
    if "list" in text and "project" in text:
        return IntentionProposal(intention="list_projects")
    match = re.search(r"\bproject\s+([a-z0-9][a-z0-9_-]*)", text)
    project_id = match.group(1) if match else None
    if "actual" in text or "spend" in text:
        return IntentionProposal(intention="get_project_actuals", project_id=project_id)
    if "risk" in text:
        return IntentionProposal(intention="get_project_risks", project_id=project_id)
    if "benefit" in text:
        return IntentionProposal(intention="get_project_benefits", project_id=project_id)
    if project_id and any(word in text for word in ("get", "show", "read", "open", "status")):
        return IntentionProposal(intention="get_project", project_id=project_id)
    return IntentionProposal(intention="unsupported")
