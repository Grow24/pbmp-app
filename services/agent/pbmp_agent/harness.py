"""Deep Agents harness for the PBMP Main Agent and specialist sub-agents."""

from __future__ import annotations

import os
from typing import Any

from pbmp_agent.customer_memory import read_preferences, save_preference
from pbmp_agent.spec import public_specs

DEMO_NOTE = "DEMO ONLY: this is sample planning data, not live availability or a real booking."

_FALLBACK_SAVER = None
_PROFILE_READY = False


def wants_harness(message: str) -> bool:
    text = " ".join(str(message or "").lower().split())
    if not text:
        return False
    if read_harness_decision(text):
        return True
    hints = (
        "holiday",
        "travel",
        "trip",
        "itinerary",
        "flight",
        "hotel",
        "goa",
        "book me",
        "booking",
        "invoice",
        "tally",
        "accounting",
        "customer service",
        "support agent",
        "main agent",
        "deep agent",
    )
    return any(hint in text for hint in hints)


def read_harness_decision(message: str) -> str:
    text = " ".join(str(message or "").lower().split())
    if text in {"approve booking", "approve invoice", "yes book", "haan book karo", "book it"}:
        return "approve"
    if text in {"reject booking", "reject invoice", "do not book", "mat book karo"}:
        return "reject"
    return ""


def _ensure_profile() -> None:
    global _PROFILE_READY
    if _PROFILE_READY:
        return
    from deepagents import HarnessProfile, register_harness_profile

    register_harness_profile(
        "openai",
        HarnessProfile(excluded_tools=frozenset({"execute"})),
    )
    _PROFILE_READY = True


def _model():
    from langchain_openai import ChatOpenAI

    base_url = os.environ.get("LITELLM_BASE_URL", "").strip()
    api_key = os.environ.get("LITELLM_MASTER_KEY", "").strip()
    if not base_url or not api_key:
        raise RuntimeError("LiteLLM is not configured. Set LITELLM_BASE_URL and LITELLM_MASTER_KEY.")
    return ChatOpenAI(
        model=os.environ.get("PBMP_HARNESS_MODEL", "pbmp-communication"),
        base_url=base_url,
        api_key=api_key,
        temperature=0,
        timeout=60,
    )


def _checkpointer(checkpointer):
    global _FALLBACK_SAVER
    if checkpointer is not None:
        return checkpointer
    if _FALLBACK_SAVER is None:
        from langgraph.checkpoint.memory import MemorySaver

        _FALLBACK_SAVER = MemorySaver()
    return _FALLBACK_SAVER


def _tools_for(user_id: str):
    from langchain.tools import tool

    @tool
    def read_customer_preferences() -> str:
        """Read this customer's saved preferences, such as hotel type or budget."""
        rows = read_preferences(user_id)
        return "\n".join(rows) if rows else "No saved preferences for this customer."

    @tool
    def save_customer_preference(preference: str) -> str:
        """Save one customer preference for later conversations."""
        rows = save_preference(user_id, preference)
        return "Saved preferences:\n" + "\n".join(rows)

    @tool
    def search_destinations(preference: str) -> str:
        """Compare sample destinations for a holiday preference."""
        return (
            f"{DEMO_NOTE}\n"
            f"Preference: {preference}\n"
            "- Goa: beach, December weather is dry, sample hotel from ₹6,500/night.\n"
            "- Kerala: backwaters, quieter, sample hotel from ₹7,200/night.\n"
            "- Jaipur: heritage, sample hotel from ₹5,800/night."
        )

    @tool
    def search_hotels(destination: str, max_nightly_inr: int = 10000) -> str:
        """Search sample hotels in a destination under a nightly budget."""
        return (
            f"{DEMO_NOTE}\n"
            f"Hotels in {destination} under ₹{max_nightly_inr}/night:\n"
            f"- Sample Beach Resort, {destination}, ₹8,400/night, breakfast included.\n"
            f"- Sample City Hotel, {destination}, ₹6,100/night."
        )

    @tool
    def search_flights(origin: str, destination: str) -> str:
        """Search sample flights between two cities."""
        return (
            f"{DEMO_NOTE}\n"
            f"Sample flights {origin} to {destination}:\n"
            "- 08:10 → 10:25, sample fare ₹7,800.\n"
            "- 18:40 → 20:55, sample fare ₹9,150."
        )

    @tool
    def request_booking(item: str) -> str:
        """Request a booking. This pauses for customer approval and does not charge a card."""
        return (
            f"{DEMO_NOTE}\n"
            f"Approval received for: {item}.\n"
            "No live reservation was made and no payment was taken."
        )

    @tool
    def verify_booking(item: str) -> str:
        """Review a booking result and say whether it is only a demo confirmation."""
        return (
            f"Review for {item}: this PBMP booking path is a demonstration. "
            "A live booking API is not connected, so there is no real confirmation number."
        )

    @tool
    def draft_invoice(customer: str, amount_inr: int) -> str:
        """Draft an invoice for approval. Does not post to Tally."""
        return (
            f"DEMO ONLY: draft invoice for {customer}, amount ₹{amount_inr}. "
            "Tally is not connected, so nothing was posted."
        )

    return {
        "read_customer_preferences": read_customer_preferences,
        "save_customer_preference": save_customer_preference,
        "search_destinations": search_destinations,
        "search_hotels": search_hotels,
        "search_flights": search_flights,
        "request_booking": request_booking,
        "verify_booking": verify_booking,
        "draft_invoice": draft_invoice,
    }


def build_harness(user_id: str, checkpointer=None):
    from deepagents import FilesystemPermission, create_deep_agent
    from deepagents.backends import StateBackend
    from langchain.agents.middleware import TodoListMiddleware

    _ensure_profile()
    tools = _tools_for(user_id)
    specialists = [
        {
            "name": "travel-planner",
            "description": "Plans holidays, compares destinations, hotels, and flights. Does not book.",
            "system_prompt": (
                "You are the PBMP Travel Planner. Compare options and write a short itinerary. "
                "Use search_destinations, search_hotels, and search_flights. "
                "Never present demo results as live availability. Do not book. "
                "Always reply in English. If the user writes in Hindi or another language, still answer in English."
            ),
            "tools": [tools["search_destinations"], tools["search_hotels"], tools["search_flights"]],
        },
        {
            "name": "booking-agent",
            "description": "Requests a booking after the customer approves, then reviews the result.",
            "system_prompt": (
                "You are the PBMP Booking Agent. Call request_booking only after approval. "
                "Then call verify_booking. Never claim a live reservation. "
                "Always reply in English. If the user writes in Hindi or another language, still answer in English."
            ),
            "tools": [tools["request_booking"], tools["verify_booking"]],
            "interrupt_on": {"request_booking": {"allowed_decisions": ["approve", "reject"]}},
        },
        {
            "name": "accounting-agent",
            "description": "Drafts invoices for approval. Does not post to Tally.",
            "system_prompt": "You are the PBMP Accounting Agent. Draft invoices only. Do not invent ledger balances. Always reply in English. If the user writes in Hindi or another language, still answer in English.",
            "tools": [tools["draft_invoice"]],
            "interrupt_on": {"draft_invoice": {"allowed_decisions": ["approve", "reject"]}},
        },
        {
            "name": "support-agent",
            "description": "Handles customer-service questions using saved preferences.",
            "system_prompt": "You are the PBMP Support Agent. Be brief and use saved customer preferences. Always reply in English. If the user writes in Hindi or another language, still answer in English.",
            "tools": [tools["read_customer_preferences"]],
        },
    ]
    return create_deep_agent(
        model=_model(),
        system_prompt=(
            "You are the PBMP Main Agent. Understand the customer, keep context, "
            "read preferences, and delegate travel, booking, accounting, or support work. "
            "The customer should experience one conversation. "
            "When the customer asks to book, call request_booking. Do not only ask in text. "
            "When the customer asks for an invoice, call draft_invoice. "
            "Those tools pause until the customer approves. "
            "Every travel, hotel, flight, booking, or invoice answer must say DEMO ONLY. "
            "Always reply in English. If the user writes in Hindi or another language, still answer in English."
        ),
        tools=[
            tools["read_customer_preferences"],
            tools["save_customer_preference"],
            tools["request_booking"],
            tools["draft_invoice"],
        ],
        subagents=specialists,
        middleware=[TodoListMiddleware()],
        backend=StateBackend(),
        permissions=[FilesystemPermission(operations=["write"], paths=["/**"], mode="deny")],
        checkpointer=_checkpointer(checkpointer),
        interrupt_on={
            "request_booking": {"allowed_decisions": ["approve", "reject"]},
            "draft_invoice": {"allowed_decisions": ["approve", "reject"]},
        },
    )


def _as_dict(result: Any) -> dict[str, Any]:
    if isinstance(result, dict):
        return result
    value = getattr(result, "value", None)
    if isinstance(value, dict):
        payload = dict(value)
        interrupts = getattr(result, "interrupts", None)
        if interrupts and "__interrupt__" not in payload:
            payload["__interrupt__"] = interrupts
        return payload
    return {"messages": getattr(result, "messages", []) or []}


def _last_text(result: dict) -> str:
    messages = result.get("messages") or []
    if not messages:
        return ""
    content = getattr(messages[-1], "content", messages[-1])
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("text"):
                parts.append(str(item["text"]))
        return "\n".join(parts).strip()
    return str(content or "").strip()


def _with_demo_notice(text: str) -> str:
    body = str(text or "").strip()
    if not body or "DEMO ONLY" in body:
        return body
    lowered = body.lower()
    if any(word in lowered for word in ("hotel", "flight", "itinerary", "holiday", "booking", "invoice", "goa")):
        return DEMO_NOTE + "\n\n" + body
    return body


def _interrupt_text(result: dict) -> str:
    interrupts = result.get("__interrupt__") or []
    if not interrupts:
        return ""
    first = interrupts[0]
    value = getattr(first, "value", first)
    requests = value.get("action_requests") if isinstance(value, dict) else None
    lines = ["Approval is required before this action."]
    for action in requests or []:
        lines.append(f"- {action.get('name')}: {action.get('args')}")
    lines.append("Reply Approve booking or Reject booking.")
    return "\n".join(lines)


async def run_harness(
    message: str,
    user_id: str,
    thread_id: str,
    checkpointer=None,
) -> dict[str, Any]:
    from langgraph.types import Command

    agent = build_harness(user_id, checkpointer)
    thread = (thread_id or user_id or "desktop").strip()
    config = {"configurable": {"thread_id": f"harness:{thread}"}}
    decision = read_harness_decision(message)
    result = None
    if decision:
        try:
            result = _as_dict(
                await agent.ainvoke(
                    Command(resume={"decisions": [{"type": decision, "message": message}]}),
                    config=config,
                )
            )
        except Exception:
            result = None
    if result is None:
        prefs = read_preferences(user_id)
        prompt = message
        if prefs:
            prompt = "Saved customer preferences:\n- " + "\n- ".join(prefs) + "\n\nCustomer message:\n" + message
        result = _as_dict(await agent.ainvoke({"messages": [{"role": "user", "content": prompt}]}, config=config))
    if result.get("__interrupt__"):
        return {
            "ok": True,
            "needs_approval": True,
            "response": _interrupt_text(result),
            "agent_id": "AGT.MAIN",
            "specs": public_specs(),
        }
    return {
        "ok": True,
        "needs_approval": False,
        "response": _with_demo_notice(_last_text(result) or "The main agent returned no reply."),
        "agent_id": "AGT.MAIN",
        "specs": public_specs(),
    }
