"""One PBMP graph. The model interprets and phrases. PBMP validates, authorizes, and calls the tool."""

import asyncio
import json
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from pbmp_agent.auth import AuthorizationError, authorize
from pbmp_agent.definitions import BOUND_INTENTION_TOOLS
from pbmp_agent.intention import IntentionProposal, StructuredIntention, UserContext
from pbmp_agent.llm import formulate, interpret


class AgentState(TypedDict, total=False):
    message: str
    user_id: str
    society_id: str
    mode: str
    agent_id: str
    intention: str
    project_id: str | None
    product_id: str | None
    geography: str | None
    start_date: str | None
    end_date: str | None
    title: str | None
    ticket_id: str | None
    unit_id: str | None
    rule_id: str | None
    topic: str | None
    limit: int
    offset: int
    tool: str
    tool_result: str
    response: str
    authorized: bool
    error: str


def build_graph(call_tool, checkpointer=None):
    async def receive(state: AgentState) -> AgentState:
        # Clear sticky checkpoint fields so a prior unsupported turn cannot
        # poison the next WhatsApp or chat message on the same thread.
        return {
            "message": state.get("message", "").strip(),
            "error": "",
            "tool": "",
            "tool_result": "",
            "response": "",
            "authorized": False,
            "agent_id": "",
            "intention": "",
        }

    async def interpret_intention(state: AgentState) -> AgentState:
        try:
            proposal: IntentionProposal = await asyncio.to_thread(
                interpret, state["message"], state.get("mode")
            )
        except Exception as error:
            detail = str(error).strip() or error.__class__.__name__
            return {
                "intention": "unsupported",
                "error": f"The intention list could not be read. {detail}",
                "authorized": False,
            }
        return {
            "intention": proposal.intention,
            "project_id": proposal.project_id,
            "product_id": proposal.product_id,
            "geography": proposal.geography,
            "start_date": proposal.start_date,
            "end_date": proposal.end_date,
            "title": proposal.title,
            "ticket_id": proposal.ticket_id,
            "unit_id": proposal.unit_id,
            "rule_id": proposal.rule_id,
            "topic": proposal.topic,
            "limit": proposal.limit or 5,
            "offset": proposal.offset or 0,
        }

    async def validate(state: AgentState) -> AgentState:
        if state.get("error"):
            return {}
        if state.get("intention") == "unsupported":
            return {
                "error": (
                    "PBMP can answer stored project, society, ticket, sales, governance, and policy questions. "
                    "Try list projects, what are the bye-laws, or search the sales review policy."
                ),
                "authorized": False,
            }
        try:
            parsed = StructuredIntention.model_validate({
                "intention": state.get("intention"),
                "project_id": state.get("project_id"),
                "product_id": state.get("product_id"),
                "geography": state.get("geography"),
                "start_date": state.get("start_date"),
                "end_date": state.get("end_date"),
                "title": state.get("title"),
                "ticket_id": state.get("ticket_id"),
                "unit_id": state.get("unit_id"),
                "rule_id": state.get("rule_id"),
                "topic": state.get("topic"),
                "limit": state.get("limit") or 5,
                "offset": state.get("offset") or 0,
            })
        except Exception as error:
            return {"error": f"The intention is not one PBMP can run. {error}", "authorized": False}
        return {
            "intention": parsed.intention,
            "project_id": parsed.project_id,
            "product_id": parsed.product_id,
            "geography": parsed.geography,
            "start_date": parsed.start_date,
            "end_date": parsed.end_date,
            "title": parsed.title,
            "ticket_id": parsed.ticket_id,
            "unit_id": parsed.unit_id,
            "rule_id": parsed.rule_id,
            "topic": parsed.topic,
            "limit": parsed.limit,
            "offset": parsed.offset,
        }

    async def check_authorization(state: AgentState) -> AgentState:
        if state.get("error"):
            return {}
        try:
            agent = authorize(
                UserContext(user_id=state.get("user_id", ""), society_id=state.get("society_id", "")),
                StructuredIntention(
                    intention=state["intention"],
                    project_id=state.get("project_id"),
                    product_id=state.get("product_id"),
                    geography=state.get("geography"),
                    start_date=state.get("start_date"),
                    end_date=state.get("end_date"),
                    title=state.get("title"),
                    ticket_id=state.get("ticket_id"),
                    unit_id=state.get("unit_id"),
                    rule_id=state.get("rule_id"),
                    topic=state.get("topic"),
                    limit=state.get("limit") or 5,
                    offset=state.get("offset") or 0,
                ),
            )
        except AuthorizationError as error:
            return {"error": str(error), "authorized": False}
        return {"agent_id": agent.agent_id, "authorized": True}

    async def invoke_tool(state: AgentState) -> AgentState:
        if not state.get("authorized"):
            return {}
        intention = state["intention"]
        tool = BOUND_INTENTION_TOOLS.get(intention, intention)
        society_id = state.get("society_id", "")
        arguments: dict[str, Any] = {}
        if intention == "list_projects":
            arguments = {"limit": state.get("limit") or 5, "offset": state.get("offset") or 0}
        elif intention in {"get_project", "get_project_actuals", "get_project_benefits", "evaluate_project_status"}:
            arguments = {"project_id": state.get("project_id")}
        elif intention == "get_project_risks":
            arguments = {"project_id": state.get("project_id"), "limit": state.get("limit") or 5}
        elif intention == "retrieve_rights":
            arguments = {"society_id": society_id, "kind": "rights"}
        elif intention == "retrieve_obligations":
            arguments = {"society_id": society_id, "kind": "obligations"}
        elif intention == "retrieve_bye_law":
            arguments = {"society_id": society_id}
        elif intention == "validate_rule":
            arguments = {"society_id": society_id, "rule_id": state.get("rule_id")}
        elif intention == "raise_ticket":
            arguments = {"society_id": society_id, "title": state.get("title"), "opened_by": state.get("user_id")}
        elif intention == "retrieve_ticket_status":
            arguments = {"society_id": society_id, "ticket_id": state.get("ticket_id")}
        elif intention == "modify_ticket":
            arguments = {"society_id": society_id, "ticket_id": state.get("ticket_id"), "title": state.get("title")}
        elif intention in {"cancel_ticket", "escalate_ticket"}:
            arguments = {"society_id": society_id, "ticket_id": state.get("ticket_id")}
        elif intention in {"retrieve_dues", "calculate_penalty", "retrieve_payments"}:
            arguments = {"society_id": society_id, "unit_id": state.get("unit_id")}
        elif intention == "retrieve_governance_rule":
            arguments = {"society_id": society_id, "topic": state.get("topic")}
        elif intention == "retrieve_knowledge":
            arguments = {"query": state.get("topic") or state.get("message"), "limit": state.get("limit") or 5}
        elif intention in {"retrieve_sales", "retrieve_sales_forecast"}:
            arguments = {
                "product_id": state.get("product_id"),
                "geography": state.get("geography"),
                "start_date": state.get("start_date"),
                "end_date": state.get("end_date"),
            }
        arguments = {key: value for key, value in arguments.items() if value is not None}
        try:
            body = await call_tool(tool, arguments, state.get("user_id", ""), society_id)
        except Exception as error:
            return {"tool": tool, "error": str(error)}
        if intention == "evaluate_project_status":
            try:
                body = _status_from_stored_actuals(body, state.get("message", ""))
            except (ValueError, KeyError, TypeError) as error:
                return {"tool": "evaluate_project_status", "error": f"Stored actuals could not be read. {error}"}
            return {"tool": "evaluate_project_status", "tool_result": body}
        return {"tool": tool, "tool_result": body}

    async def phrase(state: AgentState) -> AgentState:
        if state.get("error"):
            return {"response": state["error"], "authorized": bool(state.get("authorized"))}
        text = await asyncio.to_thread(
            formulate, state["intention"], state.get("tool_result") or "", state.get("mode")
        )
        return {"response": text}

    graph = StateGraph(AgentState)
    graph.add_node("receive", receive)
    graph.add_node("interpret", interpret_intention)
    graph.add_node("validate", validate)
    graph.add_node("authorize", check_authorization)
    graph.add_node("invoke_tool", invoke_tool)
    graph.add_node("phrase", phrase)
    graph.set_entry_point("receive")
    graph.add_edge("receive", "interpret")
    graph.add_edge("interpret", "validate")
    graph.add_edge("validate", "authorize")
    graph.add_edge("authorize", "invoke_tool")
    graph.add_edge("invoke_tool", "phrase")
    graph.add_edge("phrase", END)
    return graph.compile(checkpointer=checkpointer)


def _status_from_stored_actuals(body: str, message: str) -> str:
    """Apply the PBMP status rule to numbers that came from get_project_actuals."""
    data = json.loads(body)
    actual = float(data["actual_cost"])
    budget = float(data["budget"])
    text = message.lower()
    approved = "variance" in text and "approv" in text
    if actual > budget * 1.1 and not approved:
        status = "Red"
    elif actual > budget:
        status = "Amber"
    else:
        status = "Green"
    return json.dumps({
        "status": status,
        "actual_cost": actual,
        "budget": budget,
        "variance_approved": approved,
        "source": "stored",
        "rule": "Red if actual_cost > budget * 1.10 and the variance is not approved. Amber if actual_cost > budget. Otherwise Green.",
    })


async def run_agent(
    message: str,
    user_id: str,
    society_id: str,
    *,
    mode: str,
    call_tool,
    thread_id: str | None = None,
    checkpointer=None,
) -> AgentState:
    graph = build_graph(call_tool, checkpointer)
    payload = {
        "message": message,
        "user_id": user_id,
        "society_id": society_id,
        "mode": mode,
        "authorized": False,
    }
    if checkpointer is None:
        return await graph.ainvoke(payload)
    # A saved checkpoint store rejects a call that has no thread id.
    thread = (thread_id or "").strip() or f"{user_id}:{society_id}"
    return await graph.ainvoke(payload, {"configurable": {"thread_id": thread}})
