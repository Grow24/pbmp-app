import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commonOpenAiAccount,
  imageDataUrl,
  chatGptPacketText,
  readChatGptContent,
  readChatGptPacket,
  readGeneratedImagePrompt,
  readOpenAiConnect,
  splitChatGptText,
  wantsGeneratedImage,
  wantsOpenAiDisconnect,
  withRequestedImage,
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

test('a ChatGPT packet keeps text and images in the order they were written', () => {
  const packet = readChatGptPacket([
    'Here is the first note.',
    'GENERATE_IMAGE: a blue house at dusk',
    'The house faces the road.',
    'GENERATE_IMAGE: the same house floor plan',
    'That is the full packet.',
  ].join('\n'))
  assert.deepEqual(packet.map((part) => part.type), ['text', 'image', 'text', 'image', 'text'])
  assert.equal(packet[0].text, 'Here is the first note.')
  assert.equal(packet[1].prompt, 'a blue house at dusk')
  assert.equal(packet[2].text, 'The house faces the road.')
  assert.equal(packet[3].prompt, 'the same house floor plan')
  assert.equal(packet[4].text, 'That is the full packet.')
  assert.match(chatGptPacketText(packet), /Here is the first note\.\nGENERATE_IMAGE: a blue house at dusk/)
})

test('ChatGPT content parts keep an image between two text parts', () => {
  const packet = readChatGptContent([
    { type: 'text', text: 'Before the picture.' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } },
    { type: 'text', text: 'After the picture.' },
  ])
  assert.deepEqual(packet.map((part) => part.type), ['text', 'image', 'text'])
  assert.equal(packet[0].text, 'Before the picture.')
  assert.deepEqual([...packet[1].bytes], [1, 2, 3])
  assert.equal(packet[2].text, 'After the picture.')
})

test('an image request keeps ChatGPT text and adds the image after that text', () => {
  const packet = withRequestedImage(readChatGptPacket('The house is blue and small.'), 'generate an image of a blue house')
  assert.deepEqual(packet.map((part) => part.type), ['text', 'image'])
  assert.equal(packet[0].text, 'The house is blue and small.')
  assert.equal(packet[1].prompt, 'generate an image of a blue house')
  const already = withRequestedImage(readChatGptPacket('GENERATE_IMAGE: a blue house'), 'generate an image of a blue house')
  assert.equal(already.length, 1)
  assert.equal(already[0].type, 'image')
  assert.deepEqual(splitChatGptText('short reply'), ['short reply'])
})
