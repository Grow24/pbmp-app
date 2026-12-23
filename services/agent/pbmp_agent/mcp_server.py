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


if "get_project_actuals" in bound_tool_names():

    @mcp.tool
    async def get_project_actuals(user_id: str, society_id: str, project_id: str) -> str:
        """Read stored budget and actual cost for one project. This is not a live finance feed."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("get_project_actuals", {"project_id": project_id.strip()})


if "get_project_risks" in bound_tool_names():

    @mcp.tool
    async def get_project_risks(user_id: str, society_id: str, project_id: str, limit: int = 5) -> str:
        """Read stored risks for one project. Do not invent a risk."""
        _guard(user_id, society_id)
        return await call_pbmp_tool(
            "get_project_risks",
            {"project_id": project_id.strip(), "limit": min(max(int(limit), 1), 20)},
        )


if "get_project_benefits" in bound_tool_names():

    @mcp.tool
    async def get_project_benefits(user_id: str, society_id: str, project_id: str) -> str:
        """Read stored benefits for one project. Amounts are the stored case."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("get_project_benefits", {"project_id": project_id.strip()})


if "get_sales" in bound_tool_names():

    @mcp.tool
    async def get_sales(
        user_id: str,
        society_id: str,
        product_id: str,
        geography: str,
        start_date: str,
        end_date: str,
    ) -> str:
        """Read stored sales actuals and the stored target comparison. These rows are not a live finance feed."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("get_sales", {
            "product_id": product_id.strip(),
            "geography": geography.strip(),
            "start_date": start_date.strip(),
            "end_date": end_date.strip(),
        })


if "get_sales_forecast" in bound_tool_names():

    @mcp.tool
    async def get_sales_forecast(
        user_id: str,
        society_id: str,
        product_id: str,
        geography: str,
        start_date: str,
        end_date: str,
    ) -> str:
        """Read stored sales forecast rows. Do not present them as actuals."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("get_sales_forecast", {
            "product_id": product_id.strip(),
            "geography": geography.strip(),
            "start_date": start_date.strip(),
            "end_date": end_date.strip(),
        })


if "get_bye_law" in bound_tool_names():

    @mcp.tool
    async def get_bye_law(user_id: str, society_id: str, kind: str = "") -> str:
        """Read stored bye-law rows for this society. This is not a filed statute."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if kind.strip():
            arguments["kind"] = kind.strip()
        return await call_pbmp_tool("get_bye_law", arguments)


if "validate_rule" in bound_tool_names():

    @mcp.tool
    async def validate_rule(user_id: str, society_id: str, rule_id: str) -> str:
        """Look up one stored bye-law by rule id. This does not decide a legal dispute."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("validate_rule", {"society_id": society_id.strip(), "rule_id": rule_id.strip()})


if "create_ticket" in bound_tool_names():

    @mcp.tool
    async def create_ticket(user_id: str, society_id: str, title: str, opened_by: str = "") -> str:
        """Store one facility ticket. The title is the user's words."""
        _guard(user_id, society_id)
        return await call_pbmp_tool(
            "create_ticket",
            {"society_id": society_id.strip(), "title": title.strip(), "opened_by": (opened_by or user_id).strip()},
        )


if "modify_ticket" in bound_tool_names():

    @mcp.tool
    async def modify_ticket(user_id: str, society_id: str, ticket_id: str, title: str) -> str:
        """Change the title of one stored ticket. The title is the user's words."""
        _guard(user_id, society_id)
        return await call_pbmp_tool(
            "modify_ticket",
            {"society_id": society_id.strip(), "ticket_id": ticket_id.strip(), "title": title.strip()},
        )


if "cancel_ticket" in bound_tool_names():

    @mcp.tool
    async def cancel_ticket(user_id: str, society_id: str, ticket_id: str) -> str:
        """Mark one stored ticket as cancelled. Do not invent a ticket."""
        _guard(user_id, society_id)
        return await call_pbmp_tool(
            "cancel_ticket",
            {"society_id": society_id.strip(), "ticket_id": ticket_id.strip()},
        )


if "escalate_ticket" in bound_tool_names():

    @mcp.tool
    async def escalate_ticket(user_id: str, society_id: str, ticket_id: str) -> str:
        """Mark one stored ticket as escalated. Do not invent a ticket."""
        _guard(user_id, society_id)
        return await call_pbmp_tool(
            "escalate_ticket",
            {"society_id": society_id.strip(), "ticket_id": ticket_id.strip()},
        )


if "get_ticket_status" in bound_tool_names():

    @mcp.tool
    async def get_ticket_status(user_id: str, society_id: str, ticket_id: str = "") -> str:
        """Read stored tickets for this society. Do not invent a ticket."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if ticket_id.strip():
            arguments["ticket_id"] = ticket_id.strip()
        return await call_pbmp_tool("get_ticket_status", arguments)


if "calculate_dues" in bound_tool_names():

    @mcp.tool
    async def calculate_dues(user_id: str, society_id: str, unit_id: str = "") -> str:
        """Read stored dues. This is not a live ledger."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if unit_id.strip():
            arguments["unit_id"] = unit_id.strip()
        return await call_pbmp_tool("calculate_dues", arguments)


if "calculate_penalty" in bound_tool_names():

    @mcp.tool
    async def calculate_penalty(user_id: str, society_id: str, unit_id: str = "") -> str:
        """Apply the stored penalty rate to stored overdue dues. Do not pass an amount."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if unit_id.strip():
            arguments["unit_id"] = unit_id.strip()
        return await call_pbmp_tool("calculate_penalty", arguments)


if "get_payments" in bound_tool_names():

    @mcp.tool
    async def get_payments(user_id: str, society_id: str, unit_id: str = "") -> str:
        """Read stored payments. This is not a live ledger."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if unit_id.strip():
            arguments["unit_id"] = unit_id.strip()
        return await call_pbmp_tool("get_payments", arguments)


if "get_governance_rule" in bound_tool_names():

    @mcp.tool
    async def get_governance_rule(user_id: str, society_id: str, topic: str = "") -> str:
        """Read stored governance rules. This is not a live resolution."""
        _guard(user_id, society_id)
        arguments = {"society_id": society_id.strip()}
        if topic.strip():
            arguments["topic"] = topic.strip()
        return await call_pbmp_tool("get_governance_rule", arguments)


if "search_knowledge" in bound_tool_names():

    @mcp.tool
    async def search_knowledge(user_id: str, society_id: str, query: str = "", limit: int = 5) -> str:
        """Search stored PBMP policies and manuals. Do not invent a policy that is not in the result."""
        _guard(user_id, society_id)
        return await call_pbmp_tool("search_knowledge", {"query": query.strip(), "limit": limit})


def main() -> None:
    host = os.environ.get("PBMP_MCP_HOST", "0.0.0.0")
    port = int(os.environ.get("PBMP_MCP_PORT", "8080"))
    mcp.run(transport="http", host=host, port=port, path="/mcp")


if __name__ == "__main__":
    main()
