from pbmp_agent.llm import (
    ALLOWED_INTENTIONS,
    padded_intention_message,
    proposal_from_catalog,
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
