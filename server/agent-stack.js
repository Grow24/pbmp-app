/** External agent roles used by PBMP: manufacturer, aggregator, and manager. */

export function inspectAgentStack({
  researcher,
  browser,
  openhands,
  router,
  agent,
} = {}) {
  return {
    manufacturer: {
      role: 'Builds specialist agents that do one job.',
      agents: [
        { id: 'gpt-researcher', name: 'GPT Researcher', job: 'Cited web research', ok: Boolean(researcher?.ok) },
        { id: 'browser-use', name: 'Browser Use', job: 'Opens an allowlisted public page', ok: Boolean(browser?.ok) },
        { id: 'openhands', name: 'OpenHands', job: 'Inspects the sandbox and proposes a code fix', ok: Boolean(openhands?.ok) },
      ],
    },
    aggregator: {
      role: 'Collects model providers behind one gateway and applies the situation rules.',
      gateway: 'LiteLLM',
      openrouter: Boolean(router?.openrouter),
      provider: router?.provider || 'direct',
      local: {
        ollama: 'Downloads the model',
        llama: 'Runs the GGUF',
        vllm: 'Serves the virtual LLM',
      },
      rules: router?.rules || [],
    },
    manager: {
      role: 'Receives the user request, picks the agent or tool, keeps guardrails, and returns one answer.',
      name: 'PBMP Workbench',
      agentService: Boolean(agent?.ok),
      harness: 'Deep Agents',
      patternAgents: [
        'Sales Development Representative',
        'Lead Qualification & Follow-Up Draft',
        'Stage History Summarizer',
        'Ticket Escalation & Triage',
        'Inventory Intelligence Planner',
      ],
    },
  }
}
