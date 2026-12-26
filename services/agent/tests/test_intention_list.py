from pbmp_agent.intention import IntentionProposal
from pbmp_agent.llm import (
    ALLOWED_INTENTIONS,
    complete_proposal_details,
    interpret,
    padded_intention_message,
    proposal_from_catalog,
    proposal_from_selection,
    wants_browser_task,
    wants_code_task,
    wants_local_runtime,
    wants_pattern_agent,
    wants_web_research,
)


def _full_list(selected: str, details: dict | None = None) -> dict:
    rows = []
    for name in ALLOWED_INTENTIONS:
        rows.append({
            "intention": name,
            "matches": name == selected,
            "reason": "checked against the padded list",
            "details": details if name == selected and details else {},
        })
    return {"selected": selected, "intentions": rows}


def test_user_text_is_padded_with_every_intention():
    padded = padded_intention_message("list projects")
    assert padded.startswith("User message:\nlist projects")
    for name in ALLOWED_INTENTIONS:
        assert name in padded
    assert "Details:" in padded
    assert "Do not repeat the full list." in padded


def test_live_selection_keeps_only_the_asked_intention():
    proposal = proposal_from_selection({
        "intention": "retrieve_sales",
        "product_id": "PBMP-CORE",
        "geography": "IN",
        "start_date": "2026-01-01",
        "end_date": "2026-03-31",
    })
    assert proposal.intention == "retrieve_sales"
    assert proposal.product_id == "PBMP-CORE"
    assert proposal.geography == "IN"


def test_singular_detail_object_is_accepted():
    proposal = proposal_from_selection({
        "intention": "retrieve_sales",
        "detail": {
            "product_id": "PBMP-CORE",
            "geography": "IN",
            "start_date": "2026-01-01",
            "end_date": "2026-03-31",
        },
    })
    assert proposal.product_id == "PBMP-CORE"
    assert proposal.end_date == "2026-03-31"


def test_blank_model_details_are_copied_from_the_user_message():
    proposal = complete_proposal_details(
        IntentionProposal(intention="retrieve_sales"),
        "show the sales achieved for product PBMP-CORE geography IN from 2026-01-01 to 2026-03-31 compared with target",
    )
    assert proposal.product_id == "PBMP-CORE"
    assert proposal.geography == "IN"
    assert proposal.start_date == "2026-01-01"
    assert proposal.end_date == "2026-03-31"


def test_full_list_selects_the_asked_intention_and_keeps_its_details():
    proposal = proposal_from_catalog(_full_list("retrieve_payments", {"unit_id": "A-101"}))
    assert proposal.intention == "retrieve_payments"
    assert proposal.unit_id == "A-101"
    assert proposal.project_id is None


def test_missing_intention_is_rejected():
    payload = _full_list("list_projects")
    payload["intentions"] = payload["intentions"][1:]
    try:
        proposal_from_catalog(payload)
    except ValueError as error:
        assert "every possible intention" in str(error)
    else:
        raise AssertionError("an incomplete intention list was accepted")


def test_no_match_stays_unsupported():
    payload = _full_list("list_projects")
    payload["selected"] = "unsupported"
    for row in payload["intentions"]:
        row["matches"] = False
    proposal = proposal_from_catalog(payload)
    assert proposal.intention == "unsupported"


def test_web_research_stays_off_the_stored_agent_path():
    assert wants_web_research("Research the latest NVIDIA outlook on the web")
    assert not wants_web_research("search the sales review policy")
    proposal = interpret("Research the latest NVIDIA outlook on the web", mode="deterministic")
    assert proposal.intention == "unsupported"
    stored = interpret("search the sales review policy", mode="deterministic")
    assert stored.intention == "retrieve_knowledge"


def test_browser_task_stays_off_the_stored_agent_path():
    assert wants_browser_task("Open https://example.com and tell me the heading")
    assert not wants_browser_task("Research the latest NVIDIA outlook on the web")
    proposal = interpret("Open https://example.com and tell me the heading", mode="deterministic")
    assert proposal.intention == "unsupported"


def test_code_task_stays_off_the_stored_agent_path():
    assert wants_code_task("Investigate the failed tests in our Python service and propose a fix")
    assert not wants_code_task("Research the latest NVIDIA outlook on the web")
    proposal = interpret("Investigate the failed tests in our Python service and propose a fix", mode="deterministic")
    assert proposal.intention == "unsupported"


def test_pattern_agent_stays_off_the_stored_agent_path():
    assert wants_pattern_agent("Qualify the stored leads and draft follow-ups.")
    assert wants_pattern_agent("Run the SDR agent on the stored leads.")
    assert not wants_pattern_agent("list projects")
    proposal = interpret("Qualify the stored leads and draft follow-ups.", mode="deterministic")
    assert proposal.intention == "unsupported"


def test_local_runtime_stays_off_the_stored_agent_path():
    assert wants_local_runtime("Use the local model and say hello.")
    assert wants_local_runtime("Use ollama and say hello.")
    assert wants_local_runtime("Use vllm and say hello.")
    assert not wants_local_runtime("list projects")
    proposal = interpret("Use the local model and say hello.", mode="deterministic")
    assert proposal.intention == "unsupported"
