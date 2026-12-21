import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildWhatsAppHistoryBackup,
  readWhatsAppBackupCommand,
  whatsAppBackupCaption,
  whatsAppBackupTransferText,
} from './whatsapp-backup.js'

test('manual and auto backup phrases are read as whole commands', () => {
  assert.equal(readWhatsAppBackupCommand('backup'), 'manual')
  assert.equal(readWhatsAppBackupCommand('Backup history'), 'manual')
  assert.equal(readWhatsAppBackupCommand('auto backup on'), 'auto-on')
  assert.equal(readWhatsAppBackupCommand('auto backup off'), 'auto-off')
  assert.equal(readWhatsAppBackupCommand('backup to pc'), 'transfer')
  assert.equal(readWhatsAppBackupCommand('Syncthing'), 'transfer')
  assert.equal(readWhatsAppBackupCommand('store backup'), 'store')
  assert.equal(readWhatsAppBackupCommand('export to database'), 'store')
  assert.equal(readWhatsAppBackupCommand('list projects'), '')
  assert.equal(readWhatsAppBackupCommand('please explain backup systems'), '')
})

test('a history backup file keeps both sides of the chat in order', () => {
  const backup = buildWhatsAppHistoryBackup({
    sender: '919370481881',
    savedAt: new Date('2026-12-21T07:00:00.000Z'),
    messages: [
      { direction: 'in', text: 'list projects', createdAt: '2026-12-21T06:50:00.000Z' },
      { direction: 'out', text: 'Stored projects are ready.', createdAt: '2026-12-21T06:50:05.000Z' },
    ],
  })
  const text = backup.bytes.toString('utf8')
  assert.equal(backup.filename, 'whatsapp-history-2026-12-21.txt')
  assert.equal(backup.mime, 'text/plain')
  assert.match(text, /Phone: \+91 93704 81881/)
  assert.match(text, /You: list projects/)
  assert.match(text, /PBMP: Stored projects are ready\./)
  assert.match(text, /Syncthing folder PBMP-WhatsApp-Backup/)
  assert.ok(text.indexOf('You: list projects') < text.indexOf('PBMP: Stored projects are ready.'))
  assert.match(whatsAppBackupCaption('manual'), /Download this file on your phone/)
  assert.match(whatsAppBackupCaption('auto-on'), /Auto backup is on/)
  assert.match(text, /WhatsApp Chat Exporter reads that folder/)
  assert.match(whatsAppBackupTransferText(backup.filename), /Syncthing copies the file to the PC/)
  assert.match(whatsAppBackupTransferText(backup.filename), /WhatsApp Chat Exporter reads that folder/)
  assert.match(whatsAppBackupTransferText(backup.filename), /send store backup/)
  assert.match(whatsAppBackupTransferText(backup.filename), /whatsapp-history-2026-12-21\.txt/)
})
