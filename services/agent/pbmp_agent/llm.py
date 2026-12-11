"""LLM calls go to LiteLLM aliases. They never receive a database password or SQL."""

import json
import os
import re

from pbmp_agent.intention import IntentionProposal

INTERPRET_INSTRUCTIONS = """Convert the user message into one JSON object for PBMP.
Allowed intention values are only "list_projects", "get_project", "get_project_actuals", "get_project_risks", "get_project_benefits", "evaluate_project_status", "retrieve_rights", "retrieve_obligations", "retrieve_bye_law", "validate_rule", "raise_ticket", "retrieve_ticket_status", "modify_ticket", "cancel_ticket", "escalate_ticket", "retrieve_dues", "calculate_penalty", "retrieve_payments", "retrieve_sales", "retrieve_sales_forecast", and "retrieve_governance_rule".
Use evaluate_project_status when the user asks for a project's status. Do not send budget or actual cost.
Use retrieve_sales for stored sales actuals and retrieve_sales_forecast for a stored forecast. Copy product_id, geography, start_date, and end_date only from the user's words.
Use retrieve_bye_law for bye-laws, retrieve_rights for member rights, retrieve_obligations for member obligations, and validate_rule only when the user names a rule id.
Use raise_ticket when the user asks to open a ticket, and put their words in title. Use retrieve_ticket_status for an existing ticket. Use modify_ticket when the user asks to change or rename a ticket, and put the new title in title. Use cancel_ticket when the user asks to cancel a ticket. Use escalate_ticket when the user asks to escalate a ticket. Copy ticket_id only from the user's words.
Use retrieve_dues, calculate_penalty, and retrieve_payments for stored society money questions. Use retrieve_governance_rule for quorum or governance.
Fields: intention, project_id, product_id, geography, start_date, end_date, title, ticket_id, unit_id, rule_id, topic, limit, offset.
Do not invent a project id, product id, geography, date, ticket id, unit id, rule id, or amount. Leave a field null when the user did not say it.
Do not return a society id. If the message is none of these, set intention to "unsupported".
Return JSON only."""

FORMULATE_INSTRUCTIONS = """Write a short answer using only the PBMP tool result in the user message.
Include every revenue, amount, penalty, budget, actual cost, currency, and date that is in that result. Do not leave a stored figure out.
Do not add amounts, dates, project ids, or statuses that are not in that result.
If the result says the record was not found, say that.
If the result says it is stored, say that. Do not call it a live ledger, a filed statute, or a live resolution."""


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
        reply = f"PBMP result for {intention}: {tool_result}"
    else:
        reply = _chat(
            "pbmp-communication",
            FORMULATE_INSTRUCTIONS,
            f"Intention: {intention}\nPBMP tool result:\n{tool_result}",
        ).strip()
    return keep_stored_figures(reply, tool_result)


_FIGURE_KEYS = ("revenue", "gross_margin", "amount", "penalty", "actual_cost", "budget")


def keep_stored_figures(reply: str, tool_result: str) -> str:
    """Add a stored figure when the phrased answer left it out. Never invents a number."""
    try:
        data = json.loads(tool_result)
    except json.JSONDecodeError:
        return reply
    missing: list[str] = []

    def walk(node) -> None:
        if isinstance(node, dict):
            currency = str(node.get("currency") or "").strip()
            for key in _FIGURE_KEYS:
                value = node.get(key)
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    continue
                if _figure_present(reply, value):
                    continue
                label = key.replace("_", " ")
                missing.append(f"{label} {_figure_text(value)} {currency}".strip())
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(data)
    if not missing:
        return reply
    return reply.rstrip() + " Stored figures: " + "; ".join(missing) + "."


def _figure_text(value: int | float) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, float):
        return f"{value:.10f}".rstrip("0").rstrip(".")
    return str(value)


def _figure_present(reply: str, value: int | float) -> bool:
    return _figure_text(value) in reply.replace(",", "")


def _interpret_for_tests(message: str) -> IntentionProposal:
    """Used by tests and by PBMP_LLM_MODE=deterministic. Not the production interpreter."""
    text = message.strip().lower()
    if "list" in text and "project" in text:
        return IntentionProposal(intention="list_projects")
    if "sales" in text:
        return _sales_proposal(text)
    match = re.search(r"\bproject\s+([a-z0-9][a-z0-9_-]*)", text)
    project_id = match.group(1) if match else None
    if "actual" in text or "spend" in text:
        return IntentionProposal(intention="get_project_actuals", project_id=project_id)
    if "risk" in text:
        return IntentionProposal(intention="get_project_risks", project_id=project_id)
    if "benefit" in text:
        return IntentionProposal(intention="get_project_benefits", project_id=project_id)
    if project_id and "status" in text:
        return IntentionProposal(intention="evaluate_project_status", project_id=project_id)
    if project_id and any(word in text for word in ("get", "show", "read", "open")):
        return IntentionProposal(intention="get_project", project_id=project_id)
    if "bye" in text:
        if "obligation" in text:
            return IntentionProposal(intention="retrieve_obligations")
        if "right" in text:
            return IntentionProposal(intention="retrieve_rights")
        return IntentionProposal(intention="retrieve_bye_law")
    if "obligation" in text:
        return IntentionProposal(intention="retrieve_obligations")
    if "right" in text:
        return IntentionProposal(intention="retrieve_rights")
    rule = re.search(r"\b([a-z]{1,4}-\d+)\b", text)
    if "validate" in text:
        return IntentionProposal(intention="validate_rule", rule_id=rule.group(1).upper() if rule else None)
    if "penalty" in text:
        return IntentionProposal(intention="calculate_penalty", unit_id=_unit_id(text))
    if "payment" in text:
        return IntentionProposal(intention="retrieve_payments", unit_id=_unit_id(text))
    if "due" in text:
        return IntentionProposal(intention="retrieve_dues", unit_id=_unit_id(text))
    if "governance" in text or "quorum" in text:
        return IntentionProposal(intention="retrieve_governance_rule", topic="quorum" if "quorum" in text else None)
    if "ticket" in text:
        ticket = re.search(r"\bt[\s_-]*(\d{1,8})\b", text)
        ticket_id = f"T-{ticket.group(1)}" if ticket else None
        if "cancel" in text:
            return IntentionProposal(intention="cancel_ticket", ticket_id=ticket_id)
        if "escalat" in text:
            return IntentionProposal(intention="escalate_ticket", ticket_id=ticket_id)
        if any(word in text for word in ("modify", "rename", "update")):
            named = re.search(r"\b(?:to|as)\s+(.+)$", message.strip(), re.IGNORECASE)
            return IntentionProposal(
                intention="modify_ticket",
                ticket_id=ticket_id,
                title=named.group(1).strip()[:180] if named else None,
            )
        if any(word in text for word in ("raise", "open", "create", "new")):
            title = re.search(r"\bfor\s+(.+)$", message.strip(), re.IGNORECASE)
            return IntentionProposal(intention="raise_ticket", title=title.group(1).strip()[:180] if title else None)
        return IntentionProposal(intention="retrieve_ticket_status", ticket_id=ticket_id)
    return IntentionProposal(intention="unsupported")


def _sales_proposal(text: str) -> IntentionProposal:
    product = re.search(r"\bproduct\s+([a-z0-9-]+)", text)
    geography = re.search(r"\bgeography\s+([a-z]{2})\b", text)
    dates = re.findall(r"\d{4}-\d{2}-\d{2}", text)
    intention = "retrieve_sales_forecast" if "forecast" in text else "retrieve_sales"
    return IntentionProposal(
        intention=intention,
        product_id=product.group(1).upper() if product else None,
        geography=geography.group(1).upper() if geography else None,
        start_date=dates[0] if dates else None,
        end_date=dates[1] if len(dates) > 1 else None,
    )


def _unit_id(text: str) -> str | None:
    match = re.search(r"\b([a-z]-\d+)\b", text)
    return match.group(1).upper() if match else None
