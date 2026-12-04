"""FastMCP server. Tools are registered from bound agent definitions only."""

import os

from fastmcp import FastMCP

from pbmp_agent.auth import AuthorizationError, require_user
from pbmp_agent.definitions import bound_tool_names
from pbmp_agent.intention import UserContext
from pbmp_agent.pbmp_call import call_pbmp_tool

mcp = FastMCP("PBMP Tools")


def _guard(user_id: str, society_id: str) -> None:
    try:
        require_user(UserContext(user_id=user_id, society_id=society_id))
    except AuthorizationError as error:
        raise PermissionError(str(error)) from error


if "list_projects" in bound_tool_names():

    @mcp.tool
    async def list_projects(user_id: str, society_id: str, limit: int = 5, offset: int = 0) -> str:
        """List stored PBMP projects. Requires the authenticated user and society. Does not invent a project."""
        _guard(user_id, society_id)
        size = min(max(int(limit), 1), 20)
        start = max(int(offset), 0)
        return await call_pbmp_tool("list_projects", {"limit": size, "offset": start})


if "get_project" in bound_tool_names():

    @mcp.tool
    async def get_project(user_id: str, society_id: str, project_id: str) -> str:
        """Read one stored PBMP project by id. Use an id returned by list_projects."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("get_project", {"project_id": project_id.strip()})


def main() -> None:
    host = os.environ.get("PBMP_MCP_HOST", "0.0.0.0")
    port = int(os.environ.get("PBMP_MCP_PORT", "8080"))
    mcp.run(transport="http", host=host, port=port, path="/mcp")


if __name__ == "__main__":
    main()
