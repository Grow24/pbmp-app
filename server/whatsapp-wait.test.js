import assert from 'node:assert/strict'
import test from 'node:test'
import { readWhatsAppApiCall } from './whatsapp-api-call.js'
import {
  materialImages,
  materialText,
  mergeWaitMaterialIntoApiCall,
  readWhatsAppWaitKeyword,
  whatsAppWaitStartReply,
} from './whatsapp-wait.js'

test('Wait and Send are exact WhatsApp keywords', () => {
  assert.equal(readWhatsAppWaitKeyword('Wait'), 'wait')
  assert.equal(readWhatsAppWaitKeyword(' send. '), 'send')
  assert.equal(readWhatsAppWaitKeyword('please wait'), '')
  assert.equal(readWhatsAppWaitKeyword('send video'), '')
  assert.match(whatsAppWaitStartReply(), /Waiting/)
})

test('waiting material keeps text, video notes, and images', () => {
  const materials = [
    { kind: 'text', text: 'Check this invoice' },
    { kind: 'video', text: 'Heard from video: the total is 40' },
    { kind: 'image', text: 'receipt', imageData: 'data:image/jpeg;base64,abc' },
  ]
  assert.match(materialText(materials), /1\. Text: Check this invoice/)
  assert.match(materialText(materials), /2\. Video: Heard from video: the total is 40/)
  assert.deepEqual(materialImages(materials), ['data:image/jpeg;base64,abc'])
})

test('Send adds waiting material to a chat API call', () => {
  const call = readWhatsAppApiCall('OpenAI v1/chat/completions {} {choices}')
  const merged = mergeWaitMaterialIntoApiCall(call, [
    { kind: 'text', text: 'Summarize this' },
    { kind: 'image', text: 'photo', imageData: 'data:image/png;base64,abc' },
  ], 'gpt-4o-mini')
  assert.equal(merged.input.method, 'POST')
  assert.equal(merged.input.model, 'gpt-4o-mini')
  assert.equal(merged.input.messages[0].role, 'user')
  assert.equal(merged.input.messages[0].content[0].text, '1. Text: Summarize this\n2. Image: photo')
  assert.equal(merged.input.messages[0].content[1].image_url.url, 'data:image/png;base64,abc')
})

test('a billing GET is left unchanged when material is waiting', () => {
  const call = readWhatsAppApiCall('OpenAI billing/Credit_grants {} {credit_summary}')
  const merged = mergeWaitMaterialIntoApiCall(call, [{ kind: 'text', text: 'hello' }])
  assert.deepEqual(merged.input, {})
})
