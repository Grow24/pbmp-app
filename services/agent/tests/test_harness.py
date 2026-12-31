from pbmp_agent.customer_memory import read_preferences, reset_memory, save_preference
from pbmp_agent.harness import _with_demo_notice, build_harness, read_harness_decision, wants_harness
from pbmp_agent.spec import capability_ids, public_specs, spec_by_id


def test_agent_spec_covers_the_twelve_capabilities_and_specialists():
    assert len(capability_ids()) == 12
    main = spec_by_id("AGT.MAIN")
    travel = spec_by_id("AGT.TRAVEL")
    booking = spec_by_id("AGT.BOOK")
    assert main["kind"] == "general-purpose"
    assert "travel-planner" in main["delegates"]
    assert travel["kind"] == "domain-specialist"
    assert "request_booking" in booking["approval_required"]
    assert {row["id"] for row in public_specs()} >= {"AGT.MAIN", "AGT.TRAVEL", "AGT.BOOK", "AGT.BOOKS", "AGT.SUPPORT"}


def test_harness_routing_and_approval_phrases():
    assert wants_harness("Plan a five-day Goa holiday under 1 lakh")
    assert wants_harness("Book me a holiday in Goa")
    assert wants_harness("Approve booking")
    assert not wants_harness("list projects")
    assert not wants_harness("Analyze opportunity United Oil")
    assert read_harness_decision("Approve booking") == "approve"
    assert read_harness_decision("Reject booking") == "reject"
    assert read_harness_decision("list projects") == ""


def test_customer_memory_keeps_preferences_apart(tmp_path, monkeypatch):
    monkeypatch.setenv("PBMP_AGENT_MEMORY_PATH", str(tmp_path / "memory.json"))
    reset_memory()
    save_preference("cust-1", "Prefers beach resorts")
    save_preference("cust-2", "Prefers city hotels")
    assert read_preferences("cust-1") == ["Prefers beach resorts"]
    assert read_preferences("cust-2") == ["Prefers city hotels"]
    reset_memory()
    assert read_preferences("cust-1") == ["Prefers beach resorts"]


def test_demo_notice_is_added_when_the_model_omits_it():
    noticed = _with_demo_notice("Sample City Hotel in Goa is ₹6,100 per night.")
    assert noticed.startswith("DEMO ONLY")
    assert _with_demo_notice("DEMO ONLY: already labelled") == "DEMO ONLY: already labelled"


def test_deep_agent_harness_builds_with_specialists(monkeypatch):
    monkeypatch.setenv("LITELLM_BASE_URL", "http://127.0.0.1:9/v1")
    monkeypatch.setenv("LITELLM_MASTER_KEY", "test-harness-key")
    agent = build_harness("cust-1")
    assert agent is not None
