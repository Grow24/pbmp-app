import { randomUUID } from 'node:crypto'
import { runProgram } from './code-run.js'
import { dbConfig, pool } from './db.js'
import {
  inboxKeyConfigured,
  inboxKeyMatches,
  listWhatsAppThread,
  listWhatsAppThreads,
  saveWhatsAppMessage,
} from './whatsapp-inbox.js'
import {
  catalogSnapshot,
  deleteAgent,
  deleteSkill,
  deleteTeammate,
  publicCatalog,
  runtimeOverrides,
  runtimePublic,
  saveAgent,
  saveRuntime,
  saveSkill,
  saveTeammate,
} from './catalog.js'
import { activeMcpCount, openMcpSession } from './mcp.js'
import {
  claimWhatsAppMessage,
  checkWhatsAppGraph,
  isWhatsAppStatusOnly,
  readWhatsAppStatuses,
  readWhatsAppTexts,
  rememberWhatsAppMessage,
  verifyWhatsAppChallenge,
  whatsAppAccessToken,
  whatsAppGraphUrl,
  whatsAppPhoneNumberId,
  whatsAppReady,
} from './whatsapp-channel.js'
import { followUpMessages, menuMessages, phraseForChoice, wantsMenu } from './whatsapp-interactive.js'
import { cardChartPng, chartUrl, figureChartPng, projectChartPng, readChart, rememberChart } from './whatsapp-chart.js'
import { sampleImageAsset, sampleImageCaption, sampleImageKind, sampleStoredImageAsset, sampleStoredImageCaption, sampleStoredImageKind, sampleStoredPdfAsset, sampleStoredPdfCaption, sampleStoredPdfKind, sampleVideoAsset, sampleVideoCaption, sampleVideoKind } from './whatsapp-sample.js'
import { storedRecordReply, wantsStoredRecord } from './whatsapp-links.js'
import fs from 'node:fs'
import {
  loadWhatsAppLocation,
  locationMessage,
  locationRequestMessage,
  readSharedLocation,
  saveWhatsAppLocation,
  wantsLocationRequest,
  wantsStoredLocation,
} from './whatsapp-location.js'
import { configuredFlowId, flowMessage, wantsFlow } from './whatsapp-flow.js'
import {
  chatGptPacketText,
  closeOpenAiPipe,
  imageDataUrl,
  openAiPipeAccount,
  openOpenAiPipe,
  readChatGptContent,
  readOpenAiConnect,
  splitChatGptText,
  wantsOpenAiDisconnect,
  withRequestedImage,
} from './whatsapp-openai.js'
import { buildUsageSnapshot, formatUsageReply, recordUsage, usagePageUrl, wantsUsageReport } from './openai-usage.js'
import {
  answerWhatsAppApiCall,
  applyStoredApiConfig,
  formatApiCallReply,
  readWhatsAppApiCall,
  runWhatsAppApiCall,
} from './whatsapp-api-call.js'
import {
  paymentCheckoutButton,
  startWhatsAppCheckout,
  wantsWhatsAppPayment,
} from './whatsapp-payment.js'
import { readWhatsAppToolCall, runWhatsAppToolCall } from './whatsapp-tool.js'
import { readWhatsAppBacalhau, runWhatsAppBacalhau } from './whatsapp-bacalhau.js'
import {
  analyzeZohoDealSubject,
  readWhatsAppZohoDealAnalyzer,
  runWhatsAppZohoDealAnalyzer,
  whatsAppDealAnalyzerAllowed,
  whatsAppDealAnalyzerDeniedText,
  whatsAppDealAnalyzerWaitText,
  zohoZiaReady,
} from './zoho-zia-agent.js'
import { loadDealDirectory } from './zoho-deal-directory.js'
import {
  analyzeSalesforceOpportunitySubject,
  readWhatsAppSalesforceCoach,
  runWhatsAppSalesforceCoach,
  salesforceAgentReady,
  whatsAppSalesforceCoachAllowed,
  whatsAppSalesforceCoachDeniedText,
  whatsAppSalesforceCoachWaitText,
} from './salesforce-agent.js'
import {
  activeWhatsAppNamedThread,
  listAllWhatsAppNamedThreadMessages,
  loadedThreadSystemPrompt,
  readWhatsAppThreadCommand,
  recordActiveWhatsAppThreadTurn,
  runWhatsAppThreadCommand,
  threadHistoryWindow,
  whatsAppAgentThreadId,
} from './whatsapp-thread.js'
import {
  importChatGptAsset,
  importChatGptConversations,
} from './chatgpt-export.js'
import { readableChatGptText } from './chatgpt-visual.js'
import {
  buildThreadContext,
  chatGptThreadSystemPrompt,
  findChatGptLinkByWorkbench,
  getChatGptThread,
  getChatGptThreadAsset,
  listChatGptLinks,
  openChatGptThread,
  saveChatGptThreadTurn,
  searchChatGptThreads,
} from './chatgpt-thread-tools.js'
import {
  appendChatGptZipChunk,
  chatgptImportStatus,
  finishChatGptZipUpload,
  startChatGptZipUpload,
} from './chatgpt-zip.js'
import { askAgent, askHarness, inspectAgent } from './agent-client.js'
import { wantsHarness } from './agent-harness.js'
import { inspectResearcher, researchTopic, wantsWebResearch } from './research-client.js'
import { inspectLocalModel, isPrivateRuntime, localRuntimeForSituation } from './local-model.js'
import { browseWebsite, inspectBrowser, wantsBrowserTask } from './browser-client.js'
import { inspectOpenHands, runCodeTask, wantsCodeTask } from './openhands-client.js'
import { wantsStoredKnowledge } from './knowledge-rag.js'
import { searchKnowledge } from './mcp-records.js'
import { inspectLiteLLM, readChatConfig, readMediaConfig, resolveChatConfig } from './ai-config.js'
import { inspectRouter, routeModel } from './model-router.js'
import { inspectAgentStack } from './agent-stack.js'
import {
  patternReportText,
  runPatternAgent,
  wantsInventoryPlan,
  wantsLeadWork,
  wantsPatternAgent,
  wantsSdr,
  wantsStageHistory,
  wantsTicketTriage,
} from './pattern-agents.js'
import {
  clearWhatsAppWait,
  loadWhatsAppWait,
  materialImages,
  materialText,
  mergeWaitMaterialIntoApiCall,
  readWhatsAppWaitKeyword,
  saveWhatsAppWaitApi,
  saveWhatsAppWaitMaterial,
  startWhatsAppWait,
  whatsAppWaitActive,
  whatsAppWaitApiReply,
  whatsAppWaitEmptyReply,
  whatsAppWaitNothingReply,
  whatsAppWaitSavedReply,
  whatsAppWaitStartReply,
} from './whatsapp-wait.js'
import {
  loadWhatsAppApiConfig,
  readWhatsAppApiConfigCommand,
  redactWhatsAppApiConfigText,
  saveWhatsAppApiConfig,
  splitStoredApiConfig,
} from './whatsapp-api-config.js'
import {
  buildWhatsAppHistoryBackup,
  listDueWhatsAppBackups,
  listWhatsAppHistory,
  markWhatsAppBackupSent,
  readWhatsAppBackupCommand,
  setWhatsAppAutoBackup,
  whatsAppBackupCaption,
  whatsAppBackupTransferText,
} from './whatsapp-backup.js'
import {
  ensureWhatsAppChatExportSchema,
  importWhatsAppBackupText,
  isWhatsAppHistoryBackupName,
  whatsAppChatExportReply,
} from './whatsapp-chat-export.js'
import { downloadWhatsAppMedia, isWhatsAppImageMedia, sniffImageMime } from './whatsapp-media.js'
import { finishWhatsAppJob, listPendingWhatsAppJobs, saveWhatsAppJob, saveWhatsAppJobReply } from './whatsapp-jobs.js'
import { claimFailedOutboundRetry, markOutboundStatus, saveOutboundReceipt } from './whatsapp-delivery.js'
import {
  callingUnavailableReply,
  prepareWhatsAppVoice,
  sampleVoiceScript,
  synthesizeVoice,
  transcribeAudio,
  videoReplyUnavailableReply,
  wantsCalling,
  wantsVideoReply,
  wantsVoiceReply,
} from './whatsapp-speech.js'
import { scheduleWhatsAppWebhookForward, shouldForwardWhatsAppWebhook } from './whatsapp-wacrm-forward.js'

function agentBySlug(slug) {
  const agents = catalogSnapshot().agents.filter((item) => item.isActive !== false)
  return agents.find((item) => item.slug === slug) || agents[0]
}

function activeTeam() {
  return catalogSnapshot().team.filter((item) => item.isActive !== false)
}

function envFirst(...keys) {
  for (const key of keys) {
    const value = process.env[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

function detectProvider(config) {
  const base = String(config.base || '').toLowerCase()
  const model = String(config.model || '').toLowerCase()
  if (/generativelanguage|googleapis\.com/.test(base) || model.includes('gemini')) {
    return { id: 'gemini', label: 'Gemini (Google)' }
  }
  if (/anthropic/.test(base) || model.includes('claude')) {
    return { id: 'claude', label: 'Claude (Anthropic)' }
  }
  if (base.includes('openrouter')) {
    return { id: 'openrouter', label: 'OpenRouter' }
  }
  if (config.gateway === 'litellm' || base.includes('litellm') || /:4000(\/|$)/.test(base)) {
    return { id: 'litellm', label: 'LiteLLM gateway' }
  }
  if (/ollama|11434/.test(base) || /localhost|127\.0\.0\.1/.test(base)) {
    return { id: 'ollama', label: 'Local model (Ollama / compatible)' }
  }
  if (base.includes('openai.com')) {
    return { id: 'chatgpt', label: 'ChatGPT (OpenAI)' }
  }
  return { id: 'remote', label: 'OpenAI-compatible API' }
}

function mysqlLabel() {
  return `${dbConfig.database} on ${dbConfig.host}:${dbConfig.port}`
}

function buildInfoPath({
  context = {},
  historyCount = 0,
  imageName,
  mentions = [],
  usedRemote,
  fallbackError,
  taggedCount = 0,
  mcpNotes = [],
  routedModel = '',
  situation = '',
  config = aiConfig(),
  threadTitle = '',
}) {
  const provider = detectProvider(config)
  const modelName = routedModel || config.model
  const blocks = Array.isArray(context.blocks) ? context.blocks : []
  const titles = blocks
    .map((block) => block.title || block.type)
    .filter(Boolean)
    .slice(0, 8)
  const canvas = [context.title, context.tab, context.subtab].filter(Boolean).join(' · ') || 'open canvas'
  const steps = [
    {
      n: 1,
      title: 'This workbench',
      detail: `Chat POST /api/ai/chat from ${canvas}. Question stayed inside PBMP — it was not typed into a public ChatGPT or Gemini window.`,
    },
    {
      n: 2,
      title: `MySQL · ${mysqlLabel()}`,
      detail: threadTitle
        ? `Looked up this conversation in ai_conversations / ai_messages (${historyCount} prior turn${historyCount === 1 ? '' : 's'}). This chat is continuing the imported ChatGPT thread "${threadTitle}".`
        : `Looked up this conversation in ai_conversations / ai_messages (${historyCount} prior turn${historyCount === 1 ? '' : 's'}). Canvas facts on the request came from content_items.`,
    },
    {
      n: 3,
      title: threadTitle ? 'ChatGPT thread history attached' : 'Canvas facts attached',
      detail: threadTitle
        ? `${historyCount} earlier thread message${historyCount === 1 ? '' : 's'} sent as context. Dashboard canvas facts were not used for this reply.`
        : titles.length
          ? `${blocks.length} block${blocks.length === 1 ? '' : 's'} sent as context: ${titles.join(', ')}${blocks.length > titles.length ? '…' : ''}.`
          : 'No structured canvas blocks were attached this turn.',
    },
  ]

  if (usedRemote) {
    steps.push({
      n: 4,
      title: provider.label,
      detail: threadTitle
        ? `Called ${config.base}/chat/completions · model ${modelName}${situation ? ` · situation ${situation}` : ''}. Sent: system prompt for the imported ChatGPT thread, ${historyCount} earlier thread message${historyCount === 1 ? '' : 's'}, this question${imageName ? `, and image ${imageName}` : ''}. Did not send DB passwords or other users' chats.`
        : `Called ${config.base}/chat/completions · model ${modelName}${situation ? ` · situation ${situation}` : ''}. Sent: system prompt (PBMP role + canvas facts), last ${Math.min(historyCount, 16)} turns, this question${imageName ? `, and image ${imageName}` : ''}. Did not send DB passwords or other users' chats.`,
    })
  } else if (fallbackError) {
    steps.push({
      n: 4,
      title: `${provider.label} failed — local fallback`,
      detail: `Tried ${config.base} · ${modelName}, then stopped. Error: ${String(fallbackError).slice(0, 180)}. Reply was built here from canvas facts. ChatGPT / Gemini were not used for the final answer.`,
    })
  } else {
    steps.push({
      n: 4,
      title: 'Local canvas assistant',
      detail: 'AI_API_KEY is empty, so this reply was written on the PBMP server from the open canvas. It did not go to ChatGPT or Gemini.',
    })
  }

  if (mcpNotes.length) {
    steps.push({
      n: 0,
      title: 'MCP tools',
      detail: mcpNotes.join(' '),
    })
  }

  steps.push({
    n: 0,
    title: 'Saved in MySQL',
    detail:
      `Reply stored in ${mysqlLabel()} · ai_messages.` +
      (taggedCount ? ` Also wrote ${taggedCount} Highlight row${taggedCount === 1 ? '' : 's'} to content_items.` : '') +
      (mentions.length ? ` Tags: ${mentions.join(', ')}.` : ''),
  })

  return {
    used: usedRemote ? provider.id : fallbackError ? 'fallback' : 'local',
    provider: usedRemote ? provider.label : fallbackError ? 'Local fallback' : 'Local canvas assistant',
    steps: steps.map((step, index) => ({ ...step, n: index + 1 })),
  }
}

function patternToolName(message) {
  if (wantsSdr(message)) return 'run_sdr'
  if (wantsLeadWork(message)) return 'qualify_leads'
  if (wantsStageHistory(message)) return 'summarize_deal_stages'
  if (wantsTicketTriage(message)) return 'triage_tickets'
  if (wantsInventoryPlan(message)) return 'plan_inventory'
  return 'pattern_agent'
}

function aiConfig() {
  return readChatConfig(process.env, runtimeOverrides())
}

async function liveChatConfig() {
  return resolveChatConfig(process.env, runtimeOverrides())
}

function chatModelName(config, model) {
  const selected = model || config.model
  if (config.gateway === 'direct' && String(selected).startsWith('pbmp-')) return config.model
  return selected
}

function mediaConfig() {
  return readMediaConfig(process.env, runtimeOverrides())
}

function mapProject(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    menuItemId: row.menu_item_id,
    description: row.description || '',
  }
}

function mapConversation(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    canvasSlug: row.canvas_slug,
    tabSlug: row.tab_slug || '',
    subtabSlug: row.subtab_slug || '',
    agentSlug: row.agent_slug || 'general',
    title: row.title,
    archived: Boolean(row.archived),
    pinned: Boolean(row.pinned),
    temporary: Boolean(row.temporary),
    updatedAt: row.updated_at,
    level: row.level || '',
    projectName: row.projectName || '',
    chatgptThreadId: row.chatgpt_thread_id || null,
    chatgptThreadTitle: row.chatgpt_thread_title || '',
  }
}

async function attachChatGptLinks(conversations) {
  const list = Array.isArray(conversations) ? conversations : [conversations]
  const links = await listChatGptLinks(pool)
  const byWorkbench = new Map(links.map((item) => [item.workbenchConversationId, item]))
  const attached = list.map((conversation) => {
    const link = conversation?.id ? byWorkbench.get(conversation.id) : null
    return {
      ...conversation,
      chatgptThreadId: link?.chatgptConversationId || conversation?.chatgptThreadId || null,
      chatgptThreadTitle: link?.title || conversation?.chatgptThreadTitle || '',
    }
  })
  return Array.isArray(conversations) ? attached : attached[0]
}

function menuTrailLabel(slug, bySlug, byId) {
  const current = bySlug.get(slug)
  if (!current) return slug || ''
  const trail = []
  let walk = current
  const seen = new Set()
  while (walk && !seen.has(walk.id)) {
    seen.add(walk.id)
    trail.unshift(walk.label)
    walk = walk.parent_id ? byId.get(walk.parent_id) : null
  }
  return trail.join(' > ')
}

async function listAllConversations(includeArchived = false) {
  const sql = includeArchived
    ? 'SELECT * FROM ai_conversations WHERE temporary = 0 ORDER BY pinned DESC, updated_at DESC'
    : 'SELECT * FROM ai_conversations WHERE archived = 0 AND temporary = 0 ORDER BY pinned DESC, updated_at DESC'
  const [rows] = await pool.query(sql)
  const [items] = await pool.query('SELECT id, slug, label, parent_id FROM menu_items')
  const [tabs] = await pool.query('SELECT id, slug, label, menu_item_id FROM canvas_tabs')
  const [subtabs] = await pool.query('SELECT slug, label, tab_id FROM canvas_subtabs')
  const [projects] = await pool.query('SELECT id, name FROM ai_projects')
  const bySlug = new Map(items.map((item) => [item.slug, item]))
  const byId = new Map(items.map((item) => [item.id, item]))
  const projectName = new Map(projects.map((item) => [item.id, item.name]))
  return attachChatGptLinks(rows.map((row) => {
    const item = bySlug.get(row.canvas_slug)
    const tab =
      tabs.find((entry) => entry.slug === row.tab_slug && entry.menu_item_id === item?.id) ||
      tabs.find((entry) => entry.slug === row.tab_slug)
    const sub = tab ? subtabs.find((entry) => entry.slug === row.subtab_slug && entry.tab_id === tab.id) : null
    const menu = menuTrailLabel(row.canvas_slug, bySlug, byId)
    const level = [menu || row.canvas_slug || 'Workspace', tab?.label, sub?.label].filter(Boolean).join(' · ')
    return mapConversation({ ...row, level, projectName: projectName.get(row.project_id) || '' })
  }))
}

function parseTrace(value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function parseImages(value) {
  if (Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) return parsed
    } catch {
      return []
    }
  }
  return []
}

function mapMessage(row) {
  const images = parseImages(row.images_json)
  return {
    id: row.id,
    role: row.role,
    text: readableChatGptText(row.text),
    imageName: row.image_name,
    imageData: row.image_data,
    images,
    createdAt: row.created_at,
    path: parseTrace(row.trace_json),
  }
}

function mapArtifact(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    messageId: row.message_id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    savedContentId: row.saved_content_id,
    inLibrary: Boolean(row.in_library),
  }
}

function mapLibraryItem(row) {
  return {
    id: row.id,
    artifactId: row.artifact_id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
  }
}

function stripEchartsFence(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json|javascript|js|echarts|echart|echarts-panel|echart-panel)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()
}

function cleanLooseJson(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\\s])\/\/.*$/gm, '$1').replace(/,\s*([}\]])/g, '$1')
}

function sliceBalanced(text, start, open) {
  const close = open === '{' ? '}' : ']'
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inStr) {
      if (esc) {
        esc = false
        continue
      }
      if (ch === '\\') {
        esc = true
        continue
      }
      if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') {
      inStr = true
      continue
    }
    if (ch === open) depth += 1
    if (ch === close) {
      depth -= 1
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return ''
}

function tryJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function parseLooseJson(raw) {
  const cleaned = cleanLooseJson(stripEchartsFence(raw))
  const direct = tryJson(cleaned)
  if (direct !== undefined) return direct
  const start = cleaned.indexOf('{')
  if (start >= 0) {
    const sliced = sliceBalanced(cleaned, start, '{')
    if (sliced) return tryJson(sliced)
  }
  return undefined
}

const CHART_TYPES = new Set(['bar', 'line', 'pie', 'radar', 'funnel', 'gauge', 'scatter', 'heatmap'])

function inferSeriesType(option) {
  const series = option?.series
  const first = Array.isArray(series) ? series[0] : series
  return first && typeof first === 'object' ? first.type : undefined
}

function asPanelChart(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  if (item.option && typeof item.option === 'object' && !Array.isArray(item.option)) {
    return { type: item.type || inferSeriesType(item.option), title: item.title, option: item.option }
  }
  if (item.series && CHART_TYPES.has(item.type)) {
    const { type, title, ...option } = item
    return { type, title, option }
  }
  return null
}

function recoverPanelCharts(raw) {
  const cleaned = cleanLooseJson(stripEchartsFence(raw))
  const charts = []
  let cursor = 0
  while (cursor < cleaned.length) {
    const start = cleaned.indexOf('{', cursor)
    if (start < 0) break
    const sliced = sliceBalanced(cleaned, start, '{')
    if (!sliced) {
      cursor = start + 1
      continue
    }
    const chart = asPanelChart(tryJson(sliced))
    if (chart) charts.push(chart)
    cursor = start + 1
  }
  return charts
}

function normalizeEchartsBody(body) {
  return stripEchartsFence(body)
}

function parseEchartsOption(body) {
  const option = parseLooseJson(body)
  if (!option || typeof option !== 'object' || Array.isArray(option)) return null
  if (Array.isArray(option.charts)) return null
  const series = option.series
  if (Array.isArray(series) ? series.length > 0 : Boolean(series && typeof series === 'object')) return option
  return null
}

function parseEchartsPanel(body) {
  const data = parseLooseJson(body)
  if (data && typeof data === 'object' && Array.isArray(data.charts)) {
    const charts = data.charts.map(asPanelChart).filter(Boolean)
    if (charts.length) return { panel: true, title: data.title, charts }
  }
  const recovered = recoverPanelCharts(body)
  if (!recovered.length) return null
  const title = String(body).match(/"title"\s*:\s*"([^"]+)"/)?.[1]
  return { panel: true, title, charts: recovered }
}

function echartsTitle(body, fallback = 'EChart') {
  const option = parseEchartsOption(body)
  if (!option) return fallback
  const text = option?.title?.text || option?.series?.[0]?.name
  const type = option?.series?.[0]?.type
  if (text && type) return `EChart · ${type} — ${String(text).slice(0, 60)}`
  if (text) return String(text).slice(0, 80)
  if (type) return `EChart · ${type}`
  return fallback
}

function pushParsedArtifact(artifacts, seen, fenceKind, raw, fallbackTitle) {
  if (
    fenceKind === 'mermaid' ||
    fenceKind === 'html' ||
    fenceKind === 'svg' ||
    fenceKind === 'code' ||
    fenceKind === 'python' ||
    fenceKind === 'php' ||
    fenceKind === 'java' ||
    fenceKind === 'table'
  ) {
    const body = String(raw || '').trim()
    if (!body) return
    const key = `${fenceKind}:${body}`
    if (seen.has(key)) return
    seen.add(key)
    artifacts.push({ kind: fenceKind, title: fenceKind === 'html' ? htmlHeading(body) : fallbackTitle, body })
    return
  }
  const panel = parseEchartsPanel(raw)
  const option = panel ? null : parseEchartsOption(raw)
  if (fenceKind === 'json' && !panel && !option) return
  const kind = panel ? 'echarts-panel' : fenceKind === 'json' || option ? 'echarts' : fenceKind
  if ((kind === 'echarts-panel' && !panel) || (kind === 'echarts' && !option)) return
  const body = panel
    ? JSON.stringify({ panel: true, title: panel.title || '', charts: panel.charts })
    : option
      ? JSON.stringify(option)
      : normalizeEchartsBody(raw)
  const key = `${kind}:${body}`
  if (seen.has(key)) return
  seen.add(key)
  const panelTitle = panel?.title || (panel ? `EChart panel · ${panel.charts.length} charts` : '')
  artifacts.push({
    kind,
    title: kind === 'echarts-panel' ? panelTitle : kind === 'echarts' ? echartsTitle(body) : fallbackTitle,
    body,
  })
}

function parseArtifacts(text) {
  const artifacts = []
  const seen = new Set()
  const fences = [
    { kind: 'mermaid', re: /```mermaid\s*\n([\s\S]*?)```/gi, title: 'Process diagram' },
    { kind: 'echarts-panel', re: /```(?:echarts-panel|echart-panel)\s*\n([\s\S]*?)```/gi, title: 'EChart panel' },
    { kind: 'echarts', re: /```(?:echarts|echart)\s*\n([\s\S]*?)```/gi, title: 'EChart' },
    { kind: 'json', re: /```json\s*\n([\s\S]*?)```/gi, title: 'EChart' },
    { kind: 'html', re: /```html\s*\n([\s\S]*?)```/gi, title: 'Generated page' },
    { kind: 'svg', re: /```svg\s*\n([\s\S]*?)```/gi, title: 'SVG graphic' },
    { kind: 'table', re: /```(?:csv|table)\s*\n([\s\S]*?)```/gi, title: 'Table' },
    { kind: 'python', re: /```python\s*\n([\s\S]*?)```/gi, title: 'Python' },
    { kind: 'php', re: /```php\s*\n([\s\S]*?)```/gi, title: 'PHP' },
    { kind: 'java', re: /```java\s*\n([\s\S]*?)```/gi, title: 'Java' },
    { kind: 'code', re: /```(?:javascript|js)\s*\n([\s\S]*?)```/gi, title: 'Runnable script' },
  ]
  for (const fence of fences) {
    let match
    const re = new RegExp(fence.re.source, fence.re.flags)
    while ((match = re.exec(text))) {
      const raw = match[1].trim()
      if (!raw) continue
      pushParsedArtifact(artifacts, seen, fence.kind, raw, fence.title)
    }
  }
  const trailing = text.match(/```(mermaid|echarts-panel|echart-panel|echarts|echart|json|html|svg|csv|table|python|php|java|javascript|js)\s*\n([\s\S]*)$/i)
  if (trailing && !/```/.test(trailing[2])) {
    const lang = trailing[1].toLowerCase()
    const kind =
      lang === 'echart-panel'
        ? 'echarts-panel'
        : lang === 'echart'
          ? 'echarts'
          : lang === 'javascript' || lang === 'js'
            ? 'code'
            : lang === 'csv'
              ? 'table'
              : lang
    const title =
      kind === 'mermaid'
        ? 'Process diagram'
        : kind === 'echarts-panel'
          ? 'EChart panel'
          : kind === 'html'
            ? 'Generated page'
            : kind === 'svg'
              ? 'SVG graphic'
              : kind === 'table'
                ? 'Table'
                : kind === 'python'
                  ? 'Python'
                  : kind === 'php'
                    ? 'PHP'
                    : kind === 'java'
                      ? 'Java'
                      : kind === 'code'
                    ? 'Runnable script'
                    : 'EChart'
    pushParsedArtifact(artifacts, seen, kind, trailing[2].trim(), title)
  }
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/^#{1,3} .+$/gm, '').trim()
  if (/^#{1,3} /m.test(text) && text.length > 240 && prose.length > 160) {
    artifacts.unshift({
      kind: 'markdown',
      title: (text.match(/^#{1,3} +(.+)$/m) || ['', 'Report'])[1].slice(0, 80),
      body: text,
    })
  }
  return artifacts
}

async function insertArtifacts(conversationId, messageId, text) {
  const parsed = parseArtifacts(text)
  const saved = []
  for (const item of parsed) {
    const id = randomUUID()
    await pool.query(
      `INSERT INTO ai_artifacts (id, conversation_id, message_id, kind, title, body)
       VALUES (?,?,?,?,?,?)`,
      [id, conversationId, messageId, item.kind, item.title, item.body],
    )
    saved.push({ id, conversationId, messageId, ...item, savedContentId: null })
  }
  return saved
}

async function syncProjectsFromMenu() {
  const [items] = await pool.query('SELECT * FROM menu_items ORDER BY sort_order, id')
  const childIds = new Set(items.filter((item) => item.parent_id).map((item) => item.parent_id))
  for (const item of items) {
    const hasChildren = childIds.has(item.id)
    const isRoot = !item.parent_id
    if (!isRoot && !hasChildren && !item.canvas_title) continue
    const kind = isRoot && hasChildren ? 'programme' : isRoot ? 'client' : hasChildren ? 'workstream' : 'canvas'
    await pool.query(
      `INSERT INTO ai_projects (slug, name, kind, menu_item_id, description)
       VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE name=VALUES(name), kind=VALUES(kind), menu_item_id=VALUES(menu_item_id), description=VALUES(description)`,
      [item.slug, item.label, kind, item.id, item.canvas_description || ''],
    )
  }
}

async function listProjects() {
  await syncProjectsFromMenu()
  const [rows] = await pool.query('SELECT * FROM ai_projects ORDER BY name')
  return rows.map(mapProject)
}

async function resolveProject(canvasSlug) {
  const projects = await listProjects()
  if (!canvasSlug) return { project: projects[0] || null, projects, trail: [] }

  const [items] = await pool.query('SELECT * FROM menu_items')
  const byId = Object.fromEntries(items.map((item) => [item.id, item]))
  const current = items.find((item) => item.slug === canvasSlug)
  const trail = []
  let walk = current
  while (walk) {
    trail.unshift(walk)
    walk = walk.parent_id ? byId[walk.parent_id] : null
  }

  for (const item of [...trail].reverse()) {
    const match = projects.find((project) => project.menuItemId === item.id)
    if (match) return { project: match, projects, trail: trail.map((row) => row.label) }
  }

  if (current) {
    await pool.query(
      `INSERT INTO ai_projects (slug, name, kind, menu_item_id, description)
       VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE name=VALUES(name)`,
      [current.slug, current.label, 'canvas', current.id, current.canvas_description || ''],
    )
    const next = await listProjects()
    return {
      project: next.find((project) => project.slug === current.slug) || next[0] || null,
      projects: next,
      trail: trail.map((row) => row.label),
    }
  }

  return { project: projects[0] || null, projects, trail: [] }
}

async function listConversations(projectId, includeArchived = false) {
  const sql = includeArchived
    ? 'SELECT * FROM ai_conversations WHERE project_id = ? AND temporary = 0 ORDER BY pinned DESC, updated_at DESC'
    : 'SELECT * FROM ai_conversations WHERE project_id = ? AND archived = 0 AND temporary = 0 ORDER BY pinned DESC, updated_at DESC'
  const [rows] = await pool.query(sql, [projectId])
  return attachChatGptLinks(rows.map(mapConversation))
}

async function listMessages(conversationId) {
  const [rows] = await pool.query('SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY seq, created_at, id', [
    conversationId,
  ])
  return rows.map(mapMessage)
}

async function listArtifacts(conversationId) {
  const [rows] = await pool.query(
    `SELECT a.*, (l.id IS NOT NULL) AS in_library
     FROM ai_artifacts a
     LEFT JOIN ai_library l ON l.artifact_id = a.id
     WHERE a.conversation_id = ?
     ORDER BY a.created_at`,
    [conversationId],
  )
  return rows.map(mapArtifact)
}

async function getArtifact(id) {
  const [rows] = await pool.query(
    `SELECT a.*, (l.id IS NOT NULL) AS in_library
     FROM ai_artifacts a
     LEFT JOIN ai_library l ON l.artifact_id = a.id
     WHERE a.id = ?`,
    [id],
  )
  return rows[0] ? mapArtifact(rows[0]) : null
}

async function createConversation({
  projectId,
  canvasSlug,
  tabSlug = '',
  subtabSlug = '',
  agentSlug = 'general',
  title,
  temporary = false,
}) {
  const id = randomUUID()
  await pool.query(
    `INSERT INTO ai_conversations (id, project_id, canvas_slug, tab_slug, subtab_slug, agent_slug, title, temporary)
     VALUES (?,?,?,?,?,?,?,?)`,
    [id, projectId, canvasSlug || '', tabSlug || '', subtabSlug || '', agentSlug || 'general', title || 'New conversation', temporary ? 1 : 0],
  )
  const [rows] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [id])
  return mapConversation(rows[0])
}

function summarizeContext(context = {}) {
  const blocks = Array.isArray(context.blocks) ? context.blocks : []
  const facts = blocks
    .slice(0, 24)
    .map((block) => {
      const bits = [block.type, block.title, block.subtitle, block.value, block.body]
        .filter(Boolean)
        .map((value) => String(value).slice(0, 220))
      return `- ${bits.join(' — ')}`
    })
    .join('\n')
  return [
    `Workspace: ${context.title || 'PBMP canvas'}`,
    context.trail?.length ? `Trail: ${context.trail.join(' > ')}` : '',
    context.tab ? `Tab: ${context.tab}${context.subtab ? ` / ${context.subtab}` : ''}` : '',
    context.viewKind ? `View: ${context.viewKind}` : '',
    context.description ? `Description: ${context.description}` : '',
    Array.isArray(context.filters) && context.filters.length
      ? `Active page filters: ${context.filters.join(', ')}. Use only the remaining canvas facts after these filters.`
      : '',
    facts ? `Current canvas facts:\n${facts}` : 'No structured canvas facts were provided.',
  ]
    .filter(Boolean)
    .join('\n')
}

function wantsTable(text) {
  return /\b(csv|spreadsheet|data table|make a table|show a table)\b/i.test(text) || /\btable\b/i.test(text)
}

function wantsScript(text) {
  return /\b(javascript|runnable script)\b/i.test(text) || /\brun\b[\s\S]{0,24}\b(code|script|javascript)\b/i.test(text)
}

function wantsPython(text) {
  return /\bpython\b/i.test(text)
}

function requestedLanguage(text) {
  const source = String(text || '')
  const options = [
    ['php', /\bphp\b/gi],
    ['python', /\bpython\b/gi],
    ['java', /\bjava\b/gi],
  ]
  let best = ''
  let at = Infinity
  for (const [name, re] of options) {
    for (const match of source.matchAll(re)) {
      if (name === 'java' && /^javascript\b/i.test(source.slice(match.index))) continue
      if (match.index < at) {
        best = name
        at = match.index
      }
    }
  }
  return best
}

function requestedOperation(text) {
  const source = String(text || '')
  const rules = [
    ['square', /square|squared|वर्ग|varg/i],
    ['division', /divis|divide|divided|भाग|bhag/i],
    ['multiplication', /multipl|product|गुणा|guna/i],
    ['addition', /addit|\badd\b|\bsum\b|जोड़|jod|\bplus\b/i],
  ]
  let found = ''
  let at = Infinity
  for (const [name, re] of rules) {
    const match = re.exec(source)
    if (match && match.index < at) {
      found = name
      at = match.index
    }
  }
  return found || 'addition'
}

function mentionedNumbers(text) {
  return [...String(text || '').matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => match[0])
}

function programSource(language, operation, presets) {
  const labels = operation === 'square' ? ['Number'] : operation === 'division' ? ['Dividend', 'Divisor'] : ['First number', 'Second number']
  const fields = labels.map((label, index) => (presets[index] ? `${label}=${presets[index]}` : label)).join(' | ')
  const mark = language === 'python' ? '# pbmp-inputs: ' : '// pbmp-inputs: '
  if (language === 'php') {
    const body =
      operation === 'square'
        ? `if (!is_numeric($a)) { echo "Enter numbers only", PHP_EOL; exit; }\nshow_number($a * $a);`
        : operation === 'division'
          ? `if (!is_numeric($a) || !is_numeric($b)) { echo "Enter numbers only", PHP_EOL; exit; }\nif ((float) $b == 0.0) { echo "Cannot divide by zero", PHP_EOL; exit; }\nshow_number($a / $b);`
          : operation === 'multiplication'
            ? `if (!is_numeric($a) || !is_numeric($b)) { echo "Enter numbers only", PHP_EOL; exit; }\nshow_number($a * $b);`
            : `if (!is_numeric($a) || !is_numeric($b)) { echo "Enter numbers only", PHP_EOL; exit; }\nshow_number($a + $b);`
    const reads = operation === 'square'
      ? '$a = trim(fgets(STDIN));'
      : '$a = trim(fgets(STDIN));\n$b = trim(fgets(STDIN));'
    return `<?php\n${mark}${fields}\nfunction show_number($value) {\n  echo ((float) $value == (int) $value) ? (int) $value : $value, PHP_EOL;\n}\n${reads}\n${body}\n`
  }
  if (language === 'java') {
    const reads = operation === 'square'
      ? 'double a = Double.parseDouble(in.nextLine().trim());'
      : 'double a = Double.parseDouble(in.nextLine().trim());\n      double b = Double.parseDouble(in.nextLine().trim());'
    const body =
      operation === 'square'
        ? 'show(a * a);'
        : operation === 'division'
          ? 'if (b == 0) { System.out.println("Cannot divide by zero"); return; }\n      show(a / b);'
          : operation === 'multiplication'
            ? 'show(a * b);'
            : 'show(a + b);'
    return `${mark}${fields}\nimport java.util.Scanner;\n\npublic class Main {\n  static void show(double value) {\n    if (value == Math.rint(value)) System.out.println((long) value);\n    else System.out.println(value);\n  }\n\n  public static void main(String[] args) {\n    Scanner in = new Scanner(System.in);\n    try {\n      ${reads}\n      ${body}\n    } catch (NumberFormatException ex) {\n      System.out.println("Enter numbers only");\n    }\n  }\n}\n`
  }
  const reads = operation === 'square' ? 'a = float(input())' : 'a = float(input())\n    b = float(input())'
  const body =
    operation === 'square'
      ? 'show(a * a)'
      : operation === 'division'
        ? 'if b == 0:\n        print("Cannot divide by zero")\n    else:\n        show(a / b)'
        : operation === 'multiplication'
          ? 'show(a * b)'
          : 'show(a + b)'
  return `${mark}${fields}\ndef show(value):\n    print(int(value) if float(value).is_integer() else value)\n\ntry:\n    ${reads}\nexcept ValueError:\n    print("Enter numbers only")\nelse:\n    ${body}\n`
}

function localProgramReply(language, operation, presets) {
  const label = language === 'php' ? 'PHP' : language === 'java' ? 'Java' : 'Python'
  const ask = operation === 'square' ? 'Enter the number below and press Run.' : 'Enter the two numbers below and press Run.'
  return [
    `${label} program for ${operation}. ${ask} The result appears here.`,
    '',
    `\`\`\`${language}`,
    programSource(language, operation, presets).trimEnd(),
    '```',
  ].join('\n')
}

function wantsDiagram(text) {
  return /diagram|flowchart|mermaid|process map|architecture|bpmn/i.test(text)
}

function wantsReport(text) {
  return /report|board summary|executive|write up|write-up|document|markdown/i.test(text)
}

function wantsPanel(text) {
  return /\bpanel\b|dashboard chart|multi(?:ple)?\s+(?:chart|echart)/i.test(text)
}

function wantsChart(text) {
  if (/echart|e-chart/i.test(text)) return true
  if (wantsPanel(text)) return true
  if (/\b(?:bar|pie|line|radar|funnel|gauge|heatmap|scatter|donut|doughnut|column)\s+(?:charts?|graphs?|plots?)\b/i.test(text)) {
    return true
  }
  if (/\b(?:pie|radar|funnel|gauge|heatmap|scatter|donut|doughnut)\b/i.test(text)) return true
  return /\b(?:charts?|plot|visuali[sz]e)\b/i.test(text)
}

function requestedChartTypes(text) {
  const found = []
  if (/pie|donut|doughnut/i.test(text)) found.push('pie')
  if (/\bline\b|trend/i.test(text)) found.push('line')
  if (/radar/i.test(text)) found.push('radar')
  if (/funnel/i.test(text)) found.push('funnel')
  if (/gauge/i.test(text)) found.push('gauge')
  if (/scatter/i.test(text)) found.push('scatter')
  if (/heatmap/i.test(text)) found.push('heatmap')
  if (/\bbar\b|column/i.test(text)) found.push('bar')
  if (found.length) return found
  return ['bar', 'pie', 'radar']
}

function parseFirstNumber(raw) {
  const match = String(raw ?? '').match(/-?\d+(?:\.\d+)?/)
  return match ? Number.parseFloat(match[0]) : Number.NaN
}

function numericRows(blocks) {
  const rows = []
  for (const block of blocks) {
    const num = parseFirstNumber(block.value)
    if (block.title && Number.isFinite(num)) {
      rows.push({ name: String(block.title).slice(0, 40), value: num })
    }
  }
  return rows.slice(0, 12)
}

function pickGaugeRow(rows, message) {
  const lower = String(message || '').toLowerCase()
  return rows.find((row) => lower.includes(row.name.toLowerCase())) || rows[0]
}

function fallbackChartRows(title, blocks) {
  const named = blocks
    .filter((block) => block.title)
    .slice(0, 5)
    .map((block, index) => ({ name: String(block.title).slice(0, 40), value: 80 - index * 8 }))
  if (named.length) return named
  return [
    { name: title.slice(0, 24) || 'Workspace', value: 68 },
    { name: 'Intake', value: 72 },
    { name: 'Decide', value: 55 },
    { name: 'Deliver', value: 61 },
    { name: 'Measure', value: 48 },
  ]
}

function echartsOption(type, canvasTitle, rows, message = '') {
  const data = type === 'gauge' ? [pickGaugeRow(rows, message)].filter(Boolean) : rows
  const names = data.map((row) => row.name)
  const values = data.map((row) => row.value)
  const heading = `${canvasTitle} · ${type}`
  const max = Math.max(100, ...values, 1)

  if (type === 'pie') {
    return {
      title: { text: heading, left: 'center' },
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [{ type: 'pie', radius: ['28%', '62%'], data }],
    }
  }
  if (type === 'line') {
    return {
      title: { text: heading },
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'category', data: names },
      yAxis: { type: 'value' },
      series: [{ type: 'line', name: canvasTitle, data: values, smooth: true }],
    }
  }
  if (type === 'radar') {
    return {
      title: { text: heading },
      tooltip: {},
      radar: { indicator: data.map((row) => ({ name: row.name, max })) },
      series: [{ type: 'radar', data: [{ value: values, name: canvasTitle }] }],
    }
  }
  if (type === 'funnel') {
    return {
      title: { text: heading },
      tooltip: { trigger: 'item' },
      series: [{ type: 'funnel', left: '10%', width: '80%', data: [...data].sort((a, b) => b.value - a.value) }],
    }
  }
  if (type === 'gauge') {
    const first = data[0] || { name: canvasTitle, value: 0 }
    return {
      title: { text: heading },
      series: [
        {
          type: 'gauge',
          progress: { show: true },
          detail: { formatter: '{value}' },
          data: [{ value: first.value, name: first.name }],
        },
      ],
    }
  }
  if (type === 'scatter') {
    return {
      title: { text: heading },
      tooltip: { trigger: 'item' },
      xAxis: { type: 'value', name: 'Item' },
      yAxis: { type: 'value', name: 'Score' },
      series: [{ type: 'scatter', name: canvasTitle, data: data.map((row, index) => [index + 1, row.value]) }],
    }
  }
  if (type === 'heatmap') {
    return {
      title: { text: heading },
      tooltip: {},
      grid: { top: 60, bottom: 40 },
      xAxis: { type: 'category', data: names },
      yAxis: { type: 'category', data: ['Score'] },
      visualMap: { min: 0, max, calculable: true, orient: 'horizontal', left: 'center', bottom: 0 },
      series: [{ type: 'heatmap', data: names.map((_, index) => [index, 0, values[index]]) }],
    }
  }
  return {
    title: { text: heading },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: names, axisLabel: { rotate: names.some((name) => name.length > 10) ? 28 : 0 } },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', name: canvasTitle, data: values, itemStyle: { color: '#2563eb' } }],
  }
}

function localChartReply({ title, view, blocks, imageLine, message, filters = [] }) {
  const rows = numericRows(blocks)
  const data = rows.length ? rows : fallbackChartRows(title, blocks)
  const types = requestedChartTypes(message)
  const usePanel = wantsPanel(message) || types.length > 1
  const fences = usePanel
    ? `\`\`\`echarts-panel\n${JSON.stringify(
        {
          panel: true,
          title: `${title} · chart panel`,
          charts: types.map((type) => ({
            type,
            title: `${type} chart`,
            option: echartsOption(type, title, data, message),
          })),
        },
        null,
        2,
      )}\n\`\`\``
    : `\`\`\`echarts\n${JSON.stringify(echartsOption(types[0], title, data, message), null, 2)}\n\`\`\``
  const source = rows.length
    ? `Numbers come from the open **${view}** canvas (${data.map((row) => row.name).join(', ')}).`
    : `The open canvas had few numeric values, so this chart uses titled blocks from **${title}** as a stand-in.`
  const filterLine = Array.isArray(filters) && filters.length
    ? `Active filters: **${filters.join(', ')}**. Toggle them on the chart or the canvas filter bar to change the series.`
    : 'Use the **Filters** chips on the chart (same as the canvas filter bar) to slice the series.'
  return [
    imageLine,
    usePanel
      ? `Here is an EChart **panel** for **${title}** with ${types.join(', ')} in one view.`
      : `Here is an EChart for **${title}** (${types[0]}).`,
    source,
    filterLine,
    '',
    fences,
    '',
    usePanel
      ? 'The panel opens in **Artifacts** as one card — multiple chart types inside a single div. Ask for a single type (pie, gauge…) if you want one chart only.'
      : 'It opens in **Artifacts** the same way Mermaid diagrams do — use **Resize** or **Save to canvas**. Ask for a **panel** to put several types in one view.',
  ]
    .filter(Boolean)
    .join('\n')
}

function skillLine(context) {
  const skill = catalogSnapshot().skills.find((item) => item.slug === context.skillSlug && item.isActive !== false)
  if (!skill) return ''
  return `The user selected the skill "${skill.label}" (${skill.intent}). Follow it: ${skill.prompt}`
}

function skillIntent(context, message) {
  const skill = catalogSnapshot().skills.find((item) => item.slug === context.skillSlug && item.isActive !== false)
  if (skill?.intent && skill.intent !== 'ask') return skill.intent
  const text = String(message || '')
  if (/top risks|who owns them|risk analysis|next action for each/i.test(text)) return 'risk'
  if (/as-is|binding constraint|current-state process/i.test(text)) return 'as-is'
  if (/pricing|leakage|cycle time|related scores/i.test(text)) return 'pricing'
  if (wantsReport(text)) return 'report'
  if (wantsDiagram(text)) return 'diagram'
  if (wantsChart(text)) return 'chart'
  return 'ask'
}

function imageFacts(dataUrl, name) {
  if (!dataUrl || !String(dataUrl).startsWith('data:')) return ''
  const match = String(dataUrl).match(/^data:([^;,]+);base64,([\s\S]+)$/)
  if (!match) return ''
  let buf
  try {
    buf = Buffer.from(match[2], 'base64')
  } catch {
    return ''
  }
  const mime = match[1]
  const kb = Math.max(1, Math.round(buf.length / 1024))
  let pixels = ''
  if (mime === 'image/png' && buf.length >= 24 && buf.toString('ascii', 12, 16) === 'IHDR') {
    pixels = `${buf.readUInt32BE(16)}×${buf.readUInt32BE(20)} px`
  } else if ((mime === 'image/jpeg' || mime === 'image/jpg') && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2
    while (offset < buf.length - 8) {
      if (buf[offset] !== 0xff) break
      const marker = buf[offset + 1]
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        pixels = `${buf.readUInt16BE(offset + 7)}×${buf.readUInt16BE(offset + 5)} px`
        break
      }
      const length = buf.readUInt16BE(offset + 2)
      if (length < 2) break
      offset += 2 + length
    }
  }
  const label = name ? `**${name}**` : 'the upload'
  return `I read ${label} from its bytes: ${mime}, ${kb} KB${pixels ? `, ${pixels}` : ''}.`
}

function localRiskReply(title, blocks) {
  const risks = blocks.filter((block) => /risk|alert|inquiry|constraint|block/i.test(`${block.type} ${block.title} ${block.body}`))
  const rows = (risks.length ? risks : blocks.filter((block) => block.title)).slice(0, 5)
  if (!rows.length) {
    return `**${title}** has no risk or inquiry rows yet. Add one on the canvas, then ask for a risk analysis again.`
  }
  const lines = rows.map(
    (block, index) =>
      `${index + 1}. **${block.title || block.type}** — owner: ${block.subtitle || 'Unassigned'}. Next action: review this item on the canvas and set a date.`,
  )
  return [`Top risks on **${title}**:`, '', ...lines].join('\n')
}

function localAsIsReply(title, blocks) {
  const nodes = blocks.filter((block) => block.type === 'map_node')
  const steps = (nodes.length ? nodes : blocks.filter((block) => block.title)).slice(0, 6)
  if (!steps.length) {
    return `**${title}** has no process steps yet, so the AS-IS walk cannot name a binding constraint.`
  }
  const walk = steps.map((block, index) => `${index + 1}. ${block.title || block.subtitle || block.type}`)
  const constraint =
    steps.find((block) => /review|risk|block|constraint|gap/i.test(`${block.title} ${block.body} ${block.value}`)) ||
    steps[steps.length - 1]
  return [`AS-IS on **${title}**:`, '', ...walk, '', `Binding constraint: **${constraint.title || constraint.type}**.`].join('\n')
}

function localPricingReply(title, blocks) {
  const rows = blocks.filter((block) => {
    const blob = `${block.title} ${block.value} ${block.body}`
    return /price|cost|cycle|score|margin|leak|%/i.test(blob) || (block.value && /\d/.test(String(block.value)))
  })
  if (!rows.length) {
    return `**${title}** does not show pricing, cost, or score figures. The pricing lens needs those numbers on the canvas.`
  }
  const lines = rows.slice(0, 6).map((block) => {
    const figure = block.value || String(block.body || '').slice(0, 120)
    return `- **${block.title || block.type}:** ${figure || 'no figure stored'}`
  })
  return [`Pricing lens on **${title}**, using only figures on this canvas:`, '', ...lines].join('\n')
}

function htmlHeading(body) {
  const match = String(body).match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)
  if (!match) return 'Generated page'
  const text = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return text.slice(0, 80) || 'Generated page'
}

function runnablePieces(message) {
  const text = String(message || '').trim()
  if (!text) return []
  const fenced = parseArtifacts(text).filter((item) =>
    ['html', 'svg', 'code', 'python', 'php', 'java', 'table'].includes(item.kind),
  )
  if (fenced.length) {
    return fenced.map((item) => (item.kind === 'html' ? { ...item, title: htmlHeading(item.body) } : item))
  }
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^\s*</.test(line))
  if (start >= 0) {
    const slice = lines.slice(start).join('\n').trim()
    if (/<\/[a-z0-9]+>/i.test(slice) && /<(h\d|p|div|button|section|article|html|svg|table|ul|ol|span)\b/i.test(slice)) {
      return [{ kind: 'html', title: htmlHeading(slice), body: slice }]
    }
  }
  if (/(document\.|console\.|getElementById|querySelector|innerHTML)/.test(text) && /(const |let |var |function |=>)/.test(text)) {
    return [{ kind: 'code', title: 'Runnable script', body: text }]
  }
  return []
}

function fenceFor(item) {
  const lang = item.kind === 'code' ? 'javascript' : item.kind === 'table' ? 'csv' : item.kind
  return `\`\`\`${lang}\n${item.body}\n\`\`\``
}

function runnableReply(message) {
  const pieces = runnablePieces(message)
  if (!pieces.length) return ''
  const hasHtml = pieces.some((item) => item.kind === 'html')
  const hasProgram = pieces.some((item) => item.kind === 'python' || item.kind === 'php' || item.kind === 'java')
  const hasTable = pieces.some((item) => item.kind === 'table')
  const note = hasHtml
    ? 'The HTML page is open in **Artifacts**. The heading, text, and button render there. Click the button and its label changes. **Save to canvas** pins the same page on the board.'
    : hasProgram
      ? 'Enter the values on the card and press Run. The result appears there. **Save to canvas** pins the same program on the board.'
      : hasTable
        ? 'The table is open in **Artifacts**. **Save to canvas** pins the same grid on the board.'
        : 'The script is running in **Artifacts**. The result and console.log show on that card. **Save to canvas** pins it on the board.'
  return [note, '', ...pieces.map(fenceFor)].join('\n')
}

function agentVoice(agent) {
  if (!agent || agent.slug === 'general') return ''
  return `**${agent.name}.** ${agent.role || ''}`.trim()
}

function localAgentReply(agent, { title, blocks, report, canvasRead }) {
  if (!agent || agent.slug === 'general') return ''
  const voice = agentVoice(agent)
  if (agent.slug === 'executive-analyst') return [voice, '', report].join('\n')
  if (agent.slug === 'finance-analyst') return [voice, '', localPricingReply(title, blocks)].join('\n')
  if (agent.slug === 'business-analyst') return [voice, '', localAsIsReply(title, blocks)].join('\n')
  if (agent.slug === 'project-manager') return [voice, '', localRiskReply(title, blocks)].join('\n')
  const instruction = String(agent.instruction || agent.role || '').trim()
  return [voice, '', instruction, '', canvasRead].filter(Boolean).join('\n')
}

function csvCell(value) {
  const text = String(value ?? '').replace(/\s+/g, ' ').replace(/`/g, "'").trim()
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function localTableReply(title, blocks) {
  const rows = (Array.isArray(blocks) ? blocks : []).filter((block) => block.title || block.value || block.body).slice(0, 8)
  const lines = ['Title,Value,Note']
  for (const block of rows) {
    lines.push(
      [
        csvCell(block.title || block.type || ''),
        csvCell(block.value || ''),
        csvCell(String(block.body || block.subtitle || '').slice(0, 80)),
      ].join(','),
    )
  }
  if (lines.length === 1) lines.push([csvCell(title), '', 'No structured rows on this canvas'].join(','))
  return [`Table from **${title}**. Save it to the canvas to keep the grid on the board.`, '', '```csv', ...lines, '```'].join('\n')
}

function localScriptReply(title, blocks) {
  const rows = (Array.isArray(blocks) ? blocks : [])
    .filter((block) => block.title)
    .slice(0, 5)
    .map((block) => [String(block.title).slice(0, 40), String(block.value || block.subtitle || '').slice(0, 40)])
  return [
    `JavaScript is running beside **${title}**. The sandbox can print, draw, or build a table.`,
    '',
    '```javascript',
    `const rows = ${JSON.stringify([['Title', 'Value'], ...rows])};`,
    'pbmp.table(rows);',
    "console.log('Canvas rows: ' + Math.max(rows.length - 1, 0));",
    '```',
  ].join('\n')
}

function localPythonReply(title) {
  const label = String(title || 'this canvas').replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return [
    `Python is running beside **${title}**. Printed lines show under the script.`,
    '',
    '```python',
    `print("Canvas: ${label}")`,
    'values = [1, 2, 3]',
    'print(sum(values))',
    '```',
  ].join('\n')
}

function localAssistantReply({ message, context, imageName, imageData }) {
  const supplied = runnableReply(message)
  if (supplied) return supplied
  const title = context.title || 'this canvas'
  const view = context.tab || context.viewKind || 'current view'
  const blocks = Array.isArray(context.blocks) ? context.blocks : []
  const nodes = blocks.filter((block) => block.type === 'map_node')
  const alerts = blocks.filter((block) => /alert|risk|inquiry/i.test(String(block.type || '')))
  const capabilities = blocks.filter((block) => block.type === 'capability')
  const measured = imageFacts(imageData, imageName)
  const imageLine = imageName
    ? `${measured || `I received the image **${imageName}**.`} ${
        aiConfig().configured
          ? 'The configured model also receives the image bytes.'
          : 'No model key is saved, so this reply uses those measured bytes plus the open canvas. Add the key in Admin → AI catalog to have a vision model describe the picture.'
      }`
    : ''

  const steps = nodes.length
    ? nodes.map((node) => node.subtitle || node.title)
    : ['Intake', 'Qualify', 'Decide', 'Deliver', 'Measure']
  const mermaid = ['flowchart LR', ...steps.map((step, index) => `  S${index}["${step}"]`)].join('\n')
  const links = steps.slice(1).map((_, index) => `  S${index} --> S${index + 1}`).join('\n')
  const diagram = `${imageLine}Here is a process view grounded in **${title}** (${view}).\n\n\`\`\`mermaid\n${mermaid}\n${links}\n\`\`\`\n\nUse **Save to canvas** in Artifacts to keep this diagram with the PBMP workspace.`

  const bullets = blocks
    .filter((block) => block.title || block.body)
    .slice(0, 8)
    .map((block) => `- **${block.title || block.type}:** ${String(block.body || block.value || block.subtitle || '').slice(0, 180)}`)
  const report = [
    `# Board summary — ${title}`,
    '',
    imageLine || `Prepared from the open **${view}** canvas.`,
    '',
    '## Situation',
    context.description || `The team is working ${title} in PBMP.`,
    '',
    '## Evidence from the canvas',
    bullets.join('\n') || '- No extra blocks were attached; the conversation remains tied to this workspace.',
    '',
    '## Recommended next step',
    'Review the findings on this canvas, then save this artifact into the Strategy Doc / current view so the team shares one source of truth.',
  ].join('\n')

  const chart = localChartReply({ title, view, blocks, imageLine, message, filters: context.filters })
  const agent = agentBySlug(context.agentSlug)
  const speak = (text) => {
    const voice = agentVoice(agent)
    return voice ? `${voice}\n\n${text}` : text
  }
  const intent = skillIntent(context, message)
  if (intent === 'risk') return speak([imageLine, localRiskReply(title, blocks)].filter(Boolean).join('\n\n'))
  if (intent === 'as-is') return speak([imageLine, localAsIsReply(title, blocks)].filter(Boolean).join('\n\n'))
  if (intent === 'pricing') return speak([imageLine, localPricingReply(title, blocks)].filter(Boolean).join('\n\n'))
  const parts = []
  if (intent === 'report' || wantsReport(message)) parts.push(report)
  if (intent === 'diagram' || wantsDiagram(message)) parts.push(diagram)
  if (intent === 'chart' || wantsChart(message)) parts.push(chart)
  const language = requestedLanguage(message)
  const operation = requestedOperation(message)
  const namedOperation = /square|squared|वर्ग|varg|divis|divide|divided|भाग|bhag|multipl|product|गुणा|guna|addit|\badd\b|\bsum\b|जोड़|jod|\bplus\b/i.test(message)
  const wantsGeneratedProgram = Boolean(language && (namedOperation || /\b(program|script)\b/i.test(message)))
  if (wantsTable(message)) parts.push(localTableReply(title, blocks))
  if (wantsScript(message) && language !== 'java') parts.push(localScriptReply(title, blocks))
  if (wantsGeneratedProgram) parts.push(localProgramReply(language, operation, mentionedNumbers(message)))
  else if (wantsPython(message)) parts.push(localPythonReply(title))
  if (parts.length) return speak(parts.filter(Boolean).join('\n\n---\n\n'))

  const seen = new Set()
  const highlights = [...alerts, ...capabilities, ...blocks]
    .filter((block) => {
      if (!(block.title || block.body || block.value)) return false
      const key = `${block.title}|${block.value}|${block.body}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 5)
    .map((block) => `- ${block.title || block.type}: ${String(block.body || block.value || block.subtitle || '').slice(0, 160)}`)

  const canvasRead = [
    imageLine,
    `Looking at **${title}** · ${view}.`,
    '',
    highlights.length ? `What the open canvas already shows:\n${highlights.join('\n')}` : 'I have the workspace context and can draft a report, diagram, chart, or walk the current facts.',
    '',
    `You asked: “${message.slice(0, 280)}”`,
    '',
    'I can turn this into a board summary, a table, a Mermaid process map, an EChart, or a JavaScript or Python script that runs on the canvas — ask for any, then save the artifact back into PBMP.',
  ]
    .filter(Boolean)
    .join('\n')

  return localAgentReply(agent, { title, blocks, report, canvasRead }) || canvasRead
}

function writeEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

async function streamText(res, text) {
  const chunks = text.split(/(\s+)/).filter((part) => part !== '')
  for (const chunk of chunks) {
    writeEvent(res, { type: 'delta', text: chunk })
    await new Promise((resolve) => setTimeout(resolve, 8))
  }
}

function messageText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((part) => part?.text || '').join('')
  return ''
}

async function completeOpenAi({ messages, tools, signal, source = 'chat', model }) {
  const config = await liveChatConfig()
  const selected = chatModelName(config, model)
  const payload = { model: selected, messages }
  if (tools?.length) payload.tools = tools
  const response = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(120000),
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(detail.slice(0, 400) || `Model request failed (${response.status})`)
  }
  const json = await response.json()
  try {
    await recordUsage(pool, source, selected, json.usage)
  } catch (error) {
    console.error('OpenAI usage could not be recorded', error?.message || error)
  }
  const message = json.choices?.[0]?.message
  if (!message) throw new Error('Model returned no message')
  return message
}

function chatAbortSignal(signal, timeoutMs = 120000) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!signal) return timeout
  return AbortSignal.any([signal, timeout])
}

async function streamOpenAi({ messages, signal, model, timeoutMs = 120000 }) {
  const config = await liveChatConfig()
  const selected = chatModelName(config, model)
  const response = await fetch(`${config.base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: selected,
      stream: true,
      stream_options: { include_usage: true },
      messages,
    }),
    signal: chatAbortSignal(signal, timeoutMs),
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(detail || `Model request failed (${response.status})`)
  }
  return response.body
}

function buildModelMessages({ history, context, message, imageData, compact = false, thread = null }) {
  if (thread) {
    const prior = history
      .filter((item) => item.role === 'user' || item.role === 'assistant')
      .filter((item) => !String(item.text || '').startsWith('I could not reach the configured model'))
      .map((item) => ({ role: item.role, content: String(item.text || '') }))
    const userContent = imageData
      ? [
          { type: 'text', text: message },
          { type: 'image_url', image_url: { url: imageData } },
        ]
      : message
    return [{ role: 'system', content: chatGptThreadSystemPrompt(thread) }, ...prior, { role: 'user', content: userContent }]
  }
  if (compact) {
    const facts = summarizeContext(context).slice(0, 900)
    const system = [
      'You are the PBMP workbench assistant running on a local model.',
      'Answer in one short reply. Use a canvas fact only when it helps the question.',
      'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
      facts,
    ].join('\n')
    const prior = history
      .filter((item) => item.role === 'user' || item.role === 'assistant')
      .slice(-4)
      .map((item) => ({ role: item.role, content: String(item.text || '').slice(0, 400) }))
    return [{ role: 'system', content: system }, ...prior, { role: 'user', content: message }]
  }
  const system = [
    'You are the PBMP workbench assistant. You sit beside the user\'s current canvas.',
    (() => {
      const agent = agentBySlug(context.agentSlug)
      return `You are acting as ${agent.name}. ${agent.instruction || agent.role}`
    })(),
    'Ground every answer in the provided canvas context. Do not invent clients or KPIs that are not in context.',
    'When asked for a report, reply in Markdown with headings.',
    'When asked for a process map, flowchart or architecture diagram, include a mermaid fenced block.',
    'When asked for a chart, EChart, bar, pie, line, radar, funnel, gauge, scatter or heatmap, include a ```echarts fenced block (one Apache ECharts option as JSON only — no comments, no functions).',
    'When asked for a panel, dashboard of charts, or multiple chart types together, include one ```echarts-panel fenced block: { "panel": true, "title": "...", "charts": [ { "type": "bar", "title": "Bar", "option": { ... } }, ... ] }. The workbench renders those types in one panel. Use numbers from the canvas facts after any active page filters.',
    'When asked for a table or CSV, include one ```csv fenced block with a header row. The workbench renders it as a table artifact.',
    'When asked to run JavaScript or draw on the canvas, include one ```javascript fenced block. It runs in a sandbox. Use pbmp.table(rows), pbmp.text(value), pbmp.html(html), or pbmp.canvas(width, height). console.log is shown under the result.',
    'When asked to create or run a program in Python, PHP, or Java, include one fenced block in that language. If it needs values from the user, do not hardcode them. Start the block with a comment exactly like `# pbmp-inputs: First number | Second number` (use `// pbmp-inputs:` in PHP and Java). Read one stdin line per input, in that order, and print only the result. A square needs one number. Addition, multiplication, and division need two. For division by zero, print "Cannot divide by zero". For Java, use a public class named Main. The workbench shows those input boxes on the card and runs the program after Run is pressed. Do not describe the result as if you already ran it.',
    'Keep everyday answers concise unless the user asks for a full write-up.',
    'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
    skillLine(context),
    '',
    summarizeContext(context),
  ].filter(Boolean).join('\n')

  const prior = history
    .filter((item) => item.role === 'user' || item.role === 'assistant')
    .slice(-16)
    .map((item) => ({ role: item.role, content: item.text }))

  const userContent = imageData
    ? [
        { type: 'text', text: message },
        { type: 'image_url', image_url: { url: imageData } },
      ]
    : message

  return [{ role: 'system', content: system }, ...prior, { role: 'user', content: userContent }]
}

async function readOpenAiStream(body, onDelta) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  let usage = null
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const frames = buffer.split('\n')
    buffer = frames.pop() || ''
    for (const frame of frames) {
      const line = frame.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const json = JSON.parse(data)
        if (json.usage) usage = json.usage
        const piece = json.choices?.[0]?.delta?.content || ''
        if (piece) {
          full += piece
          onDelta(piece)
        }
      } catch {
        // ignore keep-alives
      }
    }
  }
  return { text: full, usage }
}

export { parseArtifacts }

export function registerAiRoutes(app) {
  app.post('/api/ai/run', async (req, res) => {
    try {
      const result = await runProgram(req.body?.language, req.body?.source, req.body?.stdin)
      res.json(result)
    } catch (error) {
      res.status(400).json({ error: error.message || 'The program could not run' })
    }
  })

  app.post('/api/ai/tts', async (req, res) => {
    const config = mediaConfig()
    if (!config.configured) {
      return res.status(400).json({ error: 'Cloud TTS needs AI_API_KEY.' })
    }
    const text = String(req.body?.text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#*_`>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000)
    if (!text) return res.status(400).json({ error: 'text is required' })
    const allowed = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']
    const voice = allowed.includes(String(req.body?.voice || '')) ? String(req.body.voice) : 'alloy'
    const speed = Math.min(4, Math.max(0.25, Number(req.body?.speed) || 1))
    try {
      const response = await fetch(`${config.base}/audio/speech`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: envFirst('AI_TTS_MODEL') || 'tts-1',
          voice,
          input: text,
          speed,
        }),
      })
      if (!response.ok) {
        const detail = await response.text()
        return res.status(502).json({ error: detail.slice(0, 400) || 'Cloud TTS failed' })
      }
      const buf = Buffer.from(await response.arrayBuffer())
      res.setHeader('Content-Type', response.headers.get('content-type') || 'audio/mpeg')
      res.send(buf)
    } catch (err) {
      res.status(502).json({ error: err.message || 'Cloud TTS failed' })
    }
  })

  app.get('/api/ai/status', async (_req, res) => {
    const config = aiConfig()
    const agent = await inspectAgent()
    const researcher = await inspectResearcher()
    const browser = await inspectBrowser()
    const openhands = await inspectOpenHands()
    const litellm = await inspectLiteLLM()
    const router = inspectRouter(process.env, config.gateway)
    res.json({
      configured: config.configured,
      model: config.model,
      provider: config.configured ? config.base : 'local-canvas',
      gateway: config.gateway,
      litellm,
      agent,
      researcher,
      browser,
      openhands,
      localModel: await inspectLocalModel(),
      router,
      stack: inspectAgentStack({ researcher, browser, openhands, router, agent }),
    })
  })

  app.get('/api/ai/usage', async (_req, res) => {
    try {
      res.json(await buildUsageSnapshot(pool, process.env, mediaConfig().key))
    } catch (error) {
      res.status(500).json({ error: error.message || 'Usage could not be read' })
    }
  })

  app.get('/api/ai/workspace', async (req, res) => {
    const canvasSlug = String(req.query.canvasSlug || '')
    const tabSlug = String(req.query.tabSlug || '')
    const subtabSlug = String(req.query.subtabSlug || '')
    const includeArchived = req.query.archived === '1'
    const resolved = await resolveProject(canvasSlug)
    const conversations = resolved.project
      ? await listConversations(resolved.project.id, includeArchived)
      : []
    const bound = conversations.find(
      (item) => item.canvasSlug === canvasSlug && item.tabSlug === tabSlug && item.subtabSlug === subtabSlug,
    )
    res.json({
      status: {
        configured: aiConfig().configured,
        model: aiConfig().model,
        provider: aiConfig().configured ? aiConfig().base : 'local-canvas',
      },
      project: resolved.project,
      projects: resolved.projects,
      trail: resolved.trail,
      conversations: await attachChatGptLinks(conversations),
      boundConversationId: bound?.id || null,
      ...publicCatalog(),
    })
  })

  app.get('/api/ai/agents', (_req, res) => {
    res.json(publicCatalog().agents)
  })

  app.get('/api/ai/team', (_req, res) => {
    res.json(publicCatalog().team)
  })

  app.get('/api/ai/catalog', (req, res) => {
    if (req.query.all === '1') return res.json(catalogSnapshot())
    res.json(publicCatalog())
  })

  app.post('/api/ai/agents', async (req, res) => {
    try {
      await saveAgent(req.body || {})
      res.status(201).json(catalogSnapshot().agents)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.put('/api/ai/agents/:id', async (req, res) => {
    try {
      await saveAgent(req.body || {}, Number(req.params.id))
      res.json(catalogSnapshot().agents)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.delete('/api/ai/agents/:id', async (req, res) => {
    await deleteAgent(Number(req.params.id))
    res.json(catalogSnapshot().agents)
  })

  app.post('/api/ai/skills', async (req, res) => {
    try {
      await saveSkill(req.body || {})
      res.status(201).json(catalogSnapshot().skills)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.put('/api/ai/skills/:id', async (req, res) => {
    try {
      await saveSkill(req.body || {}, Number(req.params.id))
      res.json(catalogSnapshot().skills)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.delete('/api/ai/skills/:id', async (req, res) => {
    await deleteSkill(Number(req.params.id))
    res.json(catalogSnapshot().skills)
  })

  app.post('/api/ai/team', async (req, res) => {
    try {
      await saveTeammate(req.body || {})
      res.status(201).json(catalogSnapshot().team)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.put('/api/ai/team/:id', async (req, res) => {
    try {
      await saveTeammate(req.body || {}, Number(req.params.id))
      res.json(catalogSnapshot().team)
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  app.delete('/api/ai/team/:id', async (req, res) => {
    await deleteTeammate(Number(req.params.id))
    res.json(catalogSnapshot().team)
  })

  app.get('/api/ai/runtime', (_req, res) => {
    res.json(runtimePublic())
  })

  app.put('/api/ai/runtime', async (req, res) => {
    await saveRuntime(req.body || {})
    res.json(runtimePublic())
  })

  app.get('/api/ai/projects', async (_req, res) => {
    res.json(await listProjects())
  })

  app.post('/api/ai/projects', async (req, res) => {
    const { name, kind = 'programme', description = '', menuItemId = null } = req.body || {}
    if (!name) return res.status(400).json({ error: 'name is required' })
    const slug = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `project-${Date.now()}`
    const [result] = await pool.query(
      'INSERT INTO ai_projects (slug, name, kind, menu_item_id, description) VALUES (?,?,?,?,?)',
      [slug, name, kind, menuItemId, description],
    )
    const [rows] = await pool.query('SELECT * FROM ai_projects WHERE id = ?', [result.insertId])
    res.status(201).json(mapProject(rows[0]))
  })

  function readRequestBuffer(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []
      let size = 0
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > limit) {
          reject(new Error('ChatGPT zip chunk is too large.'))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => resolve(Buffer.concat(chunks)))
      req.on('error', reject)
    })
  }

  app.get('/api/chatgpt/threads', async (req, res) => {
    const query = String(req.query.q || '').trim()
    const threads = query
      ? await searchChatGptThreads(pool, query, 200)
      : await searchChatGptThreads(pool, '', 200)
    res.json({
      ok: true,
      threads,
    })
  })

  app.get('/api/chatgpt/threads/:id', async (req, res) => {
    try {
      const thread = await getChatGptThread(pool, req.params.id)
      if (!thread) return res.status(404).json({ ok: false, error: 'ChatGPT thread was not found' })
      if (thread.ambiguous) {
        return res.status(409).json({ ok: false, error: 'Several ChatGPT threads match', titles: thread.ambiguous })
      }
      res.json({ ok: true, thread })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT thread could not be read' })
    }
  })

  app.get('/api/chatgpt/assets/:assetId', async (req, res) => {
    try {
      const asset = await getChatGptThreadAsset(pool, req.params.assetId)
      if (!asset) return res.status(404).json({ error: 'ChatGPT image was not found' })
      res.setHeader('Content-Type', asset.mime || 'application/octet-stream')
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.send(asset.bytes)
    } catch (error) {
      res.status(400).json({ error: error?.message || 'ChatGPT image could not be read' })
    }
  })

  app.post('/api/chatgpt/threads/:id/open', async (req, res) => {
    try {
      const opened = await openChatGptThread(pool, {
        threadId: req.params.id,
        projectId: Number(req.body?.projectId),
        canvasSlug: req.body?.canvasSlug,
        tabSlug: req.body?.tabSlug,
        subtabSlug: req.body?.subtabSlug,
        agentSlug: req.body?.agentSlug,
      })
      const [rows] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [opened.conversationId])
      if (!rows[0]) return res.status(404).json({ ok: false, error: 'Opened ChatGPT chat was not found' })
      res.json({
        ok: true,
        created: opened.created,
        threadId: opened.threadId,
        conversation: await attachChatGptLinks(mapConversation(rows[0])),
        messages: await listMessages(opened.conversationId),
        artifacts: await listArtifacts(opened.conversationId),
      })
    } catch (error) {
      res.status(error?.status || 400).json({
        ok: false,
        error: error?.message || 'ChatGPT thread could not be opened',
        titles: error?.ambiguous || undefined,
      })
    }
  })

  app.post('/api/chatgpt/import', async (req, res) => {
    try {
      const result = await importChatGptConversations(pool, req.body)
      res.json({ ok: true, imported: result.imported, messages: result.messages, titles: result.titles.slice(0, 20) })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT export could not be imported' })
    }
  })

  app.post('/api/chatgpt/asset', async (req, res) => {
    try {
      const result = await importChatGptAsset(pool, req.body || {})
      res.json({ ok: true, assetId: result.assetId, mime: result.mime, bytes: result.bytes })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT image could not be imported' })
    }
  })

  app.get('/api/chatgpt/import-status', (_req, res) => {
    res.json({ ok: true, ...chatgptImportStatus() })
  })

  app.post('/api/chatgpt/zip/start', async (req, res) => {
    try {
      const started = await startChatGptZipUpload({
        name: req.body?.name,
        size: req.body?.size,
      })
      res.json({ ok: true, ...started })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT zip upload could not start' })
    }
  })

  app.put('/api/chatgpt/zip/:uploadId', async (req, res) => {
    try {
      const chunk = await readRequestBuffer(req, 9 * 1024 * 1024)
      const result = await appendChatGptZipChunk(
        req.params.uploadId,
        req.get('x-upload-offset') || req.query.offset,
        chunk,
      )
      res.json({ ok: true, ...result })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT zip chunk could not be stored' })
    }
  })

  app.post('/api/chatgpt/zip/:uploadId/finish', async (req, res) => {
    try {
      const started = await finishChatGptZipUpload(pool, req.params.uploadId)
      res.json({ ok: true, ...started })
    } catch (error) {
      res.status(400).json({ ok: false, error: error?.message || 'ChatGPT export zip could not be imported' })
    }
  })

  app.get('/api/ai/conversations', async (req, res) => {
    if (req.query.scope === 'all' || req.query.all === '1') {
      return res.json(await listAllConversations(req.query.archived === '1'))
    }
    const projectId = Number(req.query.projectId)
    if (!projectId) return res.status(400).json({ error: 'projectId is required' })
    res.json(await listConversations(projectId, req.query.archived === '1'))
  })

  app.post('/api/ai/conversations', async (req, res) => {
    const created = await createConversation(req.body || {})
    res.status(201).json(created)
  })

  app.get('/api/ai/conversations/:id', async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [req.params.id])
    if (!rows[0]) return res.status(404).json({ error: 'Conversation not found' })
    res.json({
      conversation: await attachChatGptLinks(mapConversation(rows[0])),
      messages: await listMessages(req.params.id),
      artifacts: await listArtifacts(req.params.id),
    })
  })

  app.patch('/api/ai/conversations/:id', async (req, res) => {
    const b = req.body || {}
    const [existing] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [req.params.id])
    if (!existing[0]) return res.status(404).json({ error: 'Conversation not found' })
    await pool.query(
      `UPDATE ai_conversations
       SET project_id=?, title=?, archived=?, pinned=?, temporary=?, canvas_slug=?, tab_slug=?, subtab_slug=?, agent_slug=?
       WHERE id=?`,
      [
        b.projectId ?? existing[0].project_id,
        b.title ?? existing[0].title,
        b.archived == null ? existing[0].archived : b.archived ? 1 : 0,
        b.pinned == null ? existing[0].pinned : b.pinned ? 1 : 0,
        b.temporary == null ? existing[0].temporary : b.temporary ? 1 : 0,
        b.canvasSlug ?? existing[0].canvas_slug,
        b.tabSlug ?? existing[0].tab_slug,
        b.subtabSlug ?? existing[0].subtab_slug,
        b.agentSlug ?? existing[0].agent_slug,
        req.params.id,
      ],
    )
    const [rows] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [req.params.id])
    res.json(await attachChatGptLinks(mapConversation(rows[0])))
  })

  app.delete('/api/ai/conversations/:id', async (req, res) => {
    await pool.query('DELETE FROM ai_conversations WHERE id = ?', [req.params.id])
    res.json({ ok: true })
  })

  app.post('/api/ai/conversations/:id/fork', async (req, res) => {
    const [existing] = await pool.query('SELECT * FROM ai_conversations WHERE id = ?', [req.params.id])
    if (!existing[0]) return res.status(404).json({ error: 'Conversation not found' })
    const upTo = req.body?.upToMessageId
    const messages = await listMessages(req.params.id)
    const cut = upTo ? messages.slice(0, messages.findIndex((item) => item.id === upTo) + 1) : messages
    const created = await createConversation({
      projectId: existing[0].project_id,
      canvasSlug: existing[0].canvas_slug,
      tabSlug: existing[0].tab_slug,
      subtabSlug: existing[0].subtab_slug,
      agentSlug: existing[0].agent_slug,
      title: `Branch · ${existing[0].title}`.slice(0, 120),
    })
    for (const message of cut) {
      await pool.query(
        `INSERT INTO ai_messages (id, conversation_id, role, text, image_name, image_data)
         VALUES (?,?,?,?,?,?)`,
        [randomUUID(), created.id, message.role, message.text, message.imageName, message.imageData],
      )
    }
    res.status(201).json(created)
  })

  app.get('/api/ai/search', async (req, res) => {
    const q = `%${String(req.query.q || '').trim()}%`
    if (q === '%%') return res.json([])
    const [rows] = await pool.query(
      `SELECT DISTINCT c.*
       FROM ai_conversations c
       LEFT JOIN ai_messages m ON m.conversation_id = c.id
       WHERE c.temporary = 0 AND (c.title LIKE ? OR m.text LIKE ?)
       ORDER BY c.updated_at DESC
       LIMIT 30`,
      [q, q],
    )
    res.json(await attachChatGptLinks(rows.map(mapConversation)))
  })

  async function askCommonChat(sender, imageData = '', latestQuestion = '') {
    const named = await activeWhatsAppNamedThread(pool, sender)
    const thread = named
      ? threadHistoryWindow(await listAllWhatsAppNamedThreadMessages(pool, sender, named.name_key))
      : await listWhatsAppThread(pool, sender, 16)
    const history = thread
      .filter((row) => row.text)
      .map((row) => ({
        role: named ? row.role : (row.direction === 'out' ? 'assistant' : 'user'),
        content: String(row.text).slice(0, 16000),
      }))
    const latest = String(latestQuestion || '').trim()
    const last = history[history.length - 1]
    if (latest && !(last?.role === 'user' && last.content === latest)) {
      history.push({ role: 'user', content: latest.slice(0, 16000) })
    }
    if (imageData) {
      const last = history[history.length - 1]
      const caption = last?.role === 'user' ? String(last.content || '') : ''
      const text = caption && caption !== 'image' ? caption : 'Look at this image and answer.'
      const visionTurn = {
        role: 'user',
        content: [
          { type: 'text', text },
          { type: 'image_url', image_url: { url: imageData } },
        ],
      }
      if (last?.role === 'user') history[history.length - 1] = visionTurn
      else history.push(visionTurn)
    }
    const message = await completeOpenAi({
      source: 'whatsapp-pipe',
      messages: [
        {
          role: 'system',
          content: named
            ? loadedThreadSystemPrompt(named)
            : [
              'You are ChatGPT on the common OpenAI account, reached through a PBMP WhatsApp pipe.',
              'Answer the latest user message. Keep the reply suitable for WhatsApp.',
              'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
              'Write the reply in the order it should be sent.',
              'When an image belongs in the reply, put that image on its own line as GENERATE_IMAGE: followed by a detailed image prompt.',
              'You may write text before, between, and after those image lines, and you may include more than one image line.',
              'Do not invent stored PBMP business figures.',
            ].join(' '),
        },
        ...history,
      ],
    })
    const parts = readChatGptContent(message.content)
    return {
      text: chatGptPacketText(parts).slice(0, 12000),
      parts,
    }
  }

  async function downloadChatGptImage(url) {
    const href = String(url || '').trim()
    if (!/^https?:\/\//i.test(href)) return { ok: false, bytes: null, mime: '', error: 'image_url_missing' }
    const upstream = await fetch(href, { signal: AbortSignal.timeout(30000) })
    if (!upstream.ok) return { ok: false, bytes: null, mime: '', error: `image_download_failed_${upstream.status}` }
    const bytes = Buffer.from(await upstream.arrayBuffer())
    const mime = sniffImageMime(bytes) || String(upstream.headers.get('content-type') || '').split(';')[0].trim()
    if (!bytes.length || !mime.startsWith('image/')) return { ok: false, bytes: null, mime: '', error: 'image_download_invalid' }
    return { ok: true, bytes, mime, error: null }
  }

  async function sendChatGptPacket(to, parts) {
    const list = Array.isArray(parts) ? parts : []
    if (!list.length) return { ok: false, error: { code: null, type: 'delivery', message: 'empty_packet' } }
    for (const part of list) {
      if (part?.type === 'image') {
        let image = part.bytes?.length
          ? { ok: true, bytes: part.bytes, mime: part.mime || 'image/png' }
          : part.url
            ? await downloadChatGptImage(part.url)
            : await generateCommonChatImage(part.prompt)
        if (!image.ok) {
          const failSend = await sendWhatsAppText(to, 'ChatGPT could not generate that image just now.')
          if (!failSend.ok) return failSend
          continue
        }
        const uploaded = await uploadWhatsAppImage(image.bytes, image.mime || 'image/png', 'chatgpt.png')
        const imageResult = uploaded.ok
          ? await sendWhatsAppPayload(to, {
            type: 'image',
            image: { id: uploaded.id },
          })
          : uploaded
        if (!imageResult.ok) {
          const failSend = await sendWhatsAppText(to, 'ChatGPT generated an image, but PBMP could not send it on WhatsApp just now.')
          return failSend.ok ? imageResult : failSend
        }
        continue
      }
      for (const chunk of splitChatGptText(part?.text || '')) {
        const textResult = await sendWhatsAppText(to, chunk)
        if (!textResult.ok) return textResult
      }
    }
    return { ok: true, error: null }
  }

  async function generateCommonChatImage(prompt) {
    const config = mediaConfig()
    if (!config.configured || !prompt) return { ok: false, bytes: null, mime: '', error: 'image_not_configured' }
    const retired = new Set(['gpt-image-1', 'dall-e-2', 'dall-e-3'])
    const preferred = retired.has(config.imageModel) ? '' : config.imageModel
    const models = [preferred, 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']
      .filter((model, index, all) => model && all.indexOf(model) === index)
    let lastError = 'image_generation_failed'
    for (const model of models) {
      const response = await fetch(`${config.base}/images/generations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          prompt: String(prompt).slice(0, 1000),
          size: '1024x1024',
        }),
        signal: AbortSignal.timeout(120000),
      })
      const json = await response.json().catch(() => ({}))
      const item = json?.data?.[0] || {}
      const b64 = item.b64_json
      if (response.ok && b64) {
        const bytes = Buffer.from(b64, 'base64')
        if (bytes.length) return { ok: true, bytes, mime: 'image/png', error: null }
      }
      if (response.ok && item.url) {
        const downloaded = await downloadChatGptImage(item.url)
        if (downloaded.ok) return downloaded
      }
      lastError = String(json?.error?.message || `image_generation_failed_${response.status}`).slice(0, 300)
      console.error('WhatsApp ChatGPT image generation failed', { model, error: lastError })
    }
    return { ok: false, bytes: null, mime: '', error: lastError }
  }

  app.post('/api/ai/intentions', async (req, res) => {
    const message = String(req.body?.message || '').trim()
    if (!message) return res.status(400).json({ error: 'Message is required' })
    if (req.body?.conversationId && await findChatGptLinkByWorkbench(pool, req.body.conversationId)) {
      return res.json({ handled: false })
    }
    const asked = wantsHarness(message)
      ? await askHarness(message, req.body?.conversationId)
      : await askAgent(message, req.body?.conversationId)
    if (asked.status !== 200) {
      if (wantsHarness(message)) {
        return res.json({ handled: true, response: asked.body?.error || 'PBMP main agent is not available' })
      }
      return res.json({ handled: false, error: asked.body?.error || 'PBMP agent service is not available' })
    }
    const body = asked.body
    const handled = wantsHarness(message) || body.intention === 'list_projects' || body.intention === 'get_project' || Boolean(body.tool)
    if (!handled) return res.json({ handled: false })

    let convoId = req.body?.conversationId || null
    if (!convoId && req.body?.projectId) {
      const created = await createConversation({
        projectId: req.body.projectId,
        canvasSlug: req.body.canvasSlug,
        tabSlug: req.body.tabSlug,
        subtabSlug: req.body.subtabSlug,
        agentSlug: req.body.agentSlug,
        title: message.slice(0, 80),
        temporary: Boolean(req.body.temporary),
      })
      convoId = created.id
    }
    const messageId = randomUUID()
    if (convoId) {
      await pool.query(
        `INSERT INTO ai_messages (id, conversation_id, role, text) VALUES (?,?,?,?)`,
        [randomUUID(), convoId, 'user', message],
      )
      await pool.query(
        `INSERT INTO ai_messages (id, conversation_id, role, text) VALUES (?,?,?,?)`,
        [messageId, convoId, 'assistant', String(body.response || '')],
      )
    }
    res.json({
      handled: true,
      conversationId: convoId,
      messageId,
      agentId: body.agent_id || null,
      intention: body.intention || null,
      authorized: Boolean(body.authorized),
      tool: body.tool || null,
      response: body.response || '',
    })
  })

  function requireInboxKey(req, res) {
    if (!inboxKeyConfigured()) {
      res.status(503).json({ error: 'WhatsApp inbox key is not set' })
      return false
    }
    if (!inboxKeyMatches(req.get('x-whatsapp-inbox-key'))) {
      res.status(401).json({ error: 'WhatsApp inbox key did not match' })
      return false
    }
    return true
  }

  app.get('/api/channels/whatsapp/inbox', async (req, res) => {
    if (!requireInboxKey(req, res)) return
    try {
      res.json({ threads: await listWhatsAppThreads(pool) })
    } catch {
      res.status(500).json({ error: 'WhatsApp inbox could not be read' })
    }
  })

  app.get('/api/channels/whatsapp/inbox/:sender', async (req, res) => {
    if (!requireInboxKey(req, res)) return
    try {
      res.json({ messages: await listWhatsAppThread(pool, req.params.sender) })
    } catch {
      res.status(500).json({ error: 'WhatsApp thread could not be read' })
    }
  })

  app.get('/api/channels/whatsapp/charts/:id', (req, res) => {
    const png = readChart(req.params.id)
    if (!png) return res.status(404).json({ error: 'Chart is not available' })
    res.set('Content-Type', 'image/png')
    res.set('Cache-Control', 'public, max-age=60')
    res.send(png)
  })

  app.get('/api/channels/whatsapp/samples/:kind', (req, res) => {
    const kind = String(req.params.kind || '').replace(/\.(png|jpe?g)$/i, '')
    const sample = sampleImageAsset(kind)
    if (!sample) return res.status(404).json({ error: 'Sample image is not available' })
    res.set('Content-Type', sample.mime)
    res.set('Cache-Control', 'public, max-age=300')
    res.send(sample.bytes)
  })

  app.get('/api/channels/whatsapp/status', async (_req, res) => {
    const ready = whatsAppReady()
    const graph = await checkWhatsAppGraph()
    res.json({
      ...ready,
      sendReady: Boolean(ready.ready && graph.ok),
      graph,
      wacrmForward: {
        configured: shouldForwardWhatsAppWebhook(),
      },
      zohoDealAnalyzer: {
        ...zohoZiaReady(),
        allowlist: Boolean(String(process.env.WHATSAPP_DEAL_ANALYZER_SENDERS || '').trim()),
      },
      salesforceSalesCoach: {
        ...salesforceAgentReady(),
        allowlist: Boolean(String(process.env.WHATSAPP_SALESFORCE_COACH_SENDERS || '').trim()),
      },
      lastInbound: lastWhatsAppInbound,
      lastDelivery: lastWhatsAppDelivery,
      lastVoice: lastWhatsAppVoice,
      lastTranscriptVoice,
    })
  })

  app.get('/api/zoho/deal-analyzer', async (_req, res) => {
    res.json(zohoZiaReady())
  })

  app.post('/api/agent/harness', async (req, res) => {
    const message = String(req.body?.message || '').trim()
    if (!message) return res.status(400).json({ ok: false, error: 'Message is required' })
    const asked = await askHarness(message, String(req.body?.threadId || 'workbench:harness'), 'desktop')
    if (asked.status !== 200) {
      return res.status(asked.status).json({ ok: false, error: asked.body?.error || 'The main agent could not run' })
    }
    res.json({
      ok: true,
      needs_approval: Boolean(asked.body?.needs_approval),
      response: asked.body?.response || '',
      agent_id: asked.body?.agent_id || 'AGT.MAIN',
    })
  })

  app.post('/api/zoho/deal-analyzer', async (req, res) => {
    const subject = String(req.body?.subject || req.body?.deal || '').trim()
    if (!subject) {
      return res.status(400).json({ ok: false, error: 'Send a deal name or Deal ID.' })
    }
    try {
      await loadDealDirectory(pool)
      const result = await analyzeZohoDealSubject(subject, process.env, fetch, pool)
      res.json({
        ok: Boolean(result?.ok),
        response: result?.response || 'Zoho Deal Analyzer could not run this request just now.',
        recordId: result?.recordId || '',
        dealName: result?.dealName || '',
      })
    } catch (error) {
      res.status(500).json({ ok: false, error: error?.message || 'Zoho Deal Analyzer could not run.' })
    }
  })

  app.get('/api/salesforce/sales-coach', async (_req, res) => {
    res.json(salesforceAgentReady())
  })

  app.post('/api/salesforce/sales-coach', async (req, res) => {
    const subject = String(req.body?.subject || req.body?.opportunity || '').trim()
    if (!subject) {
      return res.status(400).json({ ok: false, error: 'Send an opportunity name or Opportunity ID.' })
    }
    try {
      const result = await analyzeSalesforceOpportunitySubject(subject, process.env, fetch)
      res.json({
        ok: Boolean(result?.ok),
        response: result?.response || 'Salesforce Opportunity Analyzer could not run this request just now.',
        recordId: result?.recordId || '',
        opportunityName: result?.opportunityName || '',
      })
    } catch (error) {
      res.status(500).json({ ok: false, error: error?.message || 'Salesforce Opportunity Analyzer could not run.' })
    }
  })

  app.get('/api/channels/whatsapp', (req, res) => {
    const check = verifyWhatsAppChallenge(req.query)
    if (check.ok) return res.status(200).send(check.challenge)
    return res.status(403).json({ error: 'WhatsApp verify token did not match' })
  })

  async function sendWhatsAppPayload(to, payload) {
    const token = whatsAppAccessToken()
    const phoneId = whatsAppPhoneNumberId()
    const rawTo = String(to || '').trim()
    const toDigits = rawTo.replace(/[^\d]/g, '')
    const toPhone = toDigits.length >= 8 && toDigits.length <= 15 && !/[A-Za-z]/.test(rawTo) ? toDigits : ''
    const toScoped = !toPhone && rawTo && rawTo !== 'whatsapp' ? rawTo.slice(0, 80) : ''
    if (!token || !phoneId || (!toPhone && !toScoped)) {
      return { ok: false, error: { code: null, type: 'config', message: 'missing_token_phone_or_recipient' } }
    }
    let upstream
    try {
      upstream = await fetch(whatsAppGraphUrl(`${phoneId}/messages`), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          ...(toPhone ? { to: toPhone } : { recipient: toScoped }),
          ...payload,
        }),
        signal: AbortSignal.timeout(20000),
      })
    } catch (error) {
      const failed = {
        code: null,
        type: 'network',
        message: String(error?.message || 'Graph send failed').slice(0, 300),
      }
      console.error('WhatsApp Graph send failed', {
        status: 0,
        phoneNumberId: phoneId,
        toSuffix: (toPhone || toScoped).slice(-4),
        error: failed,
      })
      return { ok: false, error: failed }
    }
    const body = await upstream.json().catch(() => ({}))
    const messageId = String(body?.messages?.[0]?.id || '').trim()
    if (upstream.ok && messageId) {
      const replyText = payload?.type === 'text' ? String(payload?.text?.body || '') : ''
      if (replyText) {
        try {
          await saveOutboundReceipt(pool, { id: messageId, recipient: toPhone || toScoped, text: replyText })
        } catch (error) {
          console.error('WhatsApp outbound receipt could not be stored', error?.message || error)
        }
      }
      return { ok: true, id: messageId, error: null }
    }
    if (upstream.ok) {
      return { ok: false, error: { code: null, type: 'delivery', message: 'missing_message_id' } }
    }
    const err = body?.error || {}
    const error = {
      code: err.code || upstream.status,
      type: err.type || null,
      message: String(err.message || upstream.statusText || 'Graph send failed').slice(0, 300),
    }
    console.error('WhatsApp Graph send failed', {
      status: upstream.status,
      phoneNumberId: phoneId,
      toSuffix: (toPhone || toScoped).slice(-4),
      error,
    })
    return { ok: false, error }
  }

  function downloadItemMedia(item) {
    return downloadWhatsAppMedia(item?.media?.id, process.env, fetch, { url: item?.media?.url })
  }

  async function askWaitLlm(text, images, piped) {
    if (!aiConfig().configured) return { text: '', parts: [] }
    const pictures = Array.isArray(images) ? images.filter(Boolean).slice(0, 4) : []
    const body = String(text || '').trim() || 'Look at this material and answer.'
    const content = pictures.length
      ? [
        { type: 'text', text: body },
        ...pictures.map((url) => ({ type: 'image_url', image_url: { url } })),
      ]
      : body
    const message = await completeOpenAi({
      source: piped ? 'whatsapp-pipe' : 'whatsapp-wait',
      messages: [
        {
          role: 'system',
          content: piped
            ? [
              'You are ChatGPT on the common OpenAI account, reached through a PBMP WhatsApp pipe.',
              'Answer the collected material. Keep the reply suitable for WhatsApp.',
              'Always reply in English. If the user writes in Hindi or another language, still answer in English.',
              'Write the reply in the order it should be sent.',
              'When an image belongs in the reply, put that image on its own line as GENERATE_IMAGE: followed by a detailed image prompt.',
              'Do not invent stored PBMP business figures.',
            ].join(' ')
            : 'You are the LLM reached through PBMP WhatsApp. Answer the collected material. Keep the reply suitable for WhatsApp. Always reply in English. If the user writes in Hindi or another language, still answer in English.',
        },
        { role: 'user', content },
      ],
    })
    const parts = readChatGptContent(message.content)
    return {
      text: (chatGptPacketText(parts) || messageText(message.content) || '').slice(0, 12000),
      parts,
    }
  }

  async function collectWhatsAppWaitMaterial(sender, item, question) {
    const caption = String(question || item?.text || '').trim()
    if (isWhatsAppImageMedia(item) || item?.kind === 'image') {
      let imageData = ''
      let note = caption && caption !== 'image' ? caption : 'Image received.'
      try {
        const downloaded = await withTimeout(downloadItemMedia(item), 70000, 'image_download_timeout')
        const sniffed = downloaded.ok ? sniffImageMime(downloaded.bytes) : ''
        if (downloaded.ok && sniffed) imageData = imageDataUrl(downloaded.bytes, sniffed)
        else note = `${note} PBMP could not read the image bytes.`
      } catch {
        note = `${note} PBMP could not download the image.`
      }
      const count = await saveWhatsAppWaitMaterial(pool, sender, { kind: 'image', text: note, imageData })
      return whatsAppWaitSavedReply(count)
    }
    if (item?.kind === 'video') {
      const heard = caption ? `Video: ${caption}` : 'Video received.'
      const count = await saveWhatsAppWaitMaterial(pool, sender, { kind: 'video', text: heard })
      return whatsAppWaitSavedReply(count)
    }
    if (item?.kind === 'audio') {
      const heard = caption ? `Voice note: ${caption}` : 'Voice note received.'
      const count = await saveWhatsAppWaitMaterial(pool, sender, { kind: 'text', text: heard })
      return whatsAppWaitSavedReply(count)
    }
    const text = caption || (item?.kind && item.kind !== 'text' ? `${item.kind} received.` : '')
    if (!text) return 'PBMP is waiting. Send text, video, or images, then send Send.'
    const count = await saveWhatsAppWaitMaterial(pool, sender, { kind: 'text', text })
    return whatsAppWaitSavedReply(count)
  }

  async function answerWhatsAppWaitSend(sender) {
    const bundle = await loadWhatsAppWait(pool, sender)
    if (!bundle.active) return { response: whatsAppWaitNothingReply(), packet: null, clear: false }
    if (!bundle.materials.length && !bundle.apiText) {
      return { response: whatsAppWaitEmptyReply(), packet: null, clear: false }
    }
    if (bundle.apiText) {
      const parsed = readWhatsAppApiCall(bundle.apiText)
      if (!parsed) {
        return { response: 'The saved API call could not be read. Send the API line again, then send Send.', packet: null, clear: false }
      }
      const call = applyStoredApiConfig(
        mergeWaitMaterialIntoApiCall(parsed, bundle.materials, aiConfig().model),
        splitStoredApiConfig(await loadWhatsAppApiConfig(pool, sender, parsed?.providerId, parsed?.api)),
      )
      const result = await runWhatsAppApiCall(call, process.env, fetch)
      await clearWhatsAppWait(pool, sender)
      return { response: formatApiCallReply(call, result), packet: null, clear: true }
    }
    const text = materialText(bundle.materials)
    const images = materialImages(bundle.materials)
    const piped = await openAiPipeAccount(pool, sender)
    try {
      const answer = await withTimeout(askWaitLlm(text, images, Boolean(piped)), 90000, 'wait_llm_timeout')
      if (answer.text) {
        await clearWhatsAppWait(pool, sender)
        return {
          response: answer.text,
          packet: piped ? withRequestedImage(answer.parts || [], text) : null,
          clear: true,
        }
      }
    } catch (error) {
      console.error('WhatsApp wait send to the LLM failed', error?.message || error)
    }
    if (text) {
      const asked = wantsHarness(text)
        ? await askHarness(text, `whatsapp:${sender}`, sender)
        : await askAgent(text, `whatsapp:${sender}`, sender)
      if (asked.status === 200 && asked.body?.response) {
        await clearWhatsAppWait(pool, sender)
        return { response: String(asked.body.response), packet: null, clear: true }
      }
    }
    return { response: 'The LLM could not answer the waiting material just now. Send Send again.', packet: null, clear: false }
  }

  async function whatsAppWaitTurn(item, sender, question) {
    const keyword = readWhatsAppWaitKeyword(item?.text || question)
    if (keyword === 'wait') {
      await startWhatsAppWait(pool, sender)
      return { response: whatsAppWaitStartReply(), packet: null }
    }
    if (keyword === 'send') return answerWhatsAppWaitSend(sender)
    let active = false
    try {
      active = await whatsAppWaitActive(pool, sender)
    } catch (error) {
      console.error('WhatsApp wait state could not be read', error?.message || error)
      return null
    }
    if (!active) return null
    const spoken = String(item?.text || question || '').trim()
    if (readWhatsAppApiConfigCommand(spoken)) {
      const saved = await saveWhatsAppApiConfig(pool, sender, spoken)
      return { response: `${saved.response}\nPBMP is still waiting. Send Send when the material is ready.`, packet: null }
    }
    if (readWhatsAppApiCall(spoken)) {
      await saveWhatsAppWaitApi(pool, sender, spoken)
      return { response: whatsAppWaitApiReply(spoken), packet: null }
    }
    return { response: await collectWhatsAppWaitMaterial(sender, item, question), packet: null }
  }

  function withTimeout(promise, ms, message) {
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms)
    })
    return Promise.race([promise, timeout]).finally(() => {
      clearTimeout(timer)
      Promise.resolve(promise).catch(() => {})
    })
  }

  const lastWhatsAppInbound = {
    at: null,
    kind: null,
    stage: null,
    replied: false,
  }

  const lastWhatsAppDelivery = {
    at: null,
    status: null,
    errorCode: null,
  }

  const lastWhatsAppVoice = {
    at: null,
    ok: false,
    chars: 0,
    parts: 0,
    bytes: 0,
    error: null,
  }

  const lastTranscriptVoice = {
    at: null,
    ok: false,
    chars: 0,
    bytes: 0,
    error: null,
  }

  function noteWhatsAppVoice(ok, chars, parts, error = null, bytes = 0) {
    lastWhatsAppVoice.at = new Date().toISOString()
    lastWhatsAppVoice.ok = Boolean(ok)
    lastWhatsAppVoice.chars = Number(chars) || 0
    lastWhatsAppVoice.parts = Number(parts) || 0
    lastWhatsAppVoice.bytes = Number(bytes) || 0
    lastWhatsAppVoice.error = error ? String(error).slice(0, 180) : null
  }

  function noteWhatsAppInbound(kind, stage, replied = false) {
    lastWhatsAppInbound.at = new Date().toISOString()
    lastWhatsAppInbound.kind = String(kind || '').slice(0, 40) || null
    lastWhatsAppInbound.stage = String(stage || '').slice(0, 40) || null
    lastWhatsAppInbound.replied = Boolean(replied)
  }

  const whatsappInFlight = new Map()

  function markWhatsAppInFlight(id) {
    const key = String(id || '').trim()
    if (key) whatsappInFlight.set(key, Date.now())
  }

  function clearWhatsAppInFlight(id) {
    const key = String(id || '').trim()
    if (key) whatsappInFlight.delete(key)
  }

  function whatsappJobInFlight(id) {
    const key = String(id || '').trim()
    const started = whatsappInFlight.get(key)
    if (!started) return false
    if (Date.now() - started > 300000) {
      whatsappInFlight.delete(key)
      return false
    }
    return true
  }

  async function deliverWhatsAppHistoryBackup(to, sender, kind) {
    if (kind === 'auto-off') {
      await setWhatsAppAutoBackup(pool, sender, false)
      const response = 'Auto backup is off. Send backup when you want the WhatsApp history file on this phone.'
      const sendResult = await sendWhatsAppText(to, response)
      return { ok: Boolean(sendResult.ok), response, error: sendResult.error || null }
    }
    if (kind === 'auto-on') await setWhatsAppAutoBackup(pool, sender, true)
    const messages = await listWhatsAppHistory(pool, sender)
    if (!messages.length) {
      const response = 'No WhatsApp history is stored for this chat yet.'
      const sendResult = await sendWhatsAppText(to, response)
      return { ok: Boolean(sendResult.ok), response, error: sendResult.error || null }
    }
    const backup = buildWhatsAppHistoryBackup({ sender, messages })
    const caption = whatsAppBackupCaption(kind, backup.truncated)
    const uploaded = await uploadWhatsAppMedia(backup.bytes, backup.mime, backup.filename)
    const sendResult = uploaded.ok
      ? await sendWhatsAppPayload(to, {
        type: 'document',
        document: { id: uploaded.id, filename: backup.filename, caption },
      })
      : uploaded
    if (!sendResult.ok) {
      const response = 'PBMP could not send the WhatsApp history backup just now. Send backup again.'
      const failSend = await sendWhatsAppText(to, response)
      return {
        ok: false,
        response,
        error: sendResult.error || failSend.error || null,
      }
    }
    await markWhatsAppBackupSent(pool, sender)
    const transfer = whatsAppBackupTransferText(backup.filename)
    const transferSend = await sendWhatsAppText(to, transfer)
    const response = transferSend.ok ? `${caption}\n${transfer}` : caption
    return { ok: true, response, error: transferSend.ok ? null : transferSend.error || null }
  }

  async function deliverWhatsAppChatExport(to, sender, sourceText, sourceFile) {
    await ensureWhatsAppChatExportSchema(pool)
    const imported = await importWhatsAppBackupText(pool, {
      sourceFile,
      text: sourceText,
    })
    const response = whatsAppChatExportReply(imported)
    const sendResult = await sendWhatsAppText(to, response)
    return { ok: Boolean(sendResult.ok), response, error: sendResult.error || null }
  }

  async function storeWhatsAppHistoryOnServer(to, sender) {
    const messages = await listWhatsAppHistory(pool, sender)
    if (!messages.length) {
      const response = 'No WhatsApp history is stored for this chat yet. Send backup first.'
      const sendResult = await sendWhatsAppText(to, response)
      return { ok: Boolean(sendResult.ok), response, error: sendResult.error || null }
    }
    const backup = buildWhatsAppHistoryBackup({ sender, messages })
    return deliverWhatsAppChatExport(to, sender, backup.bytes.toString('utf8'), backup.filename)
  }

  function isWhatsAppHistoryBackupDocument(item) {
    return item?.kind === 'document' && isWhatsAppHistoryBackupName(item?.media?.filename)
  }

  async function sendDueWhatsAppBackups() {
    let senders = []
    try {
      senders = await listDueWhatsAppBackups(pool)
    } catch (error) {
      console.error('WhatsApp auto backup list could not be read', error?.message || error)
      return { sent: 0 }
    }
    let sent = 0
    for (const sender of senders) {
      try {
        const delivered = await deliverWhatsAppHistoryBackup(sender, sender, 'auto')
        if (!delivered.ok) continue
        sent += 1
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: delivered.response,
            sent: true,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the auto backup', error?.message || error)
        }
      } catch (error) {
        console.error('WhatsApp auto backup could not be sent', error?.message || error)
      }
    }
    return { sent }
  }

  async function sendWhatsAppText(to, text) {
    return sendWhatsAppPayload(to, {
      type: 'text',
      text: { body: String(text || '').slice(0, 4000) },
    })
  }

  function whatsAppThreadReplyChunks(text) {
    const chunks = splitChatGptText(text, 3900)
    if (chunks.length <= 1) return chunks
    return chunks.map((chunk, index) => `Part ${index + 1}/${chunks.length}\n${chunk}`)
  }

  function threadReplyText(response) {
    if (response && typeof response === 'object') return String(response.text || '')
    return String(response || '')
  }

  async function sendWhatsAppThreadReply(to, response) {
    const parts = Array.isArray(response?.parts) ? response.parts : null
    if (!parts) {
      const chunks = whatsAppThreadReplyChunks(threadReplyText(response))
      let sent = chunks.length > 0
      let sendError = null
      for (const [index, chunk] of chunks.entries()) {
        const result = await sendWhatsAppText(to, chunk)
        sent = sent && Boolean(result.ok)
        sendError = sendError || result.error || null
        if (!result.ok) break
        if (index < chunks.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250))
        }
      }
      return { ok: sent, error: sendError }
    }

    let sent = parts.length > 0
    let sendError = null
    let pending = []
    const pause = () => new Promise((resolve) => setTimeout(resolve, 250))
    const flushText = async () => {
      const text = pending.join('\n\n').trim()
      pending = []
      if (!text) return true
      const chunks = whatsAppThreadReplyChunks(text)
      for (const [index, chunk] of chunks.entries()) {
        const result = await sendWhatsAppText(to, chunk)
        sent = sent && Boolean(result.ok)
        sendError = sendError || result.error || null
        if (!result.ok) return false
        if (index < chunks.length - 1) await pause()
      }
      return true
    }

    for (const part of parts) {
      if (part?.type === 'image' && part.bytes?.length) {
        if (!await flushText()) break
        const mime = part.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png'
        const uploaded = await uploadWhatsAppImage(part.bytes, mime, mime === 'image/jpeg' ? 'chatgpt.jpg' : 'chatgpt.png')
        const imageResult = uploaded.ok
          ? await sendWhatsAppPayload(to, {
            type: 'image',
            image: { id: uploaded.id, ...(part.caption ? { caption: String(part.caption).slice(0, 1024) } : {}) },
          })
          : uploaded
        sent = sent && Boolean(imageResult.ok)
        sendError = sendError || imageResult.error || null
        if (!imageResult.ok) break
        await pause()
        continue
      }
      if (part?.text) pending.push(String(part.text))
    }
    if (sent) await flushText()
    return { ok: sent, error: sendError }
  }

  async function uploadWhatsAppMedia(bytes, mime = 'image/png', filename = 'chart.png') {
    const token = whatsAppAccessToken()
    const phoneId = whatsAppPhoneNumberId()
    if (!token || !phoneId || !bytes) {
      return { ok: false, id: null, error: { code: null, type: 'config', message: 'missing_token_phone_or_media' } }
    }
    const form = new FormData()
    form.set('messaging_product', 'whatsapp')
    form.set('type', mime)
    form.set('file', new Blob([bytes], { type: mime }), filename)
    const upstream = await fetch(whatsAppGraphUrl(`${phoneId}/media`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(120000),
    })
    const body = await upstream.json().catch(() => ({}))
    if (upstream.ok && body.id) return { ok: true, id: String(body.id), error: null }
    const err = body?.error || {}
    const error = {
      code: err.code || upstream.status,
      type: err.type || null,
      message: String(err.message || upstream.statusText || 'Graph media upload failed').slice(0, 300),
    }
    console.error('WhatsApp media upload failed', { status: upstream.status, phoneNumberId: phoneId, error })
    return { ok: false, id: null, error }
  }

  async function uploadWhatsAppImage(png, mime = 'image/png', filename = 'chart.png') {
    return uploadWhatsAppMedia(png, mime, filename)
  }

  async function sendWhatsAppVoice(to, bytes) {
    const prepared = await prepareWhatsAppVoice(bytes)
    const payload = prepared.ok && prepared.bytes?.length ? prepared.bytes : bytes
    const uploaded = await uploadWhatsAppMedia(payload, 'audio/ogg', 'reply.ogg')
    if (!uploaded.ok) return { ...uploaded, bytes: payload.length }
    const sent = await sendWhatsAppPayload(to, {
      type: 'audio',
      audio: { id: uploaded.id, voice: true },
    })
    return { ...sent, bytes: payload.length }
  }

  async function sendVoiceCopy(to, sender, text) {
    const chars = String(text || '').length
    try {
      const spoken = await synthesizeVoice(text, mediaConfig())
      const clips = spoken.ok ? [spoken.bytes] : (Array.isArray(spoken.clips) ? spoken.clips : [])
      if (!clips.length) {
        const error = { code: null, type: 'speech', message: spoken.error || 'tts_failed' }
        noteWhatsAppVoice(false, chars, 0, error.message)
        return { ok: false, error }
      }
      let sendResult = { ok: false, error: null }
      for (const bytes of clips) {
        sendResult = await sendWhatsAppVoice(to, bytes)
        if (!sendResult.ok) break
      }
      noteWhatsAppVoice(Boolean(sendResult.ok), chars, clips.length, sendResult.ok ? null : (sendResult.error?.message || 'voice_send_failed'), sendResult.bytes || 0)
      try {
        await saveWhatsAppMessage(pool, {
          sender,
          direction: 'out',
          text: `[voice] ${String(text || '').slice(0, 500)}`,
          sent: Boolean(sendResult.ok),
        })
      } catch (error) {
        console.error('WhatsApp inbox could not store the voice reply', error?.message || error)
      }
      return sendResult
    } catch (error) {
      console.error('WhatsApp voice reply failed', error?.message || error)
      noteWhatsAppVoice(false, chars, 0, error?.message || 'voice_failed')
      return { ok: false, error: { code: null, type: 'speech', message: error?.message || 'voice_failed' } }
    }
  }

  async function resolveMediaQuestion(item) {
    if (item.choice || !item.media || (item.kind !== 'audio' && item.kind !== 'video')) {
      return { question: item.text || '', note: '', voiceIn: false }
    }
    if (item.text && item.kind === 'video') {
      return { question: item.text, note: '', voiceIn: false }
    }
    if (!mediaConfig().configured) {
      return {
        question: '',
        note: item.kind === 'video'
          ? 'PBMP received the video, but speech is not configured on this server, and no caption was found.'
          : 'PBMP received the voice note, but speech is not configured on this server.',
        voiceIn: item.kind === 'audio',
      }
    }
    const downloaded = await downloadWhatsAppMedia(item.media.id)
    if (!downloaded.ok) {
      return {
        question: '',
        note: item.kind === 'video'
          ? 'PBMP could not download that video just now.'
          : 'PBMP could not download that voice note just now.',
        voiceIn: item.kind === 'audio',
      }
    }
    const heard = await transcribeAudio(downloaded.bytes, downloaded.mime || item.media.mime, mediaConfig())
    if (!heard.ok) {
      return {
        question: '',
        note: item.kind === 'video'
          ? 'PBMP downloaded the video but found no speech to turn into a question. Add a caption, or send a voice note.'
          : 'PBMP downloaded the voice note but could not read the speech just now.',
        voiceIn: item.kind === 'audio',
      }
    }
    return {
      question: heard.text,
      note: item.kind === 'video' ? `Heard from video: ${heard.text}` : `Heard from voice note: ${heard.text}`,
      voiceIn: true,
    }
  }

  async function sendWhatsAppFollowUps(to, sender, body, question) {
    const items = followUpMessages(body.intention, body.result, question)
    let sent = true
    let error = null
    for (const item of items) {
      let result = { ok: true, error: null }
      if (item.image) {
        const uploaded = await uploadWhatsAppImage(
          Array.isArray(item.image.bars) ? figureChartPng(item.image) : projectChartPng(item.image),
        )
        result = uploaded.ok
          ? await sendWhatsAppPayload(to, {
            type: 'image',
            image: { id: uploaded.id, caption: item.image.caption },
          })
          : uploaded
      } else if (item.carousel) {
        const cards = (item.carousel.cards || []).slice(0, 10)
        if (cards.length < 2) continue
        const built = cards.map((card, index) => {
          const png = cardChartPng(card.title, String(card.body || '').replace(/\n/g, ' '))
          const payload = {
            card_index: index,
            type: 'cta_url',
            header: { type: 'image', image: { link: chartUrl(rememberChart(png)) } },
            body: { text: String(card.body || card.title || 'Stored record').slice(0, 160) },
          }
          if (card.url) {
            payload.action = {
              name: 'cta_url',
              parameters: {
                display_text: String(card.buttonTitle || 'Open PBMP').slice(0, 20),
                url: card.url,
              },
            }
          } else {
            payload.action = {
              buttons: [{
                type: 'quick_reply',
                quick_reply: {
                  id: card.buttonId,
                  title: String(card.buttonTitle || 'Open').slice(0, 20),
                },
              }],
            }
          }
          return payload
        })
        result = await sendWhatsAppPayload(to, {
          type: 'interactive',
          interactive: {
            type: 'carousel',
            body: { text: String(item.carousel.body || 'Stored records.').slice(0, 1024) },
            action: { cards: built },
          },
        })
      } else if (item.interactive) {
        result = await sendWhatsAppPayload(to, {
          type: 'interactive',
          interactive: item.interactive,
        })
      }
      if (!result.ok) {
        sent = false
        error = result.error
      }
      try {
        await saveWhatsAppMessage(pool, {
          sender,
          direction: 'out',
          text: item.label,
          sent: result.ok,
        })
      } catch (storeError) {
        console.error('WhatsApp inbox could not store the follow-up', storeError?.message || storeError)
      }
    }
    return { ok: sent, error }
  }

  async function sendWhatsAppMenu(to, sender) {
    let sent = true
    let error = null
    for (const item of menuMessages()) {
      const result = await sendWhatsAppPayload(to, {
        type: 'interactive',
        interactive: item.interactive,
      })
      if (!result.ok) {
        sent = false
        error = result.error
      }
      try {
        await saveWhatsAppMessage(pool, {
          sender,
          direction: 'out',
          text: item.label,
          sent: result.ok,
        })
      } catch (storeError) {
        console.error('WhatsApp inbox could not store the menu', storeError?.message || storeError)
      }
    }
    return { ok: sent, error }
  }

  app.post('/api/channels/whatsapp', async (req, res) => {
    // Copy Meta's inbound POST to WACRM (HTTP only). Does not Graph-send to the customer.
    scheduleWhatsAppWebhookForward(req)
    if (isWhatsAppStatusOnly(req.body)) {
      res.json({ handled: false, ignored: 'status' })
      for (const status of readWhatsAppStatuses(req.body)) {
        lastWhatsAppDelivery.at = new Date().toISOString()
        lastWhatsAppDelivery.status = status.status || null
        lastWhatsAppDelivery.errorCode = status.errorCode
        try {
          await markOutboundStatus(pool, status.id, status.status, status.errorCode)
          if (status.status === 'failed') {
            const retry = await claimFailedOutboundRetry(pool, status.id)
            if (retry?.recipient && retry?.replyText) {
              await sendWhatsAppText(retry.recipient, retry.replyText)
            }
          }
        } catch (error) {
          console.error('WhatsApp delivery status could not be handled', error?.message || error)
        }
      }
      return
    }
    const items = readWhatsAppTexts(req.body).slice(0, 5)
    if (!items.length) return res.status(400).json({ error: 'Message is required' })

    // Claim wamids BEFORE slow Graph work, then ACK Meta immediately.
    // Late remember() used to run after menu sends — Meta retries during
    // that window delivered a second full reply.
    const todo = []
    for (const item of items) {
      if (!claimWhatsAppMessage(item.id)) continue
      markWhatsAppInFlight(item.id)
      try {
        if (item.text && readWhatsAppApiConfigCommand(item.text)) {
          await saveWhatsAppApiConfig(pool, item.from, item.text)
          item.text = redactWhatsAppApiConfigText(item.text)
        }
        await saveWhatsAppJob(pool, item)
      } catch (error) {
        console.error('WhatsApp inbound job could not be stored', error?.message || error)
      }
      todo.push(item)
    }
    if (!todo.length) {
      return res.json({ handled: true, duplicate: true, sent: false, response: '' })
    }
    noteWhatsAppInbound(todo[0]?.kind, 'accepted')
    res.status(200).json({ accepted: true, queued: todo.length })

    let last = { handled: false }
    try {
    for (const item of todo) {
      let keepPending = false
      try {
      const sender = item.from.replace(/[^\w.+-]/g, '').slice(0, 80) || 'whatsapp'
      const chosen = phraseForChoice(item.choice)
      let question = chosen || item.text
      let voiceIn = item.kind === 'audio'
      let transcriptVoiceSent = false
      let waitActive = false
      try {
        waitActive = await whatsAppWaitActive(pool, sender)
      } catch (error) {
        console.error('WhatsApp wait state could not be read', error?.message || error)
      }
      if (waitActive && !chosen && !question && (item.kind === 'audio' || item.kind === 'video') && item.media) {
        const heard = await resolveMediaQuestion(item)
        if (heard.question) question = heard.question
        voiceIn = Boolean(heard.voiceIn) || voiceIn
      } else if (!chosen && !question && (item.kind === 'audio' || item.kind === 'video') && item.media) {
        const heard = await resolveMediaQuestion(item)
        if (heard.question) question = heard.question
        voiceIn = Boolean(heard.voiceIn) || voiceIn
        if (heard.question && heard.note && item.kind === 'audio') {
          const heardSend = await sendWhatsAppText(item.from, heard.note)
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: heard.note.slice(0, 500),
              sent: Boolean(heardSend.ok),
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the heard transcript', error?.message || error)
          }
          if (heardSend.ok && mediaConfig().configured) {
            let heardVoice = await sendVoiceCopy(item.from, sender, heard.question)
            if (!heardVoice.ok) heardVoice = await sendVoiceCopy(item.from, sender, heard.question)
            transcriptVoiceSent = Boolean(heardVoice.ok)
            lastTranscriptVoice.at = new Date().toISOString()
            lastTranscriptVoice.ok = transcriptVoiceSent
            lastTranscriptVoice.chars = String(heard.question || '').length
            lastTranscriptVoice.bytes = Number(heardVoice.bytes) || 0
            lastTranscriptVoice.error = transcriptVoiceSent ? null : String(heardVoice.error?.message || 'transcript_voice_failed').slice(0, 180)
            if (!heardVoice.ok) {
              console.error('WhatsApp transcript voice could not be sent', heardVoice.error || null)
            }
          }
        }
        if (!heard.question && heard.note) {
          const sendResult = await sendWhatsAppText(item.from, heard.note)
          const sent = Boolean(sendResult.ok)
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'in',
              text: `[${item.kind}]`,
              waMessageId: item.id,
            })
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: heard.note,
              sent,
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the media note', error?.message || error)
          }
          rememberWhatsAppMessage(item.id)
          last = { handled: true, sent, sendError: sendResult.error || null, response: heard.note }
          continue
        }
      }
      try {
        await saveWhatsAppMessage(pool, {
          sender,
          direction: 'in',
          text: readWhatsAppApiConfigCommand(item.text || question)
            ? redactWhatsAppApiConfigText(item.text || question)
            : (item.text || question || item.kind),
          waMessageId: item.id,
        })
      } catch (error) {
        console.error('WhatsApp inbox could not store the incoming message', error?.message || error)
      }
      if (!chosen && wantsWhatsAppPayment(question)) {
        let response = 'The checkout link could not be created just now.'
        let link = ''
        try {
          const created = await startWhatsAppCheckout(pool, sender)
          response = created.response || response
          link = created.ok ? created.url : ''
        } catch (error) {
          console.error('WhatsApp checkout link could not be created', error?.message || error)
        }
        const sendResult = link
          ? await sendWhatsAppPayload(item.from, paymentCheckoutButton(link))
          : await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the payment reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && readWhatsAppToolCall(question)) {
        const response = runWhatsAppToolCall(question) || 'The tool call could not be completed just now.'
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the tool reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && readWhatsAppBacalhau(question)) {
        const response = (await runWhatsAppBacalhau(question, process.env, { pool, sender })) || 'Bacalhau could not run this request just now.'
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the Bacalhau reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && readWhatsAppZohoDealAnalyzer(question)) {
        const command = readWhatsAppZohoDealAnalyzer(question)
        let response = ''
        if (!whatsAppDealAnalyzerAllowed(item.from)) {
          response = whatsAppDealAnalyzerDeniedText()
        } else {
          if (command?.action === 'analyze') {
            await sendWhatsAppText(item.from, whatsAppDealAnalyzerWaitText())
          }
          response = (await runWhatsAppZohoDealAnalyzer(question, process.env, fetch, pool)) || 'Zoho Deal Analyzer could not run this request just now.'
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppJobReply(pool, item.id, response)
        } catch (error) {
          console.error('WhatsApp inbound reply could not be stored', error?.message || error)
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the Zoho Deal Analyzer reply', error?.message || error)
        }
        if (!sent) keepPending = true
        noteWhatsAppInbound(item.kind, sent ? 'replied' : 'reply_failed', sent)
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && readWhatsAppSalesforceCoach(question)) {
        const command = readWhatsAppSalesforceCoach(question)
        let response = ''
        if (!whatsAppSalesforceCoachAllowed(item.from)) {
          response = whatsAppSalesforceCoachDeniedText()
        } else {
          if (command?.action === 'analyze') {
            await sendWhatsAppText(item.from, whatsAppSalesforceCoachWaitText())
          }
          response = (await runWhatsAppSalesforceCoach(question, process.env, fetch)) || 'Salesforce Opportunity Analyzer could not run this request just now.'
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppJobReply(pool, item.id, response)
        } catch (error) {
          console.error('WhatsApp inbound reply could not be stored', error?.message || error)
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the Salesforce Opportunity Analyzer reply', error?.message || error)
        }
        if (!sent) keepPending = true
        noteWhatsAppInbound(item.kind, sent ? 'replied' : 'reply_failed', sent)
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen) {
        let waitTurn = null
        try {
          waitTurn = await whatsAppWaitTurn(item, sender, question)
        } catch (error) {
          console.error('WhatsApp wait handling failed', error?.message || error)
          if (waitActive || readWhatsAppWaitKeyword(item.text || question)) {
            waitTurn = { response: 'PBMP could not hold that material just now. Send Wait and try again.', packet: null }
          }
        }
        if (waitTurn?.response) {
          const packet = Array.isArray(waitTurn.packet) && waitTurn.packet.length ? waitTurn.packet : null
          const sendResult = packet
            ? await sendChatGptPacket(item.from, packet)
            : await sendWhatsAppText(item.from, waitTurn.response)
          const sent = Boolean(sendResult.ok)
          if (sent && waitTurn.clear) {
            try {
              await clearWhatsAppWait(pool, sender)
            } catch (error) {
              console.error('WhatsApp wait state could not be cleared', error?.message || error)
            }
          }
          try {
            await saveWhatsAppJobReply(pool, item.id, waitTurn.response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: waitTurn.response,
              sent,
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the wait reply', error?.message || error)
          }
          if (!sent) keepPending = true
          rememberWhatsAppMessage(item.id)
          last = { handled: true, sent, sendError: sendResult.error || null, response: waitTurn.response }
          continue
        }
      }
      if (wantsCalling(question)) {
        const response = callingUnavailableReply()
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent })
        } catch (error) {
          console.error('WhatsApp inbox could not store the calling reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      const sampleVideo = !chosen ? sampleVideoKind(question) : ''
      if (sampleVideo) {
        const asset = sampleVideoAsset(sampleVideo)
        const caption = sampleVideoCaption(sampleVideo)
        const uploaded = asset
          ? await uploadWhatsAppMedia(asset.bytes, asset.mime, asset.filename)
          : { ok: false, id: null, error: { code: null, type: 'config', message: 'sample_video_missing' } }
        const sendResult = uploaded.ok
          ? await sendWhatsAppPayload(item.from, {
            type: 'video',
            video: { id: uploaded.id, caption },
          })
          : uploaded
        const sent = Boolean(sendResult.ok)
        const response = sent ? caption : 'PBMP could not send that video just now.'
        if (!sent) {
          const failSend = await sendWhatsAppText(item.from, response)
          try {
            await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent: Boolean(failSend.ok) })
          } catch (error) {
            console.error('WhatsApp inbox could not store the sample video error', error?.message || error)
          }
          rememberWhatsAppMessage(item.id)
          last = { handled: true, sent: Boolean(failSend.ok), sendError: sendResult.error || failSend.error || null, response }
          continue
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: caption,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the sample video', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response: caption }
        continue
      }
      const sampleStoredImage = !chosen ? sampleStoredImageKind(question) : ''
      if (sampleStoredImage) {
        const asset = sampleStoredImageAsset(sampleStoredImage)
        const caption = sampleStoredImageCaption(sampleStoredImage)
        const uploaded = asset
          ? await uploadWhatsAppImage(asset.bytes, asset.mime, asset.filename)
          : { ok: false, id: null, error: { code: null, type: 'config', message: 'sample_image_missing' } }
        const sendResult = uploaded.ok
          ? await sendWhatsAppPayload(item.from, {
            type: 'image',
            image: { id: uploaded.id, caption },
          })
          : uploaded
        const sent = Boolean(sendResult.ok)
        const response = sent ? caption : 'PBMP could not send that image just now.'
        if (!sent) {
          const failSend = await sendWhatsAppText(item.from, response)
          try {
            await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent: Boolean(failSend.ok) })
          } catch (error) {
            console.error('WhatsApp inbox could not store the sample image error', error?.message || error)
          }
          rememberWhatsAppMessage(item.id)
          last = { handled: true, sent: Boolean(failSend.ok), sendError: sendResult.error || failSend.error || null, response }
          continue
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: caption,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the sample image', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response: caption }
        continue
      }
      const sampleStoredPdf = !chosen ? sampleStoredPdfKind(question) : ''
      if (sampleStoredPdf) {
        const asset = sampleStoredPdfAsset(sampleStoredPdf)
        const caption = sampleStoredPdfCaption(sampleStoredPdf)
        const uploaded = asset
          ? await uploadWhatsAppMedia(asset.bytes, asset.mime, asset.filename)
          : { ok: false, id: null, error: { code: null, type: 'config', message: 'sample_pdf_missing' } }
        const sendResult = uploaded.ok
          ? await sendWhatsAppPayload(item.from, {
            type: 'document',
            document: { id: uploaded.id, filename: asset.filename, caption },
          })
          : uploaded
        const sent = Boolean(sendResult.ok)
        const response = sent ? caption : 'PBMP could not send that PDF just now.'
        if (!sent) {
          const failSend = await sendWhatsAppText(item.from, response)
          try {
            await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent: Boolean(failSend.ok) })
          } catch (error) {
            console.error('WhatsApp inbox could not store the sample PDF error', error?.message || error)
          }
          rememberWhatsAppMessage(item.id)
          last = { handled: true, sent: Boolean(failSend.ok), sendError: sendResult.error || failSend.error || null, response }
          continue
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: caption,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the sample PDF', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response: caption }
        continue
      }
      if (wantsVideoReply(question)) {
        const response = videoReplyUnavailableReply()
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent })
        } catch (error) {
          console.error('WhatsApp inbox could not store the video-reply note', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (wantsVoiceReply(question)) {
        const script = sampleVoiceScript()
        const response = 'PBMP can reply with a voice note when speech is configured. This is a sample, not a live call.'
        let sent = false
        let sendError = null
        const textResult = await sendWhatsAppText(item.from, response)
        sent = Boolean(textResult.ok)
        sendError = textResult.error || null
        if (mediaConfig().configured) {
          const voiceResult = await sendVoiceCopy(item.from, sender, script)
          sent = sent && Boolean(voiceResult.ok)
          sendError = sendError || voiceResult.error || null
        }
        try {
          await saveWhatsAppMessage(pool, { sender, direction: 'out', text: response, sent })
        } catch (error) {
          console.error('WhatsApp inbox could not store the voice-sample reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response }
        continue
      }
      if (!chosen && readWhatsAppThreadCommand(question)) {
        let response = 'The thread command could not be completed just now.'
        try {
          response = (await runWhatsAppThreadCommand(pool, sender, question)) || response
        } catch (error) {
          console.error('WhatsApp thread command failed', error?.message || error)
        }
        const sendResult = await sendWhatsAppThreadReply(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: threadReplyText(response),
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the thread reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      const connect = !chosen ? readOpenAiConnect(question) : null
      if (connect || (!chosen && wantsOpenAiDisconnect(question))) {
        let response = ''
        if (connect && !connect.matched) {
          response = 'This pipe opens only for the common ChatGPT account. The address in that message did not match.'
        } else if (connect && !aiConfig().configured) {
          response = 'The common ChatGPT account is not configured on this server, so the pipe was not opened.'
        } else if (connect) {
          await openOpenAiPipe(pool, sender, connect.account)
          response = 'Connected. This WhatsApp chat is now piped to the common ChatGPT account. Send text or an image and ChatGPT will answer. If ChatGPT generates an image, PBMP will send that image back. Send Disconnect from OpenAI to return to PBMP stored answers.'
        } else {
          const closed = await closeOpenAiPipe(pool, sender)
          response = closed
            ? 'Disconnected. WhatsApp is back on PBMP stored answers.'
            : 'This WhatsApp chat is not connected to the common ChatGPT account.'
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the OpenAI pipe reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      const backupKind = !chosen ? readWhatsAppBackupCommand(question) : ''
      if (backupKind === 'transfer') {
        let delivered = { ok: false, response: 'PBMP could not send the WhatsApp history backup just now.', error: null }
        try {
          const messages = await listWhatsAppHistory(pool, sender)
          if (messages.length) {
            delivered = await deliverWhatsAppHistoryBackup(item.from, sender, 'manual')
          } else {
            const response = whatsAppBackupTransferText()
            const sendResult = await sendWhatsAppText(item.from, response)
            delivered = { ok: Boolean(sendResult.ok), response, error: sendResult.error || null }
          }
        } catch (error) {
          console.error('WhatsApp backup transfer steps failed', error?.message || error)
        }
        if (delivered.ok) {
          try {
            await saveWhatsAppJobReply(pool, item.id, delivered.response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: delivered.response,
            sent: delivered.ok,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the backup transfer reply', error?.message || error)
        }
        if (!delivered.ok) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent: delivered.ok, sendError: delivered.error || null, response: delivered.response }
        continue
      }
      if (backupKind === 'store' || isWhatsAppHistoryBackupDocument(item)) {
        let delivered = { ok: false, response: 'PBMP could not store the WhatsApp history in the database just now.', error: null }
        try {
          if (isWhatsAppHistoryBackupDocument(item)) {
            const downloaded = await withTimeout(downloadItemMedia(item), 70000, 'backup_download_timeout')
            if (!downloaded.ok || !downloaded.bytes?.length) {
              const response = 'PBMP could not download that history file just now. Send the file again, or send store backup.'
              const sendResult = await sendWhatsAppText(item.from, response)
              delivered = { ok: Boolean(sendResult.ok), response, error: sendResult.error || downloaded.error || null }
            } else {
              delivered = await deliverWhatsAppChatExport(
                item.from,
                sender,
                downloaded.bytes.toString('utf8'),
                item.media?.filename || 'whatsapp-history.txt',
              )
            }
          } else {
            delivered = await storeWhatsAppHistoryOnServer(item.from, sender)
          }
        } catch (error) {
          console.error('WhatsApp chat export failed', error?.message || error)
          const failSend = await sendWhatsAppText(item.from, delivered.response)
          delivered = { ok: false, response: delivered.response, error: failSend.error || null }
        }
        if (delivered.ok) {
          try {
            await saveWhatsAppJobReply(pool, item.id, delivered.response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: delivered.response,
            sent: delivered.ok,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the chat export reply', error?.message || error)
        }
        if (!delivered.ok) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent: delivered.ok, sendError: delivered.error || null, response: delivered.response }
        continue
      }
      if (backupKind) {
        let delivered = { ok: false, response: 'PBMP could not send the WhatsApp history backup just now.', error: null }
        try {
          delivered = await deliverWhatsAppHistoryBackup(item.from, sender, backupKind)
        } catch (error) {
          console.error('WhatsApp history backup failed', error?.message || error)
          const failSend = await sendWhatsAppText(item.from, delivered.response)
          delivered = { ok: false, response: delivered.response, error: failSend.error || null }
        }
        if (delivered.ok) {
          try {
            await saveWhatsAppJobReply(pool, item.id, delivered.response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: delivered.response,
            sent: delivered.ok,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the history backup reply', error?.message || error)
        }
        if (!delivered.ok) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent: delivered.ok, sendError: delivered.error || null, response: delivered.response }
        continue
      }
      if (!chosen && readWhatsAppApiConfigCommand(question)) {
        let response = 'The configuration could not be saved just now.'
        try {
          const saved = await saveWhatsAppApiConfig(pool, sender, question)
          response = saved.response
        } catch (error) {
          console.error('WhatsApp API configuration could not be saved', error?.message || error)
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the configuration reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && readWhatsAppApiCall(question)) {
        let response = 'The API call could not be completed just now.'
        try {
          const call = readWhatsAppApiCall(question)
          const stored = splitStoredApiConfig(await loadWhatsAppApiConfig(pool, sender, call.providerId, call.api))
          response = await answerWhatsAppApiCall(question, process.env, fetch, stored) || response
        } catch (error) {
          console.error('WhatsApp API call failed', error?.message || error)
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the API reply', error?.message || error)
        }
        if (!sent) keepPending = true
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response }
        continue
      }
      if (!chosen && wantsUsageReport(question)) {
        let response = 'Token usage could not be read just now.'
        try {
          response = formatUsageReply(await buildUsageSnapshot(pool, process.env, mediaConfig().key))
        } catch (error) {
          console.error('OpenAI usage could not be read', error?.message || error)
        }
        const sendResult = await sendWhatsAppText(item.from, response)
        let sent = Boolean(sendResult.ok)
        const linkResult = await sendWhatsAppPayload(item.from, {
          type: 'interactive',
          interactive: {
            type: 'cta_url',
            body: { text: 'Open the PBMP usage page.' },
            action: {
              name: 'cta_url',
              parameters: { display_text: 'Open usage', url: usagePageUrl() },
            },
          },
        })
        sent = sent && Boolean(linkResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the usage reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || linkResult.error || null, response }
        continue
      }
      let imageMedia = isWhatsAppImageMedia(item)
      const loadedThread = item.kind !== 'location' && (question || imageMedia || item.kind === 'document')
        ? await activeWhatsAppNamedThread(pool, sender)
        : null
      const piped = item.kind !== 'location' && (question || imageMedia || item.kind === 'document')
        ? await openAiPipeAccount(pool, sender)
        : ''
      if ((piped || (loadedThread && aiConfig().configured)) && (question || imageMedia || item.kind === 'document')) {
        let response = ''
        let packet = []
        try {
          let visionData = ''
          let downloaded = null
          if (item.media?.id && (imageMedia || item.kind === 'document' || item.kind === 'image')) {
            downloaded = await withTimeout(downloadItemMedia(item), 70000, 'image_download_timeout')
            const sniffed = downloaded.ok ? sniffImageMime(downloaded.bytes) : ''
            if (sniffed) imageMedia = true
            if (imageMedia && !downloaded.ok) {
              response = 'PBMP could not download that image for ChatGPT just now.'
            } else if (imageMedia && !sniffed) {
              response = 'PBMP could not read that image file for ChatGPT just now.'
            } else if (imageMedia && downloaded.ok && sniffed) {
              visionData = imageDataUrl(downloaded.bytes, sniffed)
            }
            noteWhatsAppInbound(item.kind, visionData ? 'image_ready' : (response ? 'image_failed' : 'image_skipped'))
          }
          if (!response) {
            const answer = await withTimeout(askCommonChat(sender, visionData, question), 90000, 'image_chat_timeout')
            packet = withRequestedImage(answer?.parts || [], question)
            response = chatGptPacketText(packet) || String(answer?.text || '')
          }
          if (!response) {
            response = 'ChatGPT did not return an answer just now. Send the image again.'
            packet = [{ type: 'text', text: response }]
          }
        } catch (error) {
          console.error('WhatsApp ChatGPT pipe failed', error?.message || error)
          response = 'The common ChatGPT account could not answer just now.'
          packet = [{ type: 'text', text: response }]
        }
        if (!packet.length && response) packet = [{ type: 'text', text: response }]
        const packetSend = await sendChatGptPacket(item.from, packet)
        let sent = Boolean(packetSend.ok)
        let sendError = packetSend.error || null
        const textOnly = packet.length > 0 && packet.every((part) => part.type === 'text')
        if (response && textOnly && voiceIn && !transcriptVoiceSent && mediaConfig().configured) {
          const voiceResult = await sendVoiceCopy(item.from, sender, response)
          sent = sent && Boolean(voiceResult.ok)
          sendError = sendError || voiceResult.error || null
        }
        if (response) {
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the ChatGPT reply', error?.message || error)
        }
        if (loadedThread && response) {
          try {
            await recordActiveWhatsAppThreadTurn(pool, sender, question, response)
          } catch (error) {
            console.error('WhatsApp thread history could not be stored', error?.message || error)
          }
        }
        if (!sent) keepPending = true
        noteWhatsAppInbound(item.kind, sent ? 'replied' : 'reply_failed', sent)
        console.info('WhatsApp ChatGPT reply', { kind: item.kind, image: imageMedia, sent })
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response, piped: true }
        continue
      }
      if (item.unsupported || !question) {
        const response = item.unsupported
          ? 'PBMP reads a typed question. Send text, a voice note, or choose a stored question.'
          : 'PBMP needs a typed question, a voice note, or a video with speech or a caption.'
        const sendResult = await sendWhatsAppText(item.from, response)
        let sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the reply', error?.message || error)
        }
        const menuResult = await sendWhatsAppMenu(item.from, sender)
        sent = sent && Boolean(menuResult.ok)
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || menuResult.error || null, response }
        continue
      }
      if (item.kind === 'location') {
        const pin = readSharedLocation(item.location)
        let sent = false
        let sendError = null
        let response = 'The shared location had no usable coordinates.'
        if (pin) {
          try {
            await saveWhatsAppLocation(pool, sender, pin)
          } catch (error) {
            console.error('WhatsApp location could not be stored', error?.message || error)
          }
          const pinResult = await sendWhatsAppPayload(item.from, locationMessage(pin))
          response = 'Location pin sent from the coordinates you shared.'
          const textResult = await sendWhatsAppText(item.from, response)
          sent = Boolean(pinResult.ok) && Boolean(textResult.ok)
          sendError = pinResult.error || textResult.error || null
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: `Location pin: ${pin.latitude}, ${pin.longitude}`,
              sent: pinResult.ok,
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the location pin', error?.message || error)
          }
        } else {
          const sendResult = await sendWhatsAppText(item.from, response)
          sent = Boolean(sendResult.ok)
          sendError = sendResult.error || null
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response }
        continue
      }
      if ((!item.choice && wantsStoredLocation(question)) || item.choice === 'share_location' || (!item.choice && wantsLocationRequest(item.choice, question))) {
        let sent = true
        let sendError = null
        let response = 'Location request'
        if (!item.choice && wantsStoredLocation(question)) {
          let saved = null
          try {
            saved = await loadWhatsAppLocation(pool, sender)
          } catch (error) {
            console.error('WhatsApp location could not be read', error?.message || error)
          }
          if (saved) {
            const pinResult = await sendWhatsAppPayload(item.from, locationMessage(saved))
            sent = Boolean(pinResult.ok)
            sendError = pinResult.error || null
            response = 'Stored location pin'
            try {
              await saveWhatsAppMessage(pool, {
                sender,
                direction: 'out',
                text: `Location pin: ${saved.latitude}, ${saved.longitude}`,
                sent: pinResult.ok,
              })
            } catch (error) {
              console.error('WhatsApp inbox could not store the location pin', error?.message || error)
            }
            rememberWhatsAppMessage(item.id)
            last = { handled: true, sent, sendError, response }
            continue
          }
        }
        const request = locationRequestMessage()
        const requestResult = await sendWhatsAppPayload(item.from, {
          type: 'interactive',
          interactive: request.interactive,
        })
        sent = Boolean(requestResult.ok)
        sendError = requestResult.error || null
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: request.label,
            sent: requestResult.ok,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the location request', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response }
        continue
      }
      if (!chosen && wantsStoredRecord(question)) {
        let record = null
        try {
          record = await storedRecordReply(question)
        } catch (error) {
          console.error('WhatsApp stored record could not be read', error?.message || error)
          record = { text: 'The stored record could not be read.' }
        }
        const response = String(record?.text || '')
        let sent = false
        let sendError = null
        if (response) {
          const sendResult = await sendWhatsAppText(item.from, response)
          sent = Boolean(sendResult.ok)
          sendError = sendResult.error || null
          if (voiceIn && !transcriptVoiceSent && mediaConfig().configured) {
            const voiceResult = await sendVoiceCopy(item.from, sender, response)
            sent = sent && Boolean(voiceResult.ok)
            sendError = sendError || voiceResult.error || null
          }
        }
        if (record?.pin) {
          const pinResult = await sendWhatsAppPayload(item.from, locationMessage(record.pin))
          sent = sent && Boolean(pinResult.ok)
          sendError = sendError || pinResult.error || null
        }
        if (record?.imageBytes || (record?.imagePath && fs.existsSync(record.imagePath))) {
          const bytes = record.imageBytes || fs.readFileSync(record.imagePath)
          const uploaded = await uploadWhatsAppImage(
            bytes,
            record.imageMime || 'image/png',
            record.imageName || 'chart.png',
          )
          const imageResult = uploaded.ok
            ? await sendWhatsAppPayload(item.from, {
              type: 'image',
              image: { id: uploaded.id, caption: record.caption || response },
            })
            : uploaded
          sent = sent && Boolean(imageResult.ok)
          sendError = sendError || imageResult.error || null
        }
        if (record?.list?.interactive) {
          const listResult = await sendWhatsAppPayload(item.from, {
            type: 'interactive',
            interactive: record.list.interactive,
          })
          sent = sent && Boolean(listResult.ok)
          sendError = sendError || listResult.error || null
        }
        if (record?.cta?.interactive) {
          const linkResult = await sendWhatsAppPayload(item.from, {
            type: 'interactive',
            interactive: record.cta.interactive,
          })
          sent = sent && Boolean(linkResult.ok)
          sendError = sendError || linkResult.error || null
        }
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response || record?.cta?.label || 'Stored record',
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the stored-record reply', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response }
        continue
      }
      const sampleKind = !chosen ? sampleImageKind(question) : ''
      if (sampleKind) {
        const sample = sampleImageAsset(sampleKind)
        const caption = sampleImageCaption(sampleKind)
        const uploaded = sample
          ? await uploadWhatsAppImage(sample.bytes, sample.mime, sample.filename)
          : { ok: false, id: null, error: { code: null, type: 'config', message: 'sample_image_missing' } }
        const sendResult = uploaded.ok
          ? await sendWhatsAppPayload(item.from, {
            type: 'image',
            image: { id: uploaded.id, caption },
          })
          : uploaded
        const sent = Boolean(sendResult.ok)
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: caption,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the sample image', error?.message || error)
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError: sendResult.error || null, response: caption }
        continue
      }
      if (!chosen && wantsFlow(question)) {
        const flow = flowMessage(configuredFlowId())
        let sent = false
        let sendError = null
        let response = 'A published WhatsApp Flow is not set.'
        if (flow) {
          const flowResult = await sendWhatsAppPayload(item.from, {
            type: 'interactive',
            interactive: flow.interactive,
          })
          sent = Boolean(flowResult.ok)
          sendError = flowResult.error || null
          response = flow.label
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: flow.label,
              sent: flowResult.ok,
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the form', error?.message || error)
          }
        } else {
          const sendResult = await sendWhatsAppText(item.from, response)
          sent = Boolean(sendResult.ok)
          sendError = sendResult.error || null
          try {
            await saveWhatsAppMessage(pool, {
              sender,
              direction: 'out',
              text: response,
              sent: sendResult.ok,
            })
          } catch (error) {
            console.error('WhatsApp inbox could not store the reply', error?.message || error)
          }
        }
        rememberWhatsAppMessage(item.id)
        last = { handled: true, sent, sendError, response }
        continue
      }
      if (!chosen && wantsMenu(question)) {
        const menuResult = await sendWhatsAppMenu(item.from, sender)
        rememberWhatsAppMessage(item.id)
        last = {
          handled: true,
          sent: Boolean(menuResult.ok),
          sendError: menuResult.error || null,
          response: 'Menu buttons, list, and workbench link',
        }
        continue
      }
      const activeThread = await activeWhatsAppNamedThread(pool, sender)
      let agentQuestion = question
      if (activeThread) {
        const prior = threadHistoryWindow(await listAllWhatsAppNamedThreadMessages(pool, sender, activeThread.name_key))
        const historyText = prior.map((row) => `${row.role === 'assistant' ? 'PBMP' : 'You'}: ${row.text}`).join('\n')
        agentQuestion = [
          `Continue the WhatsApp thread "${activeThread.name}".`,
          activeThread.prompt ? `Thread prompt: ${activeThread.prompt}` : '',
          historyText ? `Earlier messages:\n${historyText}` : '',
          `Latest message: ${question}`,
        ].filter(Boolean).join('\n')
      }
      const asked = wantsHarness(question)
        ? await askHarness(agentQuestion, whatsAppAgentThreadId(sender, activeThread), sender)
        : await askAgent(agentQuestion, whatsAppAgentThreadId(sender, activeThread), sender)
      if (asked.status !== 200) {
        console.error('WhatsApp agent request failed after Meta ack', {
          status: asked.status,
          senderSuffix: sender.slice(-4),
        })
        const failText = 'PBMP could not answer that message just now.'
        const failSend = await sendWhatsAppText(item.from, failText)
        if (!failSend.ok) keepPending = true
        last = { handled: false, sent: Boolean(failSend.ok), agentError: asked.status }
        continue
      }
      const body = asked.body
      const response = String(body.response || '')
      const sendResult = response ? await sendWhatsAppText(item.from, response) : { ok: false, error: null }
      let sent = Boolean(sendResult.ok)
      let sendError = sendResult.error || null
      if (response && voiceIn && !transcriptVoiceSent && mediaConfig().configured) {
        const voiceResult = await sendVoiceCopy(item.from, sender, response)
        sent = sent && Boolean(voiceResult.ok)
        sendError = sendError || voiceResult.error || null
      }
      if (response) {
        try {
          await saveWhatsAppMessage(pool, {
            sender,
            direction: 'out',
            text: response,
            sent,
          })
        } catch (error) {
          console.error('WhatsApp inbox could not store the reply', error?.message || error)
        }
        if (activeThread) {
          try {
            await recordActiveWhatsAppThreadTurn(pool, sender, question, response)
          } catch (error) {
            console.error('WhatsApp thread history could not be stored', error?.message || error)
          }
        }
      }
      if (body.intention === 'unsupported' || String(response).startsWith('PBMP can answer stored')) {
        const menuResult = await sendWhatsAppMenu(item.from, sender)
        sent = sent && Boolean(menuResult.ok)
      } else if (body.authorized) {
        const follow = await sendWhatsAppFollowUps(item.from, sender, body, question)
        sent = sent && Boolean(follow.ok)
      }
      rememberWhatsAppMessage(item.id)
      last = {
        handled: Boolean(body.tool) || Boolean(response),
        sent,
        sendError,
        agentId: body.agent_id || null,
        intention: body.intention || null,
        authorized: Boolean(body.authorized),
        tool: body.tool || null,
        response,
      }
      } catch (error) {
        console.error('WhatsApp webhook item failed after Meta ack', error?.message || error)
        try {
          const failSend = await sendWhatsAppText(item.from, 'PBMP could not answer that message just now.')
          if (!failSend.ok) keepPending = true
        } catch (sendError) {
          keepPending = true
          console.error('WhatsApp failure reply could not be sent', sendError?.message || sendError)
        }
      } finally {
        clearWhatsAppInFlight(item.id)
        if (!keepPending) {
          try {
            await finishWhatsAppJob(pool, item.id)
          } catch (error) {
            console.error('WhatsApp inbound job could not be marked done', error?.message || error)
          }
        }
      }
    }
    } catch (error) {
      console.error('WhatsApp webhook processing failed after Meta ack', error?.message || error)
    }
  })

  async function resumeWhatsAppJobs() {
    let pending = []
    try {
      pending = await listPendingWhatsAppJobs(pool)
    } catch (error) {
      console.error('WhatsApp pending jobs could not be read', error?.message || error)
      return { resumed: 0 }
    }
    let resumed = 0
    for (const item of pending) {
      if (!item?.id || whatsappJobInFlight(item.id)) continue
      markWhatsAppInFlight(item.id)
      try {
        const sender = String(item.from || '').replace(/[^\w.+-]/g, '').slice(0, 80) || 'whatsapp'
        const question = String(item.text || '').trim()
        let response = String(item.replyText || '').trim()
        if (!response && wantsWhatsAppPayment(question)) {
          const created = await startWhatsAppCheckout(pool, sender)
          response = created.response || 'The checkout link could not be created just now.'
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = created.ok && created.url
            ? await sendWhatsAppPayload(item.from, paymentCheckoutButton(created.url))
            : await sendWhatsAppText(item.from, response)
          const sent = Boolean(sendResult.ok)
          if (sent) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppToolCall(question)) {
          response = runWhatsAppToolCall(question) || 'The tool call could not be completed just now.'
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppBacalhau(question)) {
          response = (await runWhatsAppBacalhau(question, process.env, { pool, sender })) || 'Bacalhau could not run this request just now.'
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppZohoDealAnalyzer(question)) {
          const command = readWhatsAppZohoDealAnalyzer(question)
          if (!whatsAppDealAnalyzerAllowed(item.from)) {
            response = whatsAppDealAnalyzerDeniedText()
          } else {
            if (command?.action === 'analyze') {
              await sendWhatsAppText(item.from, whatsAppDealAnalyzerWaitText())
            }
            response = (await runWhatsAppZohoDealAnalyzer(question, process.env, fetch, pool)) || 'Zoho Deal Analyzer could not run this request just now.'
          }
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppSalesforceCoach(question)) {
          const command = readWhatsAppSalesforceCoach(question)
          if (!whatsAppSalesforceCoachAllowed(item.from)) {
            response = whatsAppSalesforceCoachDeniedText()
          } else {
            if (command?.action === 'analyze') {
              await sendWhatsAppText(item.from, whatsAppSalesforceCoachWaitText())
            }
            response = (await runWhatsAppSalesforceCoach(question, process.env, fetch)) || 'Salesforce Opportunity Analyzer could not run this request just now.'
          }
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response) {
          const waitTurn = await whatsAppWaitTurn(item, sender, question)
          if (waitTurn?.response) {
            response = waitTurn.response
            try {
              await saveWhatsAppJobReply(pool, item.id, response)
            } catch (error) {
              console.error('WhatsApp inbound reply could not be stored', error?.message || error)
            }
            const packet = Array.isArray(waitTurn.packet) && waitTurn.packet.length ? waitTurn.packet : null
            const sendResult = packet
              ? await sendChatGptPacket(item.from, packet)
              : await sendWhatsAppText(item.from, response)
            if (sendResult.ok) {
              if (waitTurn.clear) await clearWhatsAppWait(pool, sender)
              await finishWhatsAppJob(pool, item.id)
              resumed += 1
            }
            continue
          }
        }
        const backupKind = readWhatsAppBackupCommand(question)
        if ((backupKind === 'store' || isWhatsAppHistoryBackupDocument(item)) && !response) {
          const delivered = backupKind === 'store' && !isWhatsAppHistoryBackupDocument(item)
            ? await storeWhatsAppHistoryOnServer(item.from, sender)
            : await (async () => {
              const downloaded = await withTimeout(downloadItemMedia(item), 70000, 'backup_download_timeout')
              if (!downloaded.ok || !downloaded.bytes?.length) {
                const fail = 'PBMP could not download that history file just now. Send the file again, or send store backup.'
                const sendResult = await sendWhatsAppText(item.from, fail)
                return { ok: Boolean(sendResult.ok), response: fail, error: sendResult.error || null }
              }
              return deliverWhatsAppChatExport(
                item.from,
                sender,
                downloaded.bytes.toString('utf8'),
                item.media?.filename || 'whatsapp-history.txt',
              )
            })()
          response = delivered.response
          if (delivered.ok) {
            try {
              await saveWhatsAppJobReply(pool, item.id, response)
            } catch (error) {
              console.error('WhatsApp inbound reply could not be stored', error?.message || error)
            }
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppApiConfigCommand(question)) {
          const saved = await saveWhatsAppApiConfig(pool, sender, question)
          response = saved.response
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppApiCall(question)) {
          const call = readWhatsAppApiCall(question)
          const stored = splitStoredApiConfig(await loadWhatsAppApiConfig(pool, sender, call.providerId, call.api))
          response = await answerWhatsAppApiCall(question, process.env, fetch, stored) || 'The API call could not be completed just now.'
          try {
            await saveWhatsAppJobReply(pool, item.id, response)
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppText(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (backupKind && !response) {
          const delivered = await deliverWhatsAppHistoryBackup(item.from, sender, backupKind)
          response = delivered.response
          if (delivered.ok) {
            try {
              await saveWhatsAppJobReply(pool, item.id, response)
            } catch (error) {
              console.error('WhatsApp inbound reply could not be stored', error?.message || error)
            }
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response && readWhatsAppThreadCommand(question)) {
          response = (await runWhatsAppThreadCommand(pool, sender, question)) || 'The thread command could not be completed just now.'
          try {
            await saveWhatsAppJobReply(pool, item.id, threadReplyText(response))
          } catch (error) {
            console.error('WhatsApp inbound reply could not be stored', error?.message || error)
          }
          const sendResult = await sendWhatsAppThreadReply(item.from, response)
          if (sendResult.ok) {
            await finishWhatsAppJob(pool, item.id)
            resumed += 1
          }
          continue
        }
        if (!response) {
          let imageMedia = isWhatsAppImageMedia(item)
          const loadedThread = await activeWhatsAppNamedThread(pool, sender)
          const piped = await openAiPipeAccount(pool, sender)
          if ((piped || (loadedThread && aiConfig().configured)) && (question || imageMedia || item.kind === 'document')) {
            let visionData = ''
            if (item.media?.id && (imageMedia || item.kind === 'document' || item.kind === 'image')) {
              const downloaded = await withTimeout(downloadItemMedia(item), 70000, 'image_download_timeout')
              const sniffed = downloaded.ok ? sniffImageMime(downloaded.bytes) : ''
              if (sniffed) imageMedia = true
              if (imageMedia && !downloaded.ok) {
                response = 'PBMP could not download that image for ChatGPT just now. Send the image again.'
              } else if (imageMedia && !sniffed) {
                response = 'PBMP could not read that image file for ChatGPT just now. Send the image again.'
              } else if (imageMedia && downloaded.ok && sniffed) {
                visionData = imageDataUrl(downloaded.bytes, sniffed)
              }
            }
            if (!response) {
              const answer = await withTimeout(askCommonChat(sender, visionData, question), 90000, 'image_chat_timeout')
              const packet = withRequestedImage(answer?.parts || [], question)
              response = chatGptPacketText(packet) || String(answer?.text || '')
            }
          } else if (question) {
            const activeThread = loadedThread || await activeWhatsAppNamedThread(pool, sender)
            let agentQuestion = question
            if (activeThread) {
              const prior = threadHistoryWindow(await listAllWhatsAppNamedThreadMessages(pool, sender, activeThread.name_key))
              const historyText = prior.map((row) => `${row.role === 'assistant' ? 'PBMP' : 'You'}: ${row.text}`).join('\n')
              agentQuestion = [
                `Continue the WhatsApp thread "${activeThread.name}".`,
                activeThread.prompt ? `Thread prompt: ${activeThread.prompt}` : '',
                historyText ? `Earlier messages:\n${historyText}` : '',
                `Latest message: ${question}`,
              ].filter(Boolean).join('\n')
            }
            const asked = wantsHarness(question)
              ? await askHarness(agentQuestion, whatsAppAgentThreadId(sender, activeThread), sender)
              : await askAgent(agentQuestion, whatsAppAgentThreadId(sender, activeThread), sender)
            response = asked.status === 200 ? String(asked.body?.response || '') : ''
          }
          if (response && question && !readWhatsAppThreadCommand(question)) {
            try {
              await recordActiveWhatsAppThreadTurn(pool, sender, question, response)
            } catch (error) {
              console.error('WhatsApp thread history could not be stored', error?.message || error)
            }
          }
        }
        if (!response) response = 'PBMP could not answer that message just now. Send it again.'
        try {
          await saveWhatsAppJobReply(pool, item.id, response)
        } catch (error) {
          console.error('WhatsApp inbound reply could not be stored', error?.message || error)
        }
        const pipedReply = await openAiPipeAccount(pool, sender)
        const loadedReply = await activeWhatsAppNamedThread(pool, sender)
        const sendResult = (pipedReply || (loadedReply && aiConfig().configured))
          ? await sendChatGptPacket(item.from, withRequestedImage(readChatGptContent(response), question))
          : await sendWhatsAppText(item.from, response)
        if (sendResult.ok) {
          await finishWhatsAppJob(pool, item.id)
          resumed += 1
        }
      } catch (error) {
        console.error('WhatsApp pending job could not be resumed', error?.message || error)
      } finally {
        clearWhatsAppInFlight(item.id)
      }
    }
    return { resumed }
  }

  app.post('/api/ai/chat', async (req, res) => {
    const {
      conversationId,
      projectId,
      canvasSlug = '',
      tabSlug = '',
      subtabSlug = '',
      agentSlug = 'general',
      skillSlug = '',
      title,
      message,
      image,
      temporary = false,
      context = {},
      replaceUserMessageId,
      mentions = [],
    } = req.body || {}

    const trimmed = String(message || '').trim()
    if (!trimmed && !image?.dataUrl) {
      return res.status(400).json({ error: 'message is required' })
    }

    let convoId = conversationId
    if (!convoId) {
      if (!projectId) return res.status(400).json({ error: 'projectId is required' })
      const created = await createConversation({
        projectId,
        canvasSlug,
        tabSlug,
        subtabSlug,
        agentSlug,
        title: (title || trimmed || 'New conversation').slice(0, 80),
        temporary,
      })
      convoId = created.id
    } else if (replaceUserMessageId) {
      const [all] = await pool.query(
        'SELECT id, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY seq, created_at, id',
        [convoId],
      )
      const index = all.findIndex((row) => row.id === replaceUserMessageId)
      if (index >= 0) {
        const after = all.slice(index + 1).map((row) => row.id)
        if (after.length) {
          await pool.query(`DELETE FROM ai_artifacts WHERE message_id IN (${after.map(() => '?').join(',')})`, after)
          await pool.query(`DELETE FROM ai_messages WHERE id IN (${after.map(() => '?').join(',')})`, after)
        }
        await pool.query('UPDATE ai_messages SET text=? WHERE id=?', [trimmed, replaceUserMessageId])
      }
    }

    const tagged = activeTeam().filter((person) =>
      mentions.includes(person.id) || trimmed.toLowerCase().includes(`@${person.name.toLowerCase()}`),
    )

    if (!replaceUserMessageId) {
      await pool.query(
        `INSERT INTO ai_messages (id, conversation_id, role, text, image_name, image_data)
         VALUES (?,?,?,?,?,?)`,
        [randomUUID(), convoId, 'user', trimmed, image?.name || null, image?.dataUrl || null],
      )
      const [countRows] = await pool.query('SELECT COUNT(*) AS count FROM ai_messages WHERE conversation_id = ?', [convoId])
      const linkedThread = await findChatGptLinkByWorkbench(pool, convoId)
      if (!linkedThread && Number(countRows[0].count) <= 1) {
        await pool.query('UPDATE ai_conversations SET title=? WHERE id=?', [trimmed.slice(0, 80) || 'New conversation', convoId])
      }
      const from = [context.title || title, context.tab, context.subtab].filter(Boolean).join(' · ')
      for (const person of tagged) {
        await pool.query(
          `INSERT INTO content_items
            (menu_item_id, view_kind, block_type, title, subtitle, body, value_text, extra_json, sort_order)
           VALUES (NULL,'highlight','highlight',?,?,?,?,?,0)`,
          [
            `For ${person.name}`,
            person.name,
            trimmed.slice(0, 400),
            'just now',
            JSON.stringify({ tone: 'action', mention: person.id, from, status: 'open', assignee: person.name }),
          ],
        )
      }
    }

    await pool.query(
      'UPDATE ai_conversations SET updated_at = CURRENT_TIMESTAMP, canvas_slug=?, tab_slug=?, subtab_slug=?, agent_slug=? WHERE id=?',
      [canvasSlug, tabSlug, subtabSlug, agentSlug, convoId],
    )

    const history = await listMessages(convoId)
    const linkedThread = await findChatGptLinkByWorkbench(pool, convoId)
    let threadHistory = history
    if (linkedThread) {
      const prior = history.filter((item) => item.role === 'user' || item.role === 'assistant')
      if (prior.length && prior[prior.length - 1].role === 'user') prior.pop()
      threadHistory = buildThreadContext(prior)
    }
    const assistantId = randomUUID()

    req.setTimeout(180000)
    res.setTimeout(180000)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders?.()
    writeEvent(res, { type: 'meta', conversationId: convoId, messageId: assistantId })

    const pathArgs = {
      context: { ...context, agentSlug },
      historyCount: threadHistory.filter((item) => item.role === 'user' || item.role === 'assistant').length,
      imageName: image?.name,
      mentions: tagged.map((person) => person.name),
      taggedCount: replaceUserMessageId ? 0 : tagged.length,
      routedModel: '',
      situation: '',
      threadTitle: linkedThread?.title || '',
    }

    let full = ''
    let infoPath = buildInfoPath({ ...pathArgs, usedRemote: false })
    let mcpSession = null
    let modelFailed = false
    try {
      const config = await liveChatConfig()
      pathArgs.config = config
      const routed = routeModel({
        message: trimmed,
        gateway: config.gateway,
        fallbackModel: config.model,
      })
      pathArgs.routedModel = chatModelName(config, routed.alias)
      pathArgs.situation = routed.situation
      let localRuntimeDown = ''
      if (isPrivateRuntime(routed.situation)) {
        const local = await inspectLocalModel()
        const chosen = localRuntimeForSituation(routed.situation, local)
        if (!chosen.runtime?.ok) {
          localRuntimeDown = `${chosen.label} is not running, so PBMP did not call a cloud model for this local question.`
        }
      }
      if (localRuntimeDown) {
        full = localRuntimeDown
        await streamText(res, full)
        infoPath = buildInfoPath({ ...pathArgs, usedRemote: false, fallbackError: full })
        writeEvent(res, { type: 'path', path: infoPath })
      } else if (config.configured) {
        mcpSession = linkedThread ? { tools: [], failures: [], catalog: [], close: async () => {} } : await openMcpSession()
        const mcpNotes = mcpSession.failures.map((item) => `${item.name} did not connect (${item.error}).`)
        if (linkedThread) mcpNotes.push(`Continuing imported ChatGPT thread ${linkedThread.title}.`)
        infoPath = buildInfoPath({ ...pathArgs, usedRemote: true, mcpNotes })
        writeEvent(res, { type: 'path', path: infoPath })
        const localChat = isPrivateRuntime(routed.situation)
        const messages = buildModelMessages({
          history: linkedThread
            ? threadHistory
            : history.filter((item) => item.id !== assistantId),
          context: { ...context, agentSlug, skillSlug },
          message: trimmed,
          imageData: image?.dataUrl,
          compact: localChat,
          thread: linkedThread,
        })
        if (!linkedThread && wantsCodeTask(trimmed)) {
          writeEvent(res, { type: 'tool', name: 'run_code_task', status: 'start', detail: 'Calling run_code_task' })
          const coded = await runCodeTask(trimmed)
          const report = coded.ok
            ? String(coded.report || '')
            : String(coded.error || 'OpenHands is not connected.')
          mcpNotes.push(`run_code_task returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: 'run_code_task', status: coded.ok ? 'done' : 'error', detail: report.slice(0, 240) })
          const codeNote = [
            '',
            'OpenHands already ran for this code task. Answer from this result.',
            'If the result says OpenHands is disconnected, say so.',
            'Do not say OpenHands is disconnected when this result contains a proposed fix.',
            'Do not invent a code change that is not in this result.',
            report.slice(0, 8000) || 'OpenHands returned no report.',
          ].join('\n')
          messages[0].content += codeNote
          const last = messages[messages.length - 1]
          if (last?.role === 'user' && typeof last.content === 'string') last.content += codeNote
        }
        if (!linkedThread && wantsBrowserTask(trimmed)) {
          writeEvent(res, { type: 'tool', name: 'browse_website', status: 'start', detail: 'Calling browse_website' })
          const browsed = await browseWebsite(trimmed)
          const report = browsed.ok
            ? String(browsed.report || '')
            : String(browsed.error || 'Browser Use is not connected.')
          mcpNotes.push(`browse_website returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: 'browse_website', status: browsed.ok ? 'done' : 'error', detail: report.slice(0, 240) })
          const browserNote = [
            '',
            'Browser Use already ran for this website task. Answer from this result.',
            'If the result says the site is not allowed or Browser Use is disconnected, say so.',
            'Do not say Browser Use is disconnected when this result contains page text.',
            'Do not invent page text that is not in this result.',
            report.slice(0, 8000) || 'Browser Use returned no page text.',
          ].join('\n')
          messages[0].content += browserNote
          const last = messages[messages.length - 1]
          if (last?.role === 'user' && typeof last.content === 'string') last.content += browserNote
        }
        if (!linkedThread && wantsWebResearch(trimmed) && !wantsBrowserTask(trimmed) && !wantsCodeTask(trimmed)) {
          writeEvent(res, { type: 'tool', name: 'research_topic', status: 'start', detail: 'Calling research_topic' })
          const researched = await researchTopic(trimmed)
          const report = researched.ok
            ? String(researched.report || '')
            : String(researched.error || 'GPT Researcher is not connected.')
          mcpNotes.push(`research_topic returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: 'research_topic', status: researched.ok ? 'done' : 'error', detail: report.slice(0, 240) })
          messages[0].content += [
            '',
            'GPT Researcher already ran for this web question. Answer from this result.',
            'If the result contains sources, cite them. Prefer the newest dated figures.',
            'Do not say GPT Researcher is disconnected when this result contains a report.',
            report.slice(0, 8000) || 'GPT Researcher returned no report.',
          ].join('\n')
        }
        if (!linkedThread && wantsHarness(trimmed)) {
          writeEvent(res, { type: 'tool', name: 'main_agent', status: 'start', detail: 'Calling main_agent' })
          const asked = await askHarness(trimmed, convoId, 'desktop')
          const report = asked.status === 200
            ? String(asked.body?.response || '')
            : String(asked.body?.error || 'The PBMP main agent is not connected.')
          mcpNotes.push(`main_agent returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: 'main_agent', status: asked.status === 200 ? 'done' : 'error', detail: report.slice(0, 240) })
          const harnessNote = [
            '',
            'The PBMP Main Agent already ran for this question. Answer from this result.',
            'If a booking or invoice needs approval, ask the customer to reply Approve booking or Reject booking.',
            'Do not present demonstration travel or booking results as live availability.',
            report.slice(0, 8000) || 'The main agent returned no reply.',
          ].join('\n')
          messages[0].content += harnessNote
          const last = messages[messages.length - 1]
          if (last?.role === 'user' && typeof last.content === 'string') last.content += harnessNote
        }
        if (!linkedThread && wantsPatternAgent(trimmed) && !wantsBrowserTask(trimmed) && !wantsCodeTask(trimmed) && !wantsWebResearch(trimmed) && !wantsHarness(trimmed)) {
          const toolName = patternToolName(trimmed)
          writeEvent(res, { type: 'tool', name: toolName, status: 'start', detail: `Calling ${toolName}` })
          let report = ''
          let ok = false
          try {
            const result = await runPatternAgent(trimmed)
            report = patternReportText(result)
            ok = !result?.error
          } catch (error) {
            report = error.message || 'The pattern agent could not read the stored records.'
          }
          mcpNotes.push(`${toolName} returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: toolName, status: ok ? 'done' : 'error', detail: report.slice(0, 240) })
          const patternNote = [
            '',
            'A PBMP pattern agent already ran for this question. Answer from this stored result.',
            'Do not invent a lead, deal, ticket, or stock figure that is not in this result.',
            'Do not send email, close a ticket, or place a purchase order.',
            report.slice(0, 8000) || 'The pattern agent returned no stored result.',
          ].join('\n')
          messages[0].content += patternNote
          const last = messages[messages.length - 1]
          if (last?.role === 'user' && typeof last.content === 'string') last.content += patternNote
        }
        if (!linkedThread && wantsStoredKnowledge(trimmed)) {
          writeEvent(res, { type: 'tool', name: 'search_knowledge', status: 'start', detail: 'Calling search_knowledge' })
          const found = await searchKnowledge(trimmed, 5)
          const report = JSON.stringify(found)
          mcpNotes.push(`search_knowledge returned ${report.length} characters.`)
          writeEvent(res, { type: 'tool', name: 'search_knowledge', status: 'done', detail: report.slice(0, 240) })
          messages[0].content += [
            '',
            'Stored PBMP knowledge search already ran for this question. Answer from this result.',
            'Do not invent a policy or manual that is not in the result.',
            report.slice(0, 8000),
          ].join('\n')
        }
        if (mcpSession.tools.length && !localChat) {
          const catalogLines = (mcpSession.catalog || []).flatMap((item) => [
            item.resources.length ? `Resources on ${item.server}: ${item.resources.join(', ')}. Read one with the read_resource tool.` : '',
            item.prompts.length ? `Prompts on ${item.server}: ${item.prompts.join(', ')}.` : '',
          ]).filter(Boolean)
          messages[0].content += [
            '',
            'MCP tools are connected. Use a project id from list_projects. If a tool says the id was not found, stop and say so.',
            'get_sales is for actuals. It also returns the stored target, variance, shortfall, and achievement percent. Forecasts use get_sales_forecast.',
            'For a policy or product-manual question, call search_knowledge. Do not invent a policy that is not in that result.',
            'For a web research question, use the GPT Researcher result already attached to this turn. Call research_topic only when that result is missing. If GPT Researcher is not connected, say so. Do not invent web sources. Prefer the newest dated figures in that result.',
            'For a website visit, use the Browser Use result already attached to this turn. Call browse_website only when that result is missing. If Browser Use is not connected, say so. Do not invent page text.',
            'For a code or failed-test task, use the OpenHands result already attached to this turn. Call run_code_task only when that result is missing. If OpenHands is not connected, say so. Do not invent a code change.',
            'For SDR, lead qualification, deal stage history, ticket triage, or inventory planning, use the pattern-agent result already attached to this turn. Call run_sdr, qualify_leads, summarize_deal_stages, triage_tickets, or plan_inventory only when that result is missing. Do not invent stored records. Do not send email, update CRM, book a meeting, or place a purchase order.',
            'compare_sales_execution runs the approved sales-versus-target workload. run_execution still adds numbers.',
            'Write tools save a row only when confirmed is true. Ask the user first, then call again with confirmed true.',
            ...catalogLines,
          ].join('\n')
          let guard = 0
          while (guard < 6) {
            guard += 1
            const message = await completeOpenAi({
              messages,
              tools: mcpSession.tools,
              signal: req.signal,
              model: routed.alias,
            })
            const calls = Array.isArray(message.tool_calls) ? message.tool_calls : []
            if (!calls.length) {
              full = messageText(message.content)
              if (full) await streamText(res, full)
              break
            }
            messages.push({
              role: 'assistant',
              content: messageText(message.content),
              tool_calls: calls,
            })
            for (const call of calls) {
              const exposed = call.function?.name || 'tool'
              writeEvent(res, { type: 'tool', name: exposed, status: 'start', detail: `Calling ${exposed}` })
              let args = {}
              try {
                args = JSON.parse(call.function?.arguments || '{}')
              } catch {
                args = {}
              }
              let resultText = ''
              try {
                resultText = await mcpSession.call(exposed, args)
                mcpNotes.push(`${exposed} returned ${resultText.length} characters.`)
                writeEvent(res, { type: 'tool', name: exposed, status: 'done', detail: resultText.slice(0, 240) })
              } catch (error) {
                resultText = `Tool failed: ${error.message}`
                mcpNotes.push(`${exposed} failed: ${error.message}`)
                writeEvent(res, { type: 'tool', name: exposed, status: 'error', detail: error.message })
              }
              messages.push({ role: 'tool', tool_call_id: call.id, content: resultText.slice(0, 8000) })
            }
          }
          if (!full) {
            messages.push({ role: 'user', content: 'Answer the original question from the tool results. Do not call more tools.' })
            const message = await completeOpenAi({ messages, signal: req.signal, model: routed.alias })
            full = messageText(message.content)
            if (full) await streamText(res, full)
          }
          infoPath = buildInfoPath({ ...pathArgs, usedRemote: true, mcpNotes })
          writeEvent(res, { type: 'path', path: infoPath })
        } else {
          const body = await streamOpenAi({
            messages,
            signal: req.signal,
            model: routed.alias,
            timeoutMs: localChat ? 180000 : 120000,
          })
          const streamed = await readOpenAiStream(body, (piece) => {
            writeEvent(res, { type: 'delta', text: piece })
          })
          full = streamed.text
          try {
            await recordUsage(pool, 'chat-stream', routed.alias, streamed.usage)
          } catch (error) {
            console.error('OpenAI usage could not be recorded', error?.message || error)
          }
        }
      } else {
        modelFailed = Boolean(linkedThread)
        const connected = await activeMcpCount()
        const mcpNotes = connected
          ? [`${connected} MCP server${connected === 1 ? '' : 's'} connected. Tools stay idle until a model key is saved.`]
          : []
        infoPath = buildInfoPath({ ...pathArgs, usedRemote: false, mcpNotes })
        writeEvent(res, { type: 'path', path: infoPath })
        full = linkedThread
          ? `The ChatGPT thread "${linkedThread.title}" is still open. The configured model is not available, so send the prompt again after a chat model key is saved.`
          : localAssistantReply({
              message: trimmed,
              context: { ...context, agentSlug, skillSlug },
              imageName: image?.name,
              imageData: image?.dataUrl,
            })
        await streamText(res, full)
      }
    } catch (error) {
      modelFailed = true
      infoPath = buildInfoPath({ ...pathArgs, usedRemote: false, fallbackError: error.message })
      writeEvent(res, { type: 'path', path: infoPath })
      const fallback = linkedThread
        ? `The ChatGPT thread "${linkedThread.title}" is still open. Send the prompt again after the chat model is reachable.`
        : localAssistantReply({
            message: trimmed,
            context: { ...context, agentSlug, skillSlug },
            imageName: image?.name,
            imageData: image?.dataUrl,
          })
      const note = linkedThread
        ? `I could not reach the configured model (${error.message}). `
        : `I could not reach the configured model (${error.message}). Continuing with the canvas-aware assistant.\n\n`
      full = note + fallback
      await streamText(res, full)
    } finally {
      if (mcpSession) await mcpSession.close()
    }

    const supplied = linkedThread ? '' : runnableReply(trimmed)
    if (supplied && !runnablePieces(trimmed).every((item) => full.includes(item.body))) {
      const extra = `\n\n${supplied}`
      full += extra
      await streamText(res, extra)
    }

    await pool.query(
      `INSERT INTO ai_messages (id, conversation_id, role, text, trace_json) VALUES (?,?,?,?,?)`,
      [assistantId, convoId, 'assistant', full, JSON.stringify(infoPath)],
    )
    if (linkedThread && !modelFailed) {
      try {
        if (!replaceUserMessageId) {
          await saveChatGptThreadTurn(pool, { threadId: linkedThread.chatgptConversationId, role: 'user', text: trimmed })
        }
        await saveChatGptThreadTurn(pool, { threadId: linkedThread.chatgptConversationId, role: 'assistant', text: full })
      } catch (error) {
        console.error('ChatGPT thread turn could not be stored', error?.message || error)
      }
    }
    const artifacts = await insertArtifacts(convoId, assistantId, full)
    writeEvent(res, { type: 'done', conversationId: convoId, messageId: assistantId, artifacts, path: infoPath })
    res.end()
  })

  app.get('/api/ai/artifacts/:id', async (req, res) => {
    const artifact = await getArtifact(req.params.id)
    if (!artifact) return res.status(404).json({ error: 'Artifact not found' })
    res.json(artifact)
  })

  app.post('/api/ai/artifacts/:id/library', async (req, res) => {
    const artifact = await getArtifact(req.params.id)
    if (!artifact) return res.status(404).json({ error: 'Artifact not found' })
    const [existing] = await pool.query('SELECT * FROM ai_library WHERE artifact_id = ?', [artifact.id])
    if (existing[0]) {
      return res.json({ item: mapLibraryItem(existing[0]), artifact: { ...artifact, inLibrary: true } })
    }
    const id = randomUUID()
    await pool.query(
      `INSERT INTO ai_library (id, artifact_id, kind, title, body) VALUES (?,?,?,?,?)`,
      [id, artifact.id, artifact.kind, artifact.title, artifact.body],
    )
    const [rows] = await pool.query('SELECT * FROM ai_library WHERE id = ?', [id])
    res.status(201).json({ item: mapLibraryItem(rows[0]), artifact: { ...artifact, inLibrary: true } })
  })

  app.post('/api/ai/artifacts/:id/save', async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM ai_artifacts WHERE id = ?', [req.params.id])
    if (!rows[0]) return res.status(404).json({ error: 'Artifact not found' })
    const artifact = rows[0]
    const { menuItemId, viewKind = 'doc' } = req.body || {}
    const [sortRows] = await pool.query(
      'SELECT COALESCE(MAX(sort_order), 0) AS sort FROM content_items WHERE menu_item_id <=> ? AND view_kind = ?',
      [menuItemId || null, viewKind],
    )
    const [result] = await pool.query(
      `INSERT INTO content_items
        (menu_item_id, view_kind, block_type, title, subtitle, body, value_text, extra_json, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        menuItemId || null,
        viewKind,
        'ai_artifact',
        artifact.title,
        'Saved from conversation',
        artifact.body,
        artifact.kind,
        JSON.stringify({ kind: artifact.kind, artifactId: artifact.id }),
        Number(sortRows[0].sort) + 1,
      ],
    )
    await pool.query('UPDATE ai_artifacts SET saved_content_id = ? WHERE id = ?', [result.insertId, artifact.id])
    const [saved] = await pool.query('SELECT * FROM content_items WHERE id = ?', [result.insertId])
    const savedArtifact = await getArtifact(artifact.id)
    res.status(201).json({
      artifact: savedArtifact,
      content: { ...saved[0] },
    })
  })

  app.delete('/api/ai/canvas-artifacts/:contentId', async (req, res) => {
    const contentId = Number(req.params.contentId)
    if (!contentId) return res.status(400).json({ error: 'contentId is required' })
    const [rows] = await pool.query('SELECT id FROM content_items WHERE id = ? AND block_type = ?', [
      contentId,
      'ai_artifact',
    ])
    if (!rows[0]) return res.status(404).json({ error: 'Saved artifact not found' })
    await pool.query('UPDATE ai_artifacts SET saved_content_id = NULL WHERE saved_content_id = ?', [contentId])
    await pool.query('DELETE FROM content_items WHERE id = ? AND block_type = ?', [contentId, 'ai_artifact'])
    res.json({ ok: true, contentId })
  })

  return { resumeWhatsAppJobs, sendDueWhatsAppBackups }
}
