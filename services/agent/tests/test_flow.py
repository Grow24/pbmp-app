import asyncio
import os

import pytest
from fastapi.testclient import TestClient

from pbmp_agent.auth import AuthorizationError, authorize
from pbmp_agent.definitions import bound_tool_names, specialist_for
from pbmp_agent.graph import run_agent
from pbmp_agent.intention import StructuredIntention, UserContext


def test_only_existing_project_tools_are_bound():
    assert bound_tool_names() == [
        "calculate_dues",
        "calculate_penalty",
        "cancel_ticket",
        "create_ticket",
        "escalate_ticket",
        "get_bye_law",
        "get_governance_rule",
        "get_payments",
        "get_project",
        "get_project_actuals",
        "get_project_benefits",
        "get_project_risks",
        "get_sales",
        "get_sales_forecast",
        "get_ticket_status",
        "list_projects",
        "modify_ticket",
        "search_knowledge",
        "validate_rule",
    ]
    legal = specialist_for("retrieve_rights")
    assert legal is not None
    assert legal.agent_id == "AGT.001"
    assert legal.tools_bound is True
    assert specialist_for("retrieve_ticket_status").agent_id == "AGT.002"
    assert specialist_for("retrieve_dues").agent_id == "AGT.003"
    assert specialist_for("retrieve_governance_rule").agent_id == "AGT.004"
    assert specialist_for("retrieve_knowledge").agent_id == "AGT.004"


def test_missing_user_is_denied_before_a_tool_exists():
    with pytest.raises(AuthorizationError):
        authorize(
            UserContext(user_id="", society_id="soc-1"),
            StructuredIntention(intention="list_projects"),
        )


def test_unbound_society_tool_cannot_be_selected_as_a_running_intention():
    with pytest.raises(Exception):
        StructuredIntention(intention="get_ticket_status")


def test_list_projects_calls_only_the_bound_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments, user_id, society_id))
        return '{"projects":[{"project_id":"alpha"}],"total":1}'

    result = asyncio.run(run_agent(
        "Please list projects",
        "user-1",
        "soc-1",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == [("list_projects", {"limit": 5, "offset": 0}, "user-1", "soc-1")]
    assert result["authorized"] is True
    assert result["agent_id"] == "AGT.005"
    assert "alpha" in result["response"]
    assert "get_sales" not in result["response"]


def test_unknown_request_does_not_call_a_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append(name)
        return "{}"

    result = asyncio.run(run_agent(
        "What is the weather today?",
        "user-1",
        "soc-1",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert result["authorized"] is False
    assert "PBMP can answer stored" in result["response"]


def test_society_reads_use_the_stored_tool_and_the_channel_society():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments, society_id))
        return '{"source":"stored"}'

    result = asyncio.run(run_agent(
        "What are the society bye-laws?",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == [("get_bye_law", {"society_id": "local"}, "local")]
    assert result["agent_id"] == "AGT.001"
    assert result["authorized"] is True

    calls.clear()
    result = asyncio.run(run_agent(
        "raise a ticket for the lift lobby light",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "create_ticket"
    assert calls[0][1]["title"] == "the lift lobby light"
    assert calls[0][1]["society_id"] == "local"
    assert result["agent_id"] == "AGT.002"

    calls.clear()
    result = asyncio.run(run_agent(
        "what is the penalty for unit a-101",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "calculate_penalty"
    assert calls[0][1]["unit_id"] == "A-101"
    assert "amount" not in calls[0][1]
    assert result["agent_id"] == "AGT.003"


def test_ticket_changes_use_the_named_ticket_and_the_channel_society():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments, society_id))
        return '{"found":true,"changed":true,"source":"stored","tickets":[{"ticket_id":"T-1001","status":"escalated"}]}'

    result = asyncio.run(run_agent(
        "escalate ticket T 1001",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == [("escalate_ticket", {"society_id": "local", "ticket_id": "T-1001"}, "local")]
    assert result["agent_id"] == "AGT.002"
    assert result["authorized"] is True

    calls.clear()
    result = asyncio.run(run_agent(
        "cancel ticket T-1001",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "cancel_ticket"
    assert calls[0][1]["ticket_id"] == "T-1001"
    assert calls[0][1]["society_id"] == "local"

    calls.clear()
    result = asyncio.run(run_agent(
        "modify ticket T-1001 to Lift lobby light repaired",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "modify_ticket"
    assert calls[0][1]["title"] == "Lift lobby light repaired"
    assert calls[0][1]["ticket_id"] == "T-1001"
    assert "society_id" in calls[0][1]

    calls.clear()
    denied = asyncio.run(run_agent(
        "modify ticket T-1001",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert denied["authorized"] is False


def test_a_ticket_without_a_subject_does_not_call_a_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append(name)
        return "{}"

    result = asyncio.run(run_agent(
        "raise a ticket",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert result["authorized"] is False


def test_sales_need_the_product_geography_and_dates_from_the_question():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments))
        return '{"kind":"actual","rows":[]}'

    result = asyncio.run(run_agent(
        "show the sales",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert result["authorized"] is False

    result = asyncio.run(run_agent(
        "show sales for product PBMP-CORE geography IN from 2026-01-01 to 2026-03-31",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "get_sales"
    assert calls[0][1] == {
        "product_id": "PBMP-CORE",
        "geography": "IN",
        "start_date": "2026-01-01",
        "end_date": "2026-03-31",
    }
    assert result["agent_id"] == "AGT.003"

    calls.clear()
    result = asyncio.run(run_agent(
        "show the sales forecast for product PBMP-CORE geography IN from 2026-04-01 to 2026-06-30",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "get_sales_forecast"

    calls.clear()
    result = asyncio.run(run_agent(
        "search the sales review policy",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls[0][0] == "search_knowledge"
    assert calls[0][1]["query"] == "search the sales review policy"
    assert result["agent_id"] == "AGT.004"


def test_project_status_uses_stored_actuals_only():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments))
        return '{"actual_cost": 7240000, "budget": 10000000}'

    result = asyncio.run(run_agent(
        "what is the status of project alpha",
        "user-1",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == [("get_project_actuals", {"project_id": "alpha"})]
    assert result["tool"] == "evaluate_project_status"
    assert '"status": "Green"' in result["response"]


def test_a_sales_phrase_keeps_the_stored_revenue():
    from pbmp_agent.llm import keep_stored_figures

    reply = "The sales record is stored with product ID PBMP-CORE for geography IN."
    result = '{"kind":"actual","rows":[{"revenue":4200000,"target":5000000,"shortfall":800000,"currency":"INR","gross_margin":1260000}]}'
    fixed = keep_stored_figures(reply, result)
    assert "4200000" in fixed
    assert "5000000" in fixed
    assert "800000" in fixed
    assert "1260000" in fixed
    assert "INR" in fixed
    again = keep_stored_figures(fixed, result)
    assert again == fixed


def test_a_policy_phrase_keeps_the_stored_body():
    from pbmp_agent.llm import keep_stored_text

    reply = "The record is stored. The data is as of 2026-04-02."
    result = '{"rows":[{"title":"Sales review policy","body":"A sales review compares stored actual revenue with the stored target."}]}'
    fixed = keep_stored_text(reply, result)
    assert "Sales review policy" in fixed
    assert "stored actual revenue" in fixed
    again = keep_stored_text(fixed, result)
    assert again == fixed


def test_the_factory_returns_only_bound_agents():
    from pbmp_agent.factory import runnable_agents

    agents = runnable_agents()
    assert agents
    assert all(agent.tools_bound for agent in agents)
    assert "AGT.005" in [agent.agent_id for agent in agents]


def test_project_record_reads_use_the_stored_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append((name, arguments))
        return '{"project_id":"alpha"}'

    for message, tool in (
        ("show actuals for project alpha", "get_project_actuals"),
        ("show risks for project alpha", "get_project_risks"),
        ("show benefits for project alpha", "get_project_benefits"),
    ):
        calls.clear()
        result = asyncio.run(run_agent(
            message,
            "user-1",
            "soc-1",
            mode="deterministic",
            call_tool=fake_tool,
        ))
        assert calls[0][0] == tool
        assert calls[0][1]["project_id"] == "alpha"
        assert result["authorized"] is True


def test_actuals_without_an_id_do_not_call_a_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append(name)
        return "{}"

    result = asyncio.run(run_agent(
        "show the actuals",
        "user-1",
        "soc-1",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert result["authorized"] is False


def test_get_project_without_an_id_does_not_call_a_tool():
    calls = []

    async def fake_tool(name, arguments, user_id, society_id):
        calls.append(name)
        return "{}"

    result = asyncio.run(run_agent(
        "Show the project",
        "user-1",
        "soc-1",
        mode="deterministic",
        call_tool=fake_tool,
    ))
    assert calls == []
    assert result["authorized"] is False


def test_checkpointer_runs_without_a_request_thread_id():
    from langgraph.checkpoint.memory import MemorySaver

    async def fake_tool(name, arguments, user_id, society_id):
        return '{"projects":[{"project_id":"alpha"}],"total":1}'

    result = asyncio.run(run_agent(
        "Please list projects",
        "user-1",
        "soc-1",
        mode="deterministic",
        call_tool=fake_tool,
        checkpointer=MemorySaver(),
    ))
    assert result["authorized"] is True
    assert "alpha" in result["response"]


def test_unsupported_turn_does_not_poison_the_next_thread_message():
    from langgraph.checkpoint.memory import MemorySaver

    async def fake_tool(name, arguments, user_id, society_id):
        return '{"projects":[{"project_id":"alpha"}],"total":1}'

    memory = MemorySaver()
    denied = asyncio.run(run_agent(
        "what is the weather",
        "wa-user",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
        thread_id="whatsapp:wa-user",
        checkpointer=memory,
    ))
    assert denied["authorized"] is False
    assert "pydantic" not in denied["response"].lower()
    assert "list projects" in denied["response"].lower()

    allowed = asyncio.run(run_agent(
        "list projects",
        "wa-user",
        "local",
        mode="deterministic",
        call_tool=fake_tool,
        thread_id="whatsapp:wa-user",
        checkpointer=memory,
    ))
    assert allowed["authorized"] is True
    assert allowed["intention"] == "list_projects"
    assert "alpha" in allowed["response"]
    assert "literal_error" not in allowed["response"]


def test_channel_token_is_required(monkeypatch):
    monkeypatch.setenv("PBMP_AGENT_TOKEN", "test-channel-token")
    monkeypatch.setenv("PBMP_LLM_MODE", "deterministic")
    from pbmp_agent.api import app

    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200
    assert "AGT.004" in health.json()["agents"]
    denied = client.post("/intentions", json={"message": "list projects", "user_id": "user-1", "society_id": "soc-1"})
    assert denied.status_code == 401
    denied_harness = client.post("/harness", json={"message": "Plan a Goa holiday", "user_id": "user-1"})
    assert denied_harness.status_code == 401
    specs = client.get("/harness/specs", headers={"Authorization": "Bearer test-channel-token"})
    assert specs.status_code == 200
    assert len(specs.json()["capabilities"]) == 12
    allowed = client.post(
        "/intentions",
        headers={"Authorization": "Bearer test-channel-token"},
        json={"message": "list projects", "user_id": "", "society_id": "soc-1"},
    )
    assert allowed.status_code == 200
    body = allowed.json()
    assert body["authorized"] is False
    assert body["tool"] is None
    os.environ.pop("PBMP_AGENT_TOKEN", None)
