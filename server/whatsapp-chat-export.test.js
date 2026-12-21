import assert from 'node:assert/strict'
import test from 'node:test'
import {
  convertBackupToExportedChat,
  isWhatsAppHistoryBackupName,
  messagesFromExporterJson,
  whatsAppChatExportReply,
} from './whatsapp-chat-export.js'

test('a PBMP backup becomes an exported chat WhatsApp Chat Exporter can read', () => {
  const converted = convertBackupToExportedChat([
    'PBMP WhatsApp history backup',
    'Phone: +91 90000 00000',
    'Saved: 21 Dec 2026, 05:54 pm IST',
    'Messages: 2',
    '',
    '[10 Dec 2026, 04:45 pm] You: Hello',
    '[10 Dec 2026, 04:51 pm] PBMP: Project ID: alpha',
    'Name: Project Alpha',
    '',
  ].join('\n'))
  assert.equal(converted.phone, '+91 90000 00000')
  assert.equal(converted.messageCount, 2)
  assert.equal(
    converted.text,
    '10/12/2026, 16:45 - You: Hello\n10/12/2026, 16:51 - PBMP: Project ID: alpha Name: Project Alpha\n',
  )
})

test('exporter JSON rows keep sender and message order', () => {
  const rows = messagesFromExporterJson({
    ExportedChat: {
      messages: {
        1: { from_me: false, timestamp: 1765365660, data: 'Welcome' },
        0: { from_me: true, timestamp: 1765365600, data: 'Hello' },
      },
    },
  })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].sender, 'You')
  assert.equal(rows[0].body, 'Hello')
  assert.equal(rows[1].sender, 'PBMP')
  assert.equal(rows[1].fromMe, false)
})

test('a stored export reply names the message count', () => {
  assert.equal(isWhatsAppHistoryBackupName('whatsapp-history-2026-12-21-1.txt'), true)
  assert.equal(isWhatsAppHistoryBackupName('notes.txt'), false)
  assert.match(whatsAppChatExportReply({ messageCount: 760 }), /stored 760 messages in the database/)
  assert.match(whatsAppChatExportReply({ skipped: true, messageCount: 760 }), /already stored/)
})
