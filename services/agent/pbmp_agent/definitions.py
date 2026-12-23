"""Agent definitions. The factory instantiates only agents whose tools are bound."""

from pydantic import BaseModel, Field


class AgentDefinition(BaseModel):
    agent_id: str
    name: str
    competency: str
    intentions: list[str]
    knowledge: list[str]
    tools: list[str]
    authority: str
    llm_alias: str
    runtime: str = "langgraph"
    role: str = "specialist"
    tools_bound: bool = False


# Society tools call stored PBMP functions. The model does not write SQL.
# Amounts and rule text are the stored rows, not a live ledger or a filed statute.
AGENTS: tuple[AgentDefinition, ...] = (
    AgentDefinition(
        agent_id="AGT.000",
        name="Master Agent",
        competency="Route a validated intention to one specialist",
        intentions=[
            "list_projects",
            "get_project",
            "get_project_actuals",
            "get_project_risks",
            "get_project_benefits",
            "retrieve_rights",
            "retrieve_obligations",
            "retrieve_bye_law",
            "validate_rule",
            "raise_ticket",
            "retrieve_ticket_status",
            "modify_ticket",
            "cancel_ticket",
            "escalate_ticket",
            "retrieve_dues",
            "calculate_penalty",
            "retrieve_payments",
            "retrieve_sales",
            "retrieve_sales_forecast",
            "retrieve_governance_rule",
            "retrieve_knowledge",
            "evaluate_project_status",
        ],
        knowledge=[],
        tools=[],
        authority="Routing only. This agent does not call tools or write SQL.",
        llm_alias="pbmp-intention",
        role="router",
        tools_bound=True,
    ),
    AgentDefinition(
        agent_id="AGT.001",
        name="Legal Agent",
        competency="Society Laws",
        intentions=["retrieve_rights", "retrieve_obligations", "retrieve_bye_law", "validate_rule"],
        knowledge=["Stored bye-law rows"],
        tools=["get_bye_law", "validate_rule"],
        authority="Read stored bye-law rows for the authenticated society. These are not a filed statute.",
        llm_alias="pbmp-communication",
        tools_bound=True,
    ),
    AgentDefinition(
        agent_id="AGT.002",
        name="Facility Agent",
        competency="Facility Mgmt",
        intentions=["raise_ticket", "retrieve_ticket_status", "modify_ticket", "cancel_ticket", "escalate_ticket"],
        knowledge=["Stored facility tickets"],
        tools=["create_ticket", "get_ticket_status", "modify_ticket", "cancel_ticket", "escalate_ticket"],
        authority="Read, store, modify, cancel, and escalate tickets for the authenticated society.",
        llm_alias="pbmp-communication",
        tools_bound=True,
    ),
    AgentDefinition(
        agent_id="AGT.003",
        name="Finance Agent",
        competency="Financial Mgmt",
        intentions=["retrieve_dues", "calculate_penalty", "retrieve_payments", "retrieve_sales", "retrieve_sales_forecast"],
        knowledge=["Stored dues, payments, and sales rows"],
        tools=["calculate_dues", "calculate_penalty", "get_payments", "get_sales", "get_sales_forecast"],
        authority="Read stored dues, payments, and sales. Penalty uses the stored rate. These rows are not a live ledger.",
        llm_alias="pbmp-reasoning",
        tools_bound=True,
    ),
    AgentDefinition(
        agent_id="AGT.004",
        name="Governance Agent",
        competency="Governance",
        intentions=["retrieve_governance_rule", "retrieve_knowledge"],
        knowledge=["Stored governance rules, policies, and manuals"],
        tools=["get_governance_rule", "search_knowledge"],
        authority="Read stored governance rows, policies, and manuals for the authenticated society.",
        llm_alias="pbmp-reasoning",
        tools_bound=True,
    ),
    AgentDefinition(
        agent_id="AGT.005",
        name="Project Agent",
        competency="Stored PBMP project records",
        intentions=[
            "list_projects",
            "get_project",
            "get_project_actuals",
            "get_project_risks",
            "get_project_benefits",
            "evaluate_project_status",
        ],
        knowledge=["PBMP project register"],
        tools=[
            "list_projects",
            "get_project",
            "get_project_actuals",
            "get_project_risks",
            "get_project_benefits",
        ],
        authority="Read stored project records for an authenticated user. These are not a live finance feed.",
        llm_alias="pbmp-communication",
        tools_bound=True,
    ),
)

# Intentions the running service can fulfill today, and the one tool each maps to.
BOUND_INTENTION_TOOLS: dict[str, str] = {
    "list_projects": "list_projects",
    "get_project": "get_project",
    "get_project_actuals": "get_project_actuals",
    "get_project_risks": "get_project_risks",
    "get_project_benefits": "get_project_benefits",
    "retrieve_rights": "get_bye_law",
    "retrieve_obligations": "get_bye_law",
    "retrieve_bye_law": "get_bye_law",
    "validate_rule": "validate_rule",
    "raise_ticket": "create_ticket",
    "retrieve_ticket_status": "get_ticket_status",
    "modify_ticket": "modify_ticket",
    "cancel_ticket": "cancel_ticket",
    "escalate_ticket": "escalate_ticket",
    "retrieve_dues": "calculate_dues",
    "calculate_penalty": "calculate_penalty",
    "retrieve_payments": "get_payments",
    "retrieve_sales": "get_sales",
    "retrieve_sales_forecast": "get_sales_forecast",
    "retrieve_governance_rule": "get_governance_rule",
    "retrieve_knowledge": "search_knowledge",
    "evaluate_project_status": "get_project_actuals",
}

PROJECT_RECORD_INTENTIONS = {
    "get_project",
    "get_project_actuals",
    "get_project_risks",
    "get_project_benefits",
    "evaluate_project_status",
}

SALES_INTENTIONS = {"retrieve_sales", "retrieve_sales_forecast"}


def agent_by_id(agent_id: str) -> AgentDefinition:
    for agent in AGENTS:
        if agent.agent_id == agent_id:
            return agent
    raise KeyError(agent_id)


def specialist_for(intention: str) -> AgentDefinition | None:
    for agent in AGENTS:
        if agent.role == "specialist" and intention in agent.intentions:
            return agent
    return None


def bound_tool_names() -> list[str]:
    names: list[str] = []
    for agent in AGENTS:
        if agent.tools_bound:
            names.extend(agent.tools)
    return sorted(set(names))


class AgentCatalogue(BaseModel):
    agents: list[AgentDefinition] = Field(default_factory=lambda: list(AGENTS))

    def runnable(self) -> list[AgentDefinition]:
        return [agent for agent in self.agents if agent.tools_bound or agent.role == "router"]
