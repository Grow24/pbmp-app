import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commonOpenAiAccount,
  imageDataUrl,
  readGeneratedImagePrompt,
  readOpenAiConnect,
  wantsGeneratedImage,
  wantsOpenAiDisconnect,
} from './whatsapp-openai.js'

test('the WhatsApp connect phrase names the common ChatGPT account', () => {
  const env = {}
  assert.equal(commonOpenAiAccount(env), 'grow24.ai.collaboration@gmail.com')
  const opened = readOpenAiConnect('Connect to OpenAI (grow24.ai.collaboration@gmail.com)', env)
  assert.equal(opened.matched, true)
  assert.equal(opened.email, 'grow24.ai.collaboration@gmail.com')
  assert.equal(readOpenAiConnect('connect to openai (other@example.com)', env).matched, false)
  assert.equal(readOpenAiConnect('Connect to OpenAI', env), null)
  assert.equal(readOpenAiConnect('list projects', env), null)
})

test('disconnect closes the ChatGPT pipe by phrase only', () => {
  assert.equal(wantsOpenAiDisconnect('Disconnect from OpenAI'), true)
  assert.equal(wantsOpenAiDisconnect('disconnect from openai'), true)
  assert.equal(wantsOpenAiDisconnect('Connect to OpenAI (grow24.ai.collaboration@gmail.com)'), false)
})

test('image generation requests and ChatGPT image markers are read without inventing a prompt', () => {
  assert.equal(wantsGeneratedImage('generate an image of a blue house'), true)
  assert.equal(wantsGeneratedImage('photo banao of a site office'), true)
  assert.equal(wantsGeneratedImage('what is in this image'), false)
  assert.equal(wantsGeneratedImage('list projects'), false)
  assert.equal(readGeneratedImagePrompt('GENERATE_IMAGE: a red bicycle on a road'), 'a red bicycle on a road')
  assert.equal(readGeneratedImagePrompt('Here is a description of the photo.'), '')
  assert.equal(imageDataUrl(Buffer.from([1, 2, 3]), 'image/png').startsWith('data:image/png;base64,'), true)
})
