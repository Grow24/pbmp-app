import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chatgptAssetId,
  plainChatGptText,
  readableChatGptText,
  sniffImageMime,
  splitChatGptVisualBlocks,
} from './chatgpt-visual.js'

const cards = `
## 1. The three broad purposes of AI APIs

<box border radius="xl" padding={3} gap={3}>
  <box background="surface-secondary" radius="lg" padding={3} gap={1} align="center">
    <title size="lg">AI Provider API Ecosystem</title>
    <text color="secondary" size="xs" textAlign="center">A common framework for comparing different providers</text>
  </box>
  <grid columns={3} gap={2}>
    <grid-item>
      <box background="rgba(37,99,235,0.07)" radius="lg">
        <text weight="medium">A. Perform AI Work</text>
        <text size="xs">Understand, reason, generate, research</text>
      </box>
    </grid-item>
    <grid-item>
      <box background="rgba(16,185,129,0.07)" radius="lg">
        <text weight="medium">B. Deliver AI Work</text>
        <text size="xs">Converse, use tools, execute workflows</text>
      </box>
    </grid-item>
    <grid-item>
      <box background="rgba(147,51,234,0.07)" radius="lg">
        <text weight="medium">C. Manage AI Services</text>
        <text size="xs">Configure, test, operate, administer</text>
      </box>
    </grid-item>
  </grid>
</box>
`

const table = `
## 2. The ten principal API families

| API family | What it enables | Example use case |
|---|---|---|
| **A1. Intelligence & Reasoning** | Understand instructions, reason, analyze. | PBMP receives "Create a sales plan for 2027". |
| **A2. Multimodal Understanding** | Interpret existing images, speech, video and documents. | A customer uploads an insurance policy PDF. |
`

test('asset pointers become ChatGPT file ids', () => {
  assert.equal(chatgptAssetId('sediment://file_0000000052e4821187dff9d8dd76d08a'), 'file_0000000052e4821187dff9d8dd76d08a')
})

test('canvas cards keep the ecosystem title and three purposes', () => {
  const blocks = splitChatGptVisualBlocks(cards)
  const visual = blocks.find((block) => block.type === 'cards')
  assert.equal(visual.title, 'AI Provider API Ecosystem')
  assert.equal(visual.items.length, 3)
  assert.equal(visual.items[0].title, 'A. Perform AI Work')
  assert.match(plainChatGptText(cards), /A\. Perform AI Work/)
})

test('markdown tables keep the API family columns', () => {
  const blocks = splitChatGptVisualBlocks(table)
  const visual = blocks.find((block) => block.type === 'table')
  assert.deepEqual(visual.headers, ['API family', 'What it enables', 'Example use case'])
  assert.equal(visual.rows[0][0], 'A1. Intelligence & Reasoning')
  assert.equal(visual.rows.length, 2)
})

const ownership = `
<table size="lg">There are two different ownership arrangements</table>
<grid columns={2} gap={2}>
  <box gap={2}>
    <box background="surface-secondary" radius="md" padding={2} align="center">
      <icon name="building-2" size="xl"/>
      <text weight="medium" size="sm">Rented through Zeabur</text>
    </box>
    <text size="sm">You control the provider account and billing.</text>
    <text size="sm" weight="medium">Cannot simply cancel Zeabur and assume the machine remains yours.</text>
  </box>
  <box gap={2}>
    <box background="surface-secondary" radius="md" padding={2} align="center">
      <icon name="server" size="xl"/>
      <text weight="medium" size="sm">Owned in your Hetzner account</text>
    </box>
    <text size="sm">You control the provider subscription, billing, credentials.</text>
    <text size="sm" weight="medium">Can operate independently of Zeabur.</text>
  </box>
</grid>
`

test('ownership cards become a readable two-column table', () => {
  const blocks = splitChatGptVisualBlocks(ownership)
  const cards = blocks.find((block) => block.type === 'cards')
  assert.equal(cards.items.length, 2)
  assert.equal(cards.items[0].title, 'Rented through Zeabur')
  assert.equal(cards.items[1].title, 'Owned in your Hetzner account')
  const readable = readableChatGptText(ownership)
  assert.equal(readable.includes('<grid'), false)
  assert.equal(readable.includes('<box'), false)
  assert.match(readable, /Rented through Zeabur/)
  assert.match(readable, /Owned in your Hetzner account/)
  assert.match(readable, /\| --- \| --- \|/)
})

test('canvas widgets keep names, links, and chart rows', () => {
  const source = `
<Entity category="software" value="Coolify" disambig="Self-hosted application deployment platform"/>
<Link url="https://coolify.io" title="coolify.io"/>
<checkbox defaultChecked={false} lineThrough={false}>Keep the current server through migration</checkbox>
<Chart content={{"chartType":"bar","meta":{"title":"Estimated annual cost (USD)"},"xKey":"plan","series":[{"dataKey":"cost","label":"Annual cost"}],"data":[{"plan":"Hetzner CX33","cost":126}]}}/>
`
  const readable = readableChatGptText(source)
  assert.match(readable, /Coolify/)
  assert.match(readable, /coolify\.io/)
  assert.match(readable, /Keep the current server through migration/)
  assert.match(readable, /Estimated annual cost/)
  assert.match(readable, /Hetzner CX33/)
  assert.equal(/<\/?[A-Za-z]/.test(readable), false)
})

test('webp screenshots are recognised', () => {
  const webp = Buffer.from('RIFF....WEBP', 'ascii')
  assert.equal(sniffImageMime(webp), 'image/webp')
})
