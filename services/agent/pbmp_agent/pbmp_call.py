"""Call the existing PBMP canvas MCP server. This process does not write SQL."""

import json
import os
from pathlib import Path

from mcp import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client

ALLOWED_ARGUMENTS = {
    "list_projects": {"limit", "offset"},
    "get_project": {"project_id"},
    "get_project_actuals": {"project_id"},
    "get_project_risks": {"project_id", "limit"},
    "get_project_benefits": {"project_id"},
    "get_sales": {"product_id", "geography", "start_date", "end_date"},
    "get_sales_forecast": {"product_id", "geography", "start_date", "end_date"},
    "get_bye_law": {"society_id", "kind"},
    "validate_rule": {"society_id", "rule_id"},
    "create_ticket": {"society_id", "title", "opened_by"},
    "get_ticket_status": {"society_id", "ticket_id"},
    "modify_ticket": {"society_id", "ticket_id", "title"},
    "cancel_ticket": {"society_id", "ticket_id"},
    "escalate_ticket": {"society_id", "ticket_id"},
    "calculate_dues": {"society_id", "unit_id"},
    "get_payments": {"society_id", "unit_id"},
    "calculate_penalty": {"society_id", "unit_id"},
    "get_governance_rule": {"society_id", "topic"},
    "search_knowledge": {"query", "limit"},
}


def _root() -> Path:
    configured = os.environ.get("PBMP_ROOT", "").strip()
    if configured:
        return Path(configured)
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "server" / "mcp-pbmp.js").is_file():
            return parent
    return Path.cwd()


def _tool_text(result) -> str:
    parts: list[str] = []
    for block in getattr(result, "content", None) or []:
        text = getattr(block, "text", None)
        if text:
            parts.append(text)
    body = "\n".join(parts).strip()
    if getattr(result, "is_error", None) or getattr(result, "isError", False):
        raise RuntimeError(body or "PBMP tool failed")
    return body or "{}"


async def call_pbmp_tool(name: str, arguments: dict) -> str:
    allowed = ALLOWED_ARGUMENTS.get(name)
    if allowed is None:
        raise PermissionError(f"{name} is not a bound PBMP tool.")
    payload = {key: arguments[key] for key in allowed if key in arguments and arguments[key] is not None}
    script = _root() / "server" / "mcp-pbmp.js"
    params = StdioServerParameters(
        command=os.environ.get("PBMP_NODE", "node"),
        args=[str(script)],
        cwd=str(_root()),
        env=os.environ.copy(),
    )
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool(name, payload)
    return _tool_text(result)


def parse_tool_json(body: str) -> dict:
    try:
        parsed = json.loads(body)
    except json.JSONDecodeError:
        return {"text": body}
    return parsed if isinstance(parsed, dict) else {"value": parsed}
