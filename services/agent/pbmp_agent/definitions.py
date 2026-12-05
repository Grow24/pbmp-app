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


# Society, facility, finance and governance tools are named here so the
# catalogue is complete. They stay unbound until a real PBMP function exists
# to wrap. Project tools are bound because pbmp-canvas already runs them.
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
        intentions=["retrieve_rights", "retrieve_obligations"],
        knowledge=["Legal Knowledge Base"],
        tools=["get_bye_law", "validate_rule"],
        authority="Legal information",
        llm_alias="pbmp-communication",
        tools_bound=False,
    ),
    AgentDefinition(
        agent_id="AGT.002",
        name="Facility Agent",
        competency="Facility Mgmt",
        intentions=["raise_ticket", "retrieve_ticket_status"],
        knowledge=["Assets", "Facilities"],
        tools=["create_ticket", "get_ticket_status"],
        authority="Authorized tickets",
        llm_alias="pbmp-communication",
        tools_bound=False,
    ),
    AgentDefinition(
        agent_id="AGT.003",
        name="Finance Agent",
        competency="Financial Mgmt",
        intentions=["retrieve_dues", "calculate_penalty"],
        knowledge=["Financial Rules"],
        tools=["calculate_dues", "get_payments"],
        authority="Authorized financial records",
        llm_alias="pbmp-reasoning",
        tools_bound=False,
    ),
    AgentDefinition(
        agent_id="AGT.004",
        name="Governance Agent",
        competency="Governance",
        intentions=["retrieve_governance_rule"],
        knowledge=["Governance rules"],
        tools=["get_governance_rule"],
        authority="Authorized governance records",
        llm_alias="pbmp-reasoning",
        tools_bound=False,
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
}

PROJECT_RECORD_INTENTIONS = {
    "get_project",
    "get_project_actuals",
    "get_project_risks",
    "get_project_benefits",
}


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
