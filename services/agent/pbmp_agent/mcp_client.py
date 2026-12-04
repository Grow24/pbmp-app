"""The agent calls FastMCP when PBMP_MCP_URL is set. Otherwise it calls the existing Node server."""

import os

from pbmp_agent.pbmp_call import call_pbmp_tool


def _text_from_result(result) -> str:
    data = getattr(result, "data", None)
    if isinstance(data, str) and data.strip():
        return data
    content = getattr(result, "content", None) or []
    parts = []
    for block in content:
        text = getattr(block, "text", None)
        if text is None and isinstance(block, dict):
            text = block.get("text")
        if text:
            parts.append(text)
    if parts:
        return "\n".join(parts)
    if data is not None:
        return str(data)
    return str(result)


async def call_fastmcp_tool(url: str, name: str, arguments: dict, user_id: str, society_id: str) -> str:
    from fastmcp import Client

    payload = dict(arguments)
    payload["user_id"] = user_id
    payload["society_id"] = society_id
    async with Client(url) as client:
        result = await client.call_tool(name, payload)
    return _text_from_result(result)


async def call_registered_tool(name: str, arguments: dict, user_id: str, society_id: str) -> str:
    url = os.environ.get("PBMP_MCP_URL", "").strip()
    if url:
        return await call_fastmcp_tool(url, name, arguments, user_id, society_id)
    return await call_pbmp_tool(name, arguments)
