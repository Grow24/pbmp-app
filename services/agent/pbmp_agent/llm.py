"""LLM calls go to LiteLLM aliases. They never receive a database password or SQL."""

import json
import os
import re

from typing import get_args

from pbmp_agent.intention import IntentionProposal, StructuredIntention

ALLOWED_INTENTIONS = tuple(get_args(StructuredIntention.model_fields["intention"].annotation))

INTENTION_DETAILS = (
    ("list_projects", "List stored projects.", "limit, offset"),
    ("get_project", "Read one stored project.", "project_id"),
    ("get_project_actuals", "Read stored project actuals.", "project_id"),
    ("get_project_risks", "Read stored project risks.", "project_id, limit"),
    ("get_project_benefits", "Read stored project benefits.", "project_id"),
    ("evaluate_project_status", "Read stored project status. Do not send budget or actual cost.", "project_id"),
    ("retrieve_rights", "Read stored member rights.", "none; society comes from the channel"),
    ("retrieve_obligations", "Read stored member obligations.", "none; society comes from the channel"),
    ("retrieve_bye_law", "Read stored bye-laws.", "none; society comes from the channel"),
    ("validate_rule", "Check a named stored rule.", "rule_id"),
    ("raise_ticket", "Open a ticket and keep the user's words in title.", "title"),
    ("retrieve_ticket_status", "Read an existing ticket.", "ticket_id"),
    ("modify_ticket", "Change or rename a ticket.", "ticket_id, title"),
    ("cancel_ticket", "Cancel a ticket.", "ticket_id"),
    ("escalate_ticket", "Escalate a ticket.", "ticket_id"),
    ("retrieve_dues", "Read stored dues.", "unit_id"),
    ("calculate_penalty", "Read the stored penalty.", "unit_id"),
    ("retrieve_payments", "Read stored payments.", "unit_id"),
    ("retrieve_sales", "Read stored sales actuals and the stored target comparison.", "product_id, geography, start_date, end_date"),
    ("retrieve_sales_forecast", "Read a stored sales forecast.", "product_id, geography, start_date, end_date"),
    ("retrieve_governance_rule", "Read a stored governance rule, including quorum.", "topic"),
    ("retrieve_knowledge", "Search stored policies and product manuals.", "topic"),
)

DETAIL_FIELDS = (
    "project_id",
    "product_id",
    "geography",
    "start_date",
    "end_date",
    "title",
    "ticket_id",
    "unit_id",
    "rule_id",
    "topic",
    "limit",
    "offset",
)

INTERPRET_INSTRUCTIONS = """The user message has been padded with every possible PBMP intention and the details of each.
Choose exactly one intention from that padded list.
Return one JSON object with intention and the detail fields.
intention must be one name from the padded list, or "unsupported" when none match.
Copy project_id, product_id, geography, start_date, end_date, title, ticket_id, unit_id, rule_id, topic, limit, and offset only from the user's words. Leave a field null when the user did not say it.
Do not invent a project id, product id, geography, date, ticket id, unit id, rule id, or amount.
Do not return a society id. Do not return budget, actual cost, revenue, payment amount, or any other stored figure.
If the user asks for web research, current news, or a cited internet report, return unsupported.
Do not return the full intention list. Return JSON only."""

FORMULATE_INSTRUCTIONS = """Write a short answer using only the PBMP tool result in the user message.
Include every revenue, amount, penalty, budget, actual cost, currency, date, title, and stored policy or manual body that is in that result. Do not leave a stored figure or stored policy text out.
Do not add amounts, dates, project ids, statuses, or policy text that are not in that result.
If the result says the record was not found, say that.
If the result says it is stored, say that. Do not call it a live ledger, a filed statute, or a live resolution."""


def llm_mode() -> str:
    return os.environ.get("PBMP_LLM_MODE", "litellm").strip().lower()


def _llm_timeout_s() -> float:
    raw = os.environ.get("PBMP_LLM_TIMEOUT_S", "20").strip()
    try:
        value = float(raw)
    except ValueError:
        return 20.0
    if value < 3:
        return 20.0
    return min(value, 60.0)


def _chat(alias: str, instructions: str, message: str, max_tokens: int | None = None) -> str:
    base_url = os.environ.get("LITELLM_BASE_URL", "").strip()
    api_key = os.environ.get("LITELLM_MASTER_KEY", "").strip()
    if not base_url or not api_key:
        raise RuntimeError("LiteLLM is not configured. Set LITELLM_BASE_URL and LITELLM_MASTER_KEY.")
    from langchain_openai import ChatOpenAI

    kwargs = {
        "model": alias,
        "base_url": base_url,
        "api_key": api_key,
        "temperature": 0,
        "timeout": _llm_timeout_s(),
    }
    if max_tokens is not None:
        kwargs["max_tokens"] = max_tokens
    model = ChatOpenAI(**kwargs)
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


def intention_catalog_text() -> str:
    lines = []
    for index, (intention, meaning, details) in enumerate(INTENTION_DETAILS, start=1):
        lines.append(f"{index}. {intention} — {meaning} Details: {details}.")
    return "\n".join(lines)


def padded_intention_message(message: str) -> str:
    return (
        "User message:\n"
        f"{str(message or '').strip()}\n\n"
        "Possible intentions and details:\n"
        f"{intention_catalog_text()}\n\n"
        "Return JSON with intention and the detail fields. "
        "Choose one intention from the list above. Do not repeat the full list."
    )


def proposal_from_selection(payload: dict) -> IntentionProposal:
    selected = str(payload.get("intention") or payload.get("selected") or "").strip()
    if not selected or selected == "unsupported":
        return IntentionProposal(intention="unsupported")
    if selected not in ALLOWED_INTENTIONS:
        raise ValueError("The selected intention is not one PBMP can run.")
    details = payload.get("details")
    if not isinstance(details, dict):
        details = payload.get("detail")
    source = details if isinstance(details, dict) else payload
    values = {field: source.get(field) for field in DETAIL_FIELDS}
    return IntentionProposal.model_validate({"intention": selected, **values})


def proposal_from_catalog(payload: dict) -> IntentionProposal:
    rows = payload.get("intentions")
    if not isinstance(rows, list):
        raise ValueError("The interpreter did not return the intention list.")
    by_name: dict[str, dict] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("An intention row was not an object.")
        name = str(row.get("intention") or "").strip()
        if name in by_name:
            raise ValueError("The intention list repeated an intention.")
        by_name[name] = row
    missing = [name for name in ALLOWED_INTENTIONS if name not in by_name]
    if missing:
        raise ValueError("The intention list did not include every possible intention.")
    selected = str(payload.get("selected") or "").strip()
    if not selected:
        matched = [name for name in ALLOWED_INTENTIONS if by_name[name].get("matches") is True]
        selected = matched[0] if len(matched) == 1 else "unsupported"
    if selected == "unsupported":
        return IntentionProposal(intention="unsupported")
    if selected not in ALLOWED_INTENTIONS:
        raise ValueError("The selected intention is not one PBMP can run.")
    chosen = by_name[selected]
    if "matches" in chosen and chosen.get("matches") is not True:
        return IntentionProposal(intention="unsupported")
    details = chosen.get("details")
    if details is None:
        details = {}
    if not isinstance(details, dict):
        raise ValueError("The selected intention details were not an object.")
    values = {field: details.get(field) for field in DETAIL_FIELDS}
    return IntentionProposal.model_validate({"intention": selected, **values})


def wants_browser_task(message: str) -> bool:
    text = str(message or "").strip().lower()
    if not text:
        return False
    opens_site = any(word in text for word in ("open ", "visit ", "browse ")) and (
        "http://" in text or "https://" in text or "website" in text or "web page" in text or "webpage" in text
    )
    competitor_prices = ("competitor" in text) and any(word in text for word in ("pricing", "price", "prices", "website", "site"))
    return opens_site or competitor_prices


def wants_web_research(message: str) -> bool:
    text = str(message or "").strip().lower()
    if any(hint in text for hint in (
        "on the web",
        "from the web",
        "web search",
        "search the web",
        "latest news",
        "current news",
        "cited report",
        "gpt researcher",
    )):
        return True
    return "research" in text and not any(word in text for word in ("policy", "manual", "knowledge", "stored"))


def wants_code_task(message: str) -> bool:
    text = str(message or "").strip().lower()
    if not text:
        return False
    if "openhands" in text or "software engineering agent" in text:
        return True
    failed_tests = any(hint in text for hint in ("failed test", "failed tests", "failing test", "failing tests", "unit test", "unit tests"))
    python_service = any(hint in text for hint in ("python service", "python_service", "calc.py"))
    propose_fix = any(hint in text for hint in ("propose a fix", "fix the bug", "fix the test", "fix the tests", "investigate the failed"))
    code_work = any(word in text for word in ("debug", "refactor", "patch")) and any(word in text for word in ("code", "function", "service", "test", "python"))
    return (failed_tests and (python_service or propose_fix or "investigate" in text)) or (python_service and propose_fix) or code_work


def wants_local_runtime(message: str) -> bool:
    text = str(message or "").strip().lower()
    if not text:
        return False
    return any(hint in text for hint in (
        "local model",
        "pbmp-local",
        "use llama",
        "llama.cpp",
        "llamacpp",
        "use ollama",
        "ollama model",
        "pbmp-ollama",
        "use vllm",
        "vllm model",
        "pbmp-vllm",
        "virtual llm",
        "virtual-llm",
    ))


def wants_pattern_agent(message: str) -> bool:
    text = str(message or "").strip().lower()
    if not text:
        return False
    return any(hint in text for hint in (
        "qualify the stored leads",
        "lead qualification",
        "sdr agent",
        "run the sdr",
        "sales development",
        "follow-up draft",
        "follow up draft",
        "incoming leads",
        "stage history",
        "deal stage",
        "stage summarizer",
        "triage the incoming tickets",
        "ticket escalation",
        "incoming tickets",
        "check inventory",
        "inventory for shortages",
        "stock levels",
        "dead stock",
    ))


def interpret(message: str, mode: str | None = None) -> IntentionProposal:
    if wants_browser_task(message) or wants_web_research(message) or wants_code_task(message) or wants_pattern_agent(message) or wants_local_runtime(message):
        return IntentionProposal(intention="unsupported")
    selected = mode or llm_mode()
    if selected == "deterministic":
        return _interpret_for_tests(message)
    raw = _chat(
        "pbmp-intention",
        INTERPRET_INSTRUCTIONS,
        padded_intention_message(message),
        max_tokens=300,
    )
    payload = _json_object(raw)
    if isinstance(payload.get("intentions"), list):
        proposal = proposal_from_catalog(payload)
    else:
        proposal = proposal_from_selection(payload)
    return complete_proposal_details(proposal, message)


def complete_proposal_details(proposal: IntentionProposal, message: str) -> IntentionProposal:
    """Copy details the user already typed when the model left them blank. Never invents a value."""
    hinted = _interpret_for_tests(message)
    updates = {}
    for field in DETAIL_FIELDS:
        current = getattr(proposal, field)
        hinted_value = getattr(hinted, field)
        if current in (None, "") and hinted_value not in (None, ""):
            updates[field] = hinted_value
    if proposal.intention == "retrieve_knowledge" and not (proposal.topic or updates.get("topic")):
        updates["topic"] = str(message or "").strip()[:180]
    if not updates:
        return proposal
    return proposal.model_copy(update=updates)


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
    return keep_stored_text(keep_stored_figures(reply, tool_result), tool_result)


_FIGURE_KEYS = ("revenue", "target", "variance", "shortfall", "achievement_pct", "gross_margin", "amount", "penalty", "actual_cost", "budget")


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


_TEXT_KEYS = ("title", "body", "note", "summary")


def keep_stored_text(reply: str, tool_result: str) -> str:
    """Add stored policy or record text when the phrased answer left it out."""
    try:
        data = json.loads(tool_result)
    except json.JSONDecodeError:
        return reply
    missing: list[str] = []

    def walk(node) -> None:
        if isinstance(node, dict):
            for key in _TEXT_KEYS:
                value = node.get(key)
                if not isinstance(value, str):
                    continue
                text = value.strip()
                if len(text) < 12 or text in reply:
                    continue
                missing.append(text)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(data)
    if not missing:
        return reply
    return reply.rstrip() + " Stored text: " + " ".join(missing)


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
    if any(word in text for word in ("policy", "manual", "knowledge")):
        return IntentionProposal(intention="retrieve_knowledge", topic=message.strip()[:180])
    if "sales" in text or "target" in text or "shortfall" in text:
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
