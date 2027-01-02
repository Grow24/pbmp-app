# PBMP Workbench

React workbench plus admin panel. Menus, tabs, and page content load from MySQL. Express serves `/api` and the built frontend from the same service.

- Workbench: `/`
- Admin / config: `/admin`
- Health: `/api/health`

## Local

```bash
cp .env.example .env
# set DB_* to your MySQL
npm install
npm run dev
```

Workbench: http://localhost:5173  
Admin: http://localhost:5173/admin  
API: http://localhost:5174/api/health

## GitHub

Repo: https://github.com/Grow24/pbmp-app

1. Push this project to the `main` branch (do not commit `.env`).
2. In GitHub org **Grow24** → **Settings** → **Third-party Access** / **GitHub Apps**, allow **Zeabur** to read `pbmp-app`.
3. No GitHub Actions are required. Zeabur builds from GitHub on each push to `main`.
4. Keep secrets only in Zeabur Variables, never in the repo.

## Zeabur (dynamic MySQL must work)

Use **one Zeabur project** with **two services**: MySQL + Node. Do not deploy this repo as a static Vite site.

### 1. Create project

1. Open [Zeabur Dashboard](https://dash.zeabur.com).
2. Create a project (example name: `pbmp-app`).
3. Pick a region close to users.

### 2. Add MySQL

1. **Add Service** → **Marketplace** / **Prebuilt** → **MySQL**.
2. Wait until it is running.
3. Note that Zeabur exposes these to other services in the same project:
   - `MYSQL_HOST`
   - `MYSQL_PORT`
   - `MYSQL_USERNAME`
   - `MYSQL_PASSWORD`
   - `MYSQL_DATABASE`

Do not rename the MySQL service variables. First boot of the Node app creates tables and seeds demo content if the database is empty.

### 3. Add the GitHub app (Node)

1. **Add Service** → **Git** → GitHub → `Grow24/pbmp-app` → branch `main`.
2. Root directory: `/` (repo root).
3. Dedicated Zeabur (Hetzner) often keeps its **own Dockerfile** in Settings. After a Dockerfile change, open the Node service → **Settings** → Dockerfile → **Load from GitHub**, save, then Redeploy. Leave **Startup Command** empty.
4. Do **not** set `ZBPACK_OUTPUT_DIR` or `output_dir=dist`. That would host only HTML and `/api` would stop working.

### 4. Variables on the **Node** service

In the Node service **Variables** tab, add:

```env
DB_HOST=${MYSQL_HOST}
DB_PORT=${MYSQL_PORT}
DB_USER=${MYSQL_USERNAME}
DB_PASSWORD=${MYSQL_PASSWORD}
DB_NAME=${MYSQL_DATABASE}
NODE_ENV=production
AI_BASE_URL=https://api.openai.com/v1
AI_API_KEY=
AI_MODEL=gpt-4o-mini
```

Human AI chat works without `AI_API_KEY` (canvas-aware local assistant). To use OpenAI, OpenRouter, or an OpenAI-compatible LibreChat endpoint, set `AI_API_KEY` and point `AI_BASE_URL` at that `/v1` URL. If LibreChat is another service in the same Zeabur project, you can use its private host instead of a public URL.

Rules:

- Create `DB_*` on the Node service. Do **not** create `MYSQL_*` on the Node service; those come from MySQL and would be overwritten.
- `PORT` is injected by Zeabur. Do not hardcode `5173` or `5174`.
- Keep `NODE_ENV=production` on the Node service. The Dockerfile installs build tools even when that variable is present.
- Redeploy after saving variables.

### 5. Domain

1. Node service → **Networking** / **Domain**.
2. Generate a `*.zeabur.app` domain (or bind a custom domain).
3. Open:
   - `https://YOUR_DOMAIN/` — workbench (MySQL data)
   - `https://YOUR_DOMAIN/admin` — admin panel
   - `https://YOUR_DOMAIN/api/health` — should return `{"ok":true,"db":true}`

### 6. Verify dynamic behaviour

1. Open `/admin` → change a menu label or KPI → Save.
2. Open `/` and confirm the workbench shows the new value.
3. If the UI is empty or shows a MySQL error, check Node **Runtime Logs** for `MySQL user@host:port/database` and connection errors. Confirm both services are in the **same project**.
4. Open a canvas, use the right-side Conversation panel, and send a message. Without `AI_API_KEY` you should still get a streamed canvas-aware reply. After the first chat, MySQL will have `ai_projects` / `ai_conversations` tables.

## WhatsApp Zoho Deal Analyzer

PBMP can trigger the hired Zoho agent **Deal Insight Miner** from WhatsApp and from the Workbench Agents tab.

WhatsApp number: `+91 93704 81881`

Send one of these:

- `Zoho deal analyzer`
- `Analyze deal Benton`
- `Analyze deal King`
- `Analyze deal 1499248000000550192`

A voice note that transcribes to the same command also works. Optional `WHATSAPP_DEAL_ANALYZER_SENDERS` limits which WhatsApp numbers may run the analyzer.

## WhatsApp Salesforce Opportunity Analyzer

PBMP can trigger the activated Salesforce agent **PBMP Opportunity Analyzer** from WhatsApp and from the Workbench Agents tab.

Send one of these:

- `Salesforce opportunity analyzer`
- `Salesforce sales coach`
- `Analyze opportunity United Oil Office Portable Generators`
- `Analyze opportunity GenePoint Standby Generator`
- `Analyze opportunity` followed by the Opportunity ID

A voice note that transcribes to the same command also works. Optional `WHATSAPP_SALESFORCE_COACH_SENDERS` limits which WhatsApp numbers may run Opportunity Analyzer.

## WhatsApp named threads

PBMP can continue a named chat on WhatsApp without opening ChatGPT.

Send one of these:

- `Load thread sales plan`
- `Show thread sales plan`
- `Release thread sales plan`

A leading number is accepted, for example `29. Load thread sales plan`. Load continues that thread's saved history and prompt. If a PBMP Workbench chat has the same title, Load copies that chat history into the thread. Show and Load print the stored prompt and the thread history from the first message. A long thread is sent as several WhatsApp messages. Release returns WhatsApp to the normal chat.

ChatGPT.com does not offer a personal API for account history. To continue a chatgpt.com thread such as `AI Provider APIs Overview`, export ChatGPT data, download the zip, and upload that zip in Workbench Agents. PBMP imports the conversation JSON shards and referenced images from the zip. A zip placed in `data/chatgpt/inbox` is imported automatically.

In Workbench Agents, search the imported list and click a thread. PBMP opens that thread in the Chat pane. A new prompt stays on that thread, and `gpt-4o-mini` answers from its saved history. The new prompt and reply are stored with the same thread.

WhatsApp can also continue the thread by title. Send `Load thread AI Provider APIs Overview`. Load sends the thread from the first prompt, including uploaded images, card diagrams, and tables.

## PBMP Main Agent

Workbench Agents includes **PBMP Main Agent**. It uses LangChain Deep Agents as the harness.

- The Main Agent keeps the conversation and can delegate to travel, booking, accounting, and support specialists.
- Travel search uses demonstration data. It does not make a live hotel or flight booking.
- A booking or invoice pauses until you reply `Approve booking` or `Reject booking`.
- Customer preferences are stored per user. Workbench chat and WhatsApp send travel, holiday, invoice, and support questions to this agent.
- Stored project questions such as `list projects` still use the existing LangGraph intention path.

Ask from Workbench Agents, Workbench chat, or WhatsApp, for example: `Plan a five-day Goa holiday under ₹1 lakh, and book only after I approve.`

## Stack

Vite + React 19 + Express + MySQL 8.
