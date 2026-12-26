/** Situation rules for LiteLLM aliases. OpenRouter is used only when its key is set. */

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

export const MODEL_RULES = [
  {
    situation: 'ollama',
    alias: 'pbmp-ollama',
    openrouterAlias: 'pbmp-ollama',
    when: 'The user asks Ollama to answer. Ollama is the downloader and can also serve the model.',
  },
  {
    situation: 'vllm',
    alias: 'pbmp-vllm',
    openrouterAlias: 'pbmp-vllm',
    when: 'The user asks vLLM to answer. vLLM is the virtual LLM runtime behind LiteLLM.',
  },
  {
    situation: 'local',
    alias: 'pbmp-local',
    openrouterAlias: 'pbmp-local',
    when: 'The user asks for the local model. llama.cpp runs the GGUF that Ollama downloaded.',
  },
  {
    situation: 'intention',
    alias: 'pbmp-intention',
    openrouterAlias: 'pbmp-or-intention',
    when: 'The agent classifies a stored PBMP intention.',
  },
  {
    situation: 'reasoning',
    alias: 'pbmp-reasoning',
    openrouterAlias: 'pbmp-or-reasoning',
    when: 'Lead qualification, deal stage history, ticket triage, inventory planning, risk, or a board decision.',
  },
  {
    situation: 'research',
    alias: 'pbmp-communication',
    openrouterAlias: 'pbmp-or-communication',
    when: 'GPT Researcher, Browser Use, or OpenHands already returned a result and chat must phrase it.',
  },
  {
    situation: 'communication',
    alias: 'pbmp-communication',
    openrouterAlias: 'pbmp-or-communication',
    when: 'Everyday workbench chat.',
  },
]

export function openRouterConfigured(env = process.env) {
  return Boolean(envFirst(env, ['OPENROUTER_API_KEY']))
}

export function preferredProvider(env = process.env) {
  const selected = envFirst(env, ['PBMP_LLM_PROVIDER']).toLowerCase()
  if (selected === 'openrouter' && openRouterConfigured(env)) return 'openrouter'
  if (selected === 'openai') return 'openai'
  if (openRouterConfigured(env) && !envFirst(env, ['OPENAI_API_KEY', 'AI_API_KEY'])) return 'openrouter'
  return 'openai'
}

export function detectSituation(message, hint = '') {
  const forced = String(hint || '').trim().toLowerCase()
  if (MODEL_RULES.some((rule) => rule.situation === forced)) return forced
  const text = String(message || '').trim().toLowerCase()
  if (!text) return 'communication'
  if (/\b(use ollama|ollama model|pbmp-ollama)\b/.test(text)) return 'ollama'
  if (/\b(use vllm|vllm model|pbmp-vllm|virtual llm|virtual-llm)\b/.test(text)) return 'vllm'
  if (/\b(local model|pbmp-local|use llama|llama\.cpp|llamacpp)\b/.test(text)) return 'local'
  if (/\b(qualify|qualification|sdr|lead|stage history|deal stage|triage|inventory|stock|shortage|reorder|board summary|risk analysis)\b/.test(text)) {
    return 'reasoning'
  }
  if (/\b(research|browse|openhands|failed tests?|cited report)\b/.test(text)) return 'research'
  return 'communication'
}

export function routeModel({ message = '', situation = '', gateway = '', fallbackModel = '', env = process.env } = {}) {
  const chosen = detectSituation(message, situation)
  const rule = MODEL_RULES.find((item) => item.situation === chosen) || MODEL_RULES[MODEL_RULES.length - 1]
  if (gateway !== 'litellm') {
    return {
      situation: chosen,
      alias: fallbackModel || 'gpt-4o-mini',
      provider: 'direct',
      rule: rule.when,
    }
  }
  const provider = chosen === 'local' || chosen === 'ollama' || chosen === 'vllm' ? chosen : preferredProvider(env)
  const alias = provider === 'openrouter' ? rule.openrouterAlias : rule.alias
  return {
    situation: chosen,
    alias,
    provider,
    rule: rule.when,
  }
}

export function inspectRouter(env = process.env, gateway = '') {
  return {
    gateway: gateway || 'direct',
    openrouter: openRouterConfigured(env),
    provider: gateway === 'litellm' ? preferredProvider(env) : 'direct',
    rules: MODEL_RULES.map((rule) => ({
      situation: rule.situation,
      alias: preferredProvider(env) === 'openrouter' && rule.situation !== 'local' && rule.situation !== 'ollama' && rule.situation !== 'vllm' ? rule.openrouterAlias : rule.alias,
      when: rule.when,
    })),
  }
}
