import dns from 'node:dns'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

// Docker advertises IPv6 first. MySQL accounts for '%' do not match an IPv6 client.
dns.setDefaultResultOrder('ipv4first')
dotenv.config()

function envFirst(...keys) {
  for (const key of keys) {
    const value = process.env[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return undefined
}

export const dbConfig = {
  host: envFirst('DB_HOST', 'MYSQL_HOST') || '127.0.0.1',
  port: Number(envFirst('DB_PORT', 'MYSQL_PORT') || 3306),
  user: envFirst('DB_USER', 'MYSQL_USERNAME', 'MYSQL_USER') || 'pbmp',
  password: envFirst('DB_PASSWORD', 'MYSQL_PASSWORD') || 'pbmp',
  database: envFirst('DB_NAME', 'MYSQL_DATABASE') || 'pbmp_workbench',
}

export const pool = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
})

export async function waitForDb(tries = 120) {
  let lastError
  for (let i = 0; i < tries; i += 1) {
    try {
      await pool.query('SELECT 1')
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  throw lastError
}

export async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value TEXT NOT NULL,
      group_name VARCHAR(32) NOT NULL DEFAULT 'general',
      label VARCHAR(120) NOT NULL,
      input_type VARCHAR(20) NOT NULL DEFAULT 'text',
      sort_order INT NOT NULL DEFAULT 0
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS menu_sections (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      label VARCHAR(120) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS menu_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      section_id INT NOT NULL,
      parent_id INT NULL,
      label VARCHAR(120) NOT NULL,
      icon VARCHAR(40) NOT NULL DEFAULT 'dashboard',
      sort_order INT NOT NULL DEFAULT 0,
      canvas_title VARCHAR(180) NULL,
      canvas_eyebrow VARCHAR(180) NULL,
      canvas_description TEXT NULL,
      external_url VARCHAR(500) NULL,
      FOREIGN KEY (section_id) REFERENCES menu_sections(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES menu_items(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS canvas_tabs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL,
      menu_item_id INT NOT NULL,
      label VARCHAR(120) NOT NULL,
      view_kind VARCHAR(32) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      UNIQUE KEY uniq_tab (menu_item_id, slug),
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS canvas_subtabs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL,
      tab_id INT NOT NULL,
      label VARCHAR(120) NOT NULL,
      view_kind VARCHAR(32) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      UNIQUE KEY uniq_sub (tab_id, slug),
      FOREIGN KEY (tab_id) REFERENCES canvas_tabs(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS content_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      menu_item_id INT NULL,
      view_kind VARCHAR(32) NOT NULL,
      block_type VARCHAR(32) NOT NULL,
      title VARCHAR(255) NULL,
      subtitle VARCHAR(255) NULL,
      body TEXT NULL,
      value_text VARCHAR(255) NULL,
      extra_json JSON NULL,
      sort_order INT NOT NULL DEFAULT 0,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS saved_filters (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      description TEXT NULL,
      scope VARCHAR(20) NOT NULL DEFAULT 'global',
      group_key VARCHAR(64) NULL,
      page_keys JSON NULL,
      combinator VARCHAR(8) NOT NULL DEFAULT 'and',
      conditions_json JSON NOT NULL,
      is_active TINYINT NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0
    )
  `)

  const [urlCol] = await pool.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'menu_items' AND COLUMN_NAME = 'external_url'`,
  )
  if (!urlCol[0].count) {
    await pool.query('ALTER TABLE menu_items ADD COLUMN external_url VARCHAR(500) NULL')
  }

  const [bodyCol] = await pool.query(
    `SELECT DATA_TYPE AS type FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'content_items' AND COLUMN_NAME = 'body'`,
  )
  if (bodyCol[0] && String(bodyCol[0].type).toLowerCase() === 'text') {
    await pool.query('ALTER TABLE content_items MODIFY body MEDIUMTEXT')
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_projects (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(80) NOT NULL UNIQUE,
      name VARCHAR(180) NOT NULL,
      kind VARCHAR(32) NOT NULL DEFAULT 'canvas',
      menu_item_id INT NULL,
      description TEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE SET NULL
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_conversations (
      id CHAR(36) PRIMARY KEY,
      project_id INT NOT NULL,
      canvas_slug VARCHAR(64) NOT NULL DEFAULT '',
      title VARCHAR(255) NOT NULL DEFAULT 'New conversation',
      archived TINYINT NOT NULL DEFAULT 0,
      pinned TINYINT NOT NULL DEFAULT 0,
      temporary TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES ai_projects(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      public_id CHAR(36) NOT NULL,
      wa_message_id VARCHAR(128) NULL,
      sender VARCHAR(80) NOT NULL,
      direction VARCHAR(8) NOT NULL,
      text MEDIUMTEXT NOT NULL,
      sent TINYINT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_whatsapp_sender_id (sender, id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_openai_pipes (
      sender VARCHAR(80) PRIMARY KEY,
      account VARCHAR(180) NOT NULL,
      connected_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_named_threads (
      sender VARCHAR(80) NOT NULL,
      name_key VARCHAR(120) NOT NULL,
      name VARCHAR(120) NOT NULL,
      prompt MEDIUMTEXT NOT NULL,
      source VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (sender, name_key)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_named_thread_messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      name_key VARCHAR(120) NOT NULL,
      role VARCHAR(16) NOT NULL,
      text MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_whatsapp_named_thread (sender, name_key, id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_active_threads (
      sender VARCHAR(80) PRIMARY KEY,
      name_key VARCHAR(120) NOT NULL,
      loaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chatgpt_imported_conversations (
      conversation_id VARCHAR(80) PRIMARY KEY,
      title VARCHAR(240) NOT NULL,
      title_key VARCHAR(240) NOT NULL,
      updated_at_unix DOUBLE NULL,
      imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_chatgpt_imported_title (title_key)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chatgpt_imported_messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      conversation_id VARCHAR(80) NOT NULL,
      role VARCHAR(16) NOT NULL,
      text MEDIUMTEXT NOT NULL,
      parts_json MEDIUMTEXT NULL,
      INDEX idx_chatgpt_imported_messages (conversation_id, id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_outbound_receipts (
      wa_message_id VARCHAR(128) PRIMARY KEY,
      recipient VARCHAR(80) NOT NULL,
      reply_text MEDIUMTEXT NOT NULL,
      status VARCHAR(24) NOT NULL DEFAULT 'accepted',
      error_code INT NULL,
      retries INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_inbound_jobs (
      wa_message_id VARCHAR(128) PRIMARY KEY,
      item_json MEDIUMTEXT NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending',
      reply_text MEDIUMTEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS openai_usage_events (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      source VARCHAR(40) NOT NULL,
      model VARCHAR(80) NOT NULL DEFAULT '',
      prompt_tokens INT NOT NULL DEFAULT 0,
      completion_tokens INT NOT NULL DEFAULT 0,
      total_tokens INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_openai_usage_created (created_at)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_history_backups (
      sender VARCHAR(80) PRIMARY KEY,
      auto_backup TINYINT NOT NULL DEFAULT 0,
      last_sent_at TIMESTAMP NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_chat_exports (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      source_file VARCHAR(255) NOT NULL,
      source_sha256 CHAR(64) NOT NULL,
      phone VARCHAR(40) NOT NULL DEFAULT '',
      message_count INT NOT NULL DEFAULT 0,
      exporter_version VARCHAR(32) NOT NULL DEFAULT '',
      imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_whatsapp_chat_export_sha (source_sha256)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_chat_export_messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      export_id BIGINT NOT NULL,
      line_no INT NOT NULL,
      sent_at DATETIME NULL,
      sender VARCHAR(40) NOT NULL,
      from_me TINYINT NOT NULL DEFAULT 0,
      body MEDIUMTEXT NOT NULL,
      UNIQUE KEY uniq_whatsapp_chat_export_line (export_id, line_no),
      CONSTRAINT fk_whatsapp_chat_export_messages
        FOREIGN KEY (export_id) REFERENCES whatsapp_chat_exports(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_locations (
      sender VARCHAR(80) PRIMARY KEY,
      latitude DECIMAL(10,7) NOT NULL,
      longitude DECIMAL(10,7) NOT NULL,
      name VARCHAR(180) NOT NULL DEFAULT '',
      address VARCHAR(240) NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_messages (
      id CHAR(36) PRIMARY KEY,
      conversation_id CHAR(36) NOT NULL,
      role VARCHAR(16) NOT NULL,
      text MEDIUMTEXT NOT NULL,
      image_name VARCHAR(255) NULL,
      image_data MEDIUMTEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_artifacts (
      id CHAR(36) PRIMARY KEY,
      conversation_id CHAR(36) NOT NULL,
      message_id CHAR(36) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      title VARCHAR(255) NOT NULL,
      body MEDIUMTEXT NOT NULL,
      saved_content_id INT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_library (
      id CHAR(36) PRIMARY KEY,
      artifact_id CHAR(36) NULL,
      kind VARCHAR(32) NOT NULL,
      title VARCHAR(255) NOT NULL,
      body MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_ai_library_artifact (artifact_id)
    )
  `)

  async function addColumn(table, column, definition) {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column],
    )
    if (!rows[0].count) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
    }
  }

  await addColumn('ai_conversations', 'tab_slug', "tab_slug VARCHAR(64) NOT NULL DEFAULT ''")
  await addColumn('ai_conversations', 'subtab_slug', "subtab_slug VARCHAR(64) NOT NULL DEFAULT ''")
  await addColumn('ai_conversations', 'agent_slug', "agent_slug VARCHAR(64) NOT NULL DEFAULT 'general'")
  await addColumn('ai_messages', 'trace_json', 'trace_json JSON NULL')
  await addColumn('whatsapp_inbound_jobs', 'reply_text', 'reply_text MEDIUMTEXT NULL')
  await addColumn('chatgpt_imported_messages', 'parts_json', 'parts_json MEDIUMTEXT NULL')
  await addColumn('ai_messages', 'images_json', 'images_json MEDIUMTEXT NULL')
  await addColumn('ai_messages', 'seq', 'seq BIGINT NOT NULL AUTO_INCREMENT UNIQUE')

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chatgpt_workbench_threads (
      chatgpt_conversation_id VARCHAR(80) PRIMARY KEY,
      workbench_conversation_id CHAR(36) NOT NULL,
      title VARCHAR(240) NOT NULL,
      opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_chatgpt_workbench_conversation (workbench_conversation_id)
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chatgpt_imported_assets (
      asset_id VARCHAR(80) PRIMARY KEY,
      mime VARCHAR(80) NOT NULL,
      filename VARCHAR(240) NOT NULL DEFAULT '',
      bytes LONGBLOB NOT NULL,
      imported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_skills (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      label VARCHAR(120) NOT NULL,
      hint VARCHAR(180) NOT NULL DEFAULT '',
      prompt TEXT NOT NULL,
      intent VARCHAR(32) NOT NULL DEFAULT 'ask',
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT NOT NULL DEFAULT 1
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_agents (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      role VARCHAR(180) NOT NULL DEFAULT '',
      use_when TEXT NULL,
      ask_text TEXT NULL,
      instruction TEXT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT NOT NULL DEFAULT 1
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_teammates (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(64) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      role VARCHAR(120) NOT NULL DEFAULT '',
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT NOT NULL DEFAULT 1
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_runtime_config (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value TEXT NOT NULL
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_api_config (
      sender VARCHAR(80) NOT NULL,
      scope VARCHAR(16) NOT NULL,
      provider VARCHAR(40) NOT NULL,
      api_name VARCHAR(180) NOT NULL,
      config_json MEDIUMTEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (sender, scope, provider, api_name)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_wait_sessions (
      sender VARCHAR(80) PRIMARY KEY,
      api_text TEXT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_wait_materials (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      body_text TEXT NULL,
      image_data MEDIUMTEXT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY sender_created (sender, id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_payments (
      reference_id VARCHAR(40) PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      amount_paise INT NOT NULL,
      payment_link_id VARCHAR(40) NULL,
      payment_link_url TEXT NULL,
      payment_id VARCHAR(40) NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'created',
      notified_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY sender_created (sender, created_at),
      KEY payment_link_id (payment_link_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_checkout_sessions (
      checkout_ref VARCHAR(64) PRIMARY KEY,
      sender VARCHAR(80) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'open',
      payment_id VARCHAR(40) NULL,
      amount_paise INT NULL,
      payer_name VARCHAR(80) NULL,
      paid_to VARCHAR(80) NULL,
      notified_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY sender_created (sender, created_at)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS zoho_deal_directory (
      record_id VARCHAR(32) PRIMARY KEY,
      deal_name VARCHAR(190) NOT NULL,
      name_key VARCHAR(190) NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_zoho_deal_name_key (name_key)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pbmp_execution_jobs (
      job_id VARCHAR(40) PRIMARY KEY,
      requester VARCHAR(80) NOT NULL,
      application VARCHAR(40) NOT NULL,
      workload VARCHAR(40) NOT NULL,
      mode VARCHAR(32) NOT NULL,
      strategy VARCHAR(32) NOT NULL,
      status VARCHAR(20) NOT NULL,
      record_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY created_at (created_at)
    )
  `)
}
