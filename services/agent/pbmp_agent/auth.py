"""Authorization runs in PBMP code, before any tool call."""

from pbmp_agent.definitions import (
    BOUND_INTENTION_TOOLS,
    PROJECT_RECORD_INTENTIONS,
    SALES_INTENTIONS,
    AgentDefinition,
    specialist_for,
)
from pbmp_agent.intention import StructuredIntention, UserContext


class AuthorizationError(PermissionError):
    pass


def require_user(user: UserContext) -> None:
    if not user.user_id.strip() or not user.society_id.strip():
        raise AuthorizationError("Authenticated user id and society id are required.")


def authorize(user: UserContext, intention: StructuredIntention) -> AgentDefinition:
    require_user(user)
    agent = specialist_for(intention.intention)
    if agent is None:
        raise AuthorizationError(f"No PBMP agent is defined for {intention.intention}.")
    if not agent.tools_bound:
        raise AuthorizationError(
            f"{agent.agent_id} {agent.name} is defined, and its tools are not bound to a PBMP function yet."
        )
    tool = BOUND_INTENTION_TOOLS.get(intention.intention)
    if tool is None or tool not in agent.tools:
        raise AuthorizationError(f"{agent.agent_id} is not allowed to run {intention.intention}.")
    if intention.intention in PROJECT_RECORD_INTENTIONS and not (intention.project_id or "").strip():
        raise AuthorizationError("A project id is required. Call list_projects and use an id from that list.")
    if intention.intention in SALES_INTENTIONS and not _sales_fields(intention):
        raise AuthorizationError(
            "Sales need a product id, a geography, a start date, and an end date from the question."
        )
    if intention.intention == "raise_ticket" and not (intention.title or "").strip():
        raise AuthorizationError("Say what the ticket is for.")
    if intention.intention in {"modify_ticket", "cancel_ticket", "escalate_ticket"} and not (intention.ticket_id or "").strip():
        raise AuthorizationError("A ticket id is required, such as T-1001.")
    if intention.intention == "modify_ticket" and not (intention.title or "").strip():
        raise AuthorizationError("Say the new ticket title.")
    if intention.intention == "validate_rule" and not (intention.rule_id or "").strip():
        raise AuthorizationError("A stored rule id is required, such as BL-1.")
    return agent


def _sales_fields(intention: StructuredIntention) -> bool:
    product = (intention.product_id or "").strip()
    geography = (intention.geography or "").strip()
    start = (intention.start_date or "").strip()
    end = (intention.end_date or "").strip()
    return bool(product and geography and _date(start) and _date(end))


def _date(value: str) -> bool:
    parts = value.split("-")
    return len(parts) == 3 and len(parts[0]) == 4 and all(part.isdigit() for part in parts)
