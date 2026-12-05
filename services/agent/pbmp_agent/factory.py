"""The factory returns only agents whose tools are bound to a PBMP function."""

from pbmp_agent.definitions import AGENTS, AgentDefinition


def runnable_agents() -> list[AgentDefinition]:
    return [agent for agent in AGENTS if agent.tools_bound]
