#!/usr/bin/env node
/** Local pickup: WhatsApp Chat Exporter reads the Syncthing folder and stores the chat in MySQL. */

import { pool } from '../server/db.js'
import {
  backupFolderPath,
  importLocalWhatsAppBackups,
} from '../server/whatsapp-chat-export.js'

const watch = process.argv.includes('--watch')
const folderArg = process.argv.find((arg) => arg.startsWith('--folder='))
const folder = backupFolderPath(folderArg ? folderArg.slice('--folder='.length) : '')

function report(results) {
  if (!results.length) {
    console.log(`No whatsapp-history text files in ${folder}`)
    return
  }
  for (const row of results) {
    if (row.skipped) {
      console.log(`Already stored ${row.file}: ${row.messageCount} messages`)
    } else {
      console.log(`Stored ${row.file}: ${row.messageCount} messages in MySQL`)
    }
  }
}

async function runOnce() {
  const results = await importLocalWhatsAppBackups(pool, folder)
  report(results)
}

try {
  await runOnce()
  if (watch) {
    console.log(`Watching ${folder} for new WhatsApp history files`)
    setInterval(() => {
      runOnce().catch((error) => {
        console.error(error.message || 'WhatsApp chat import failed')
      })
    }, 5000)
  } else {
    await pool.end()
  }
} catch (error) {
  console.error(error.message || 'WhatsApp chat import failed')
  await pool.end().catch(() => {})
  process.exit(1)
}
