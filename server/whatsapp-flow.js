/** WhatsApp Flow messages. A Flow is sent only when a published Flow id is configured. */

export function configuredFlowId(env = process.env) {
  return String(env.WHATSAPP_FLOW_ID || '').trim()
}

export function wantsFlow(text) {
  const value = String(text || '').trim().toLowerCase()
  return ['form', 'flow', 'open form'].includes(value)
}

export function flowMessage(flowId) {
  const id = String(flowId || '').trim()
  if (!id) return null
  return {
    label: 'Stored question form',
    interactive: {
      type: 'flow',
      body: { text: 'Choose a stored PBMP question.' },
      action: {
        name: 'flow',
        parameters: {
          flow_message_version: '3',
          flow_id: id,
          flow_cta: 'Open form',
          flow_token: 'pbmp-stored-question',
          flow_action: 'navigate',
        },
      },
    },
  }
}

export function choiceFromFlowReply(responseJson) {
  try {
    const parsed = typeof responseJson === 'string' ? JSON.parse(responseJson) : responseJson
    return String(parsed?.choice || '').trim()
  } catch {
    return ''
  }
}
