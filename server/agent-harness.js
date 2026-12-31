/** Route travel, booking, invoice, and support questions to the Deep Agents harness. */

import { askAgent, askHarness } from './agent-client.js'

const HARNESS_HINTS = [
  'holiday',
  'travel',
  'trip',
  'itinerary',
  'flight',
  'hotel',
  'goa',
  'book me',
  'booking',
  'invoice',
  'tally',
  'accounting',
  'customer service',
  'support agent',
  'main agent',
  'deep agent',
]

export function readHarnessDecision(message) {
  const text = String(message || '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (['approve booking', 'approve invoice', 'yes book', 'haan book karo', 'book it'].includes(text)) return 'approve'
  if (['reject booking', 'reject invoice', 'do not book', 'mat book karo'].includes(text)) return 'reject'
  return ''
}

export function wantsHarness(message) {
  const text = String(message || '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!text) return false
  if (readHarnessDecision(text)) return true
  return HARNESS_HINTS.some((hint) => text.includes(hint))
}

export async function askChannelAgent(message, threadId, userId, env = process.env, fetchImpl = fetch) {
  if (wantsHarness(message)) return askHarness(message, threadId, userId, env, fetchImpl)
  return askAgent(message, threadId, userId, env, fetchImpl)
}
