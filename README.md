# LeetSync

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Extension](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-10B981?style=for-the-badge)

**Automatic, zero-friction LeetCode-to-GitHub synchronization.**  
LeetSync detects Accepted submissions directly in your browser, verifies ownership, and commits clean, organized solutions and problem READMEs to your `leetcode-solutions` GitHub repository—preserving your submission timestamps for your GitHub contribution graph.

---

## ✨ Key Features

- **⚡ Automatic Sync on Accepted** — Captures `Accepted` submissions on LeetCode in real time; ignores failed, TLE, or incomplete runs.
- **🗂️ Clean Repository Structure** — Deterministically organizes every problem into numbered folders (`solutions/<number>-<slug>/solution.<ext>` + `README.md`) and updates existing paths on re-submission without duplicate clutter.
- **🎨 Dark & Light Bento Workspace** — Tonal obsidian dark mode (with persistent Light/Dark toggle), `Ctrl+K` quick command palette, 14-day activity pulse heatmap, and difficulty breakdown (`E / M / H`).
- **👤 Custom Git Author Profile** — Link your GitHub account, customize your **Git commit author name**, and pair your LeetCode username in one setup flow.
- **🔍 Search, Filter & Pagination** — Instantly search sync history by problem number, title, or language, filter by status (`All`, `Synced`, `Queued`, `Failed`), and load older submissions on demand.
- **🛡️ Security & Offline Resilience** — Never reads or transmits LeetCode passwords or session cookies. GitHub OAuth tokens are encrypted at rest with **AES-256-GCM**, session/extension tokens are stored as hashes, and the extension buffers up to 40 verified submissions offline if the API is unreachable.

---

## 🔄 How It Works

```mermaid
flowchart LR
    A["LeetCode (Accepted)"] -->|"1. Page Hook relays ID"| B["Extension Worker (MV3)"]
    B -->|"2. Verifies user & fetches code via GraphQL"| C["LeetSync API (Express)"]
    C -->|"3. Deduplicates & queues"| D[("PostgreSQL (Prisma)")]
    D -->|"4. Claims job"| E["Durable Sync Worker"]
    E -->|"5. Commits solution + README"| F["GitHub (leetcode-solutions)"]
```

### Generated Repository Layout

```text
📦 leetcode-solutions
 ┗ 📁 solutions
   ┣ 📁 1-two-sum
   ┃ ┣ 📜 solution.cpp
   ┃ ┗ 📜 README.md
   ┣ 📁 169-majority-element
   ┃ ┣ 📜 solution.cpp
   ┃ ┗ 📜 README.md
   ┗ ...
```

---

## 🚀 Local Setup & Running

### Prerequisites

- **Node.js 20+**
- **Docker Desktop** (for PostgreSQL)
- **Chrome or Edge** (for the unpacked extension)

### 1. Configure GitHub OAuth App

In GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App**:

- **Homepage URL:** `http://localhost:5173`
- **Authorization callback URL:** `http://localhost:3000/api/auth/github/callback`
- **Scope:** `public_repo`

### 2. Environment Files

Copy the sample environment files and fill in your `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, 32+ char `SESSION_SECRET`, and 64-hex-char `TOKEN_ENCRYPTION_KEY`:

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env.local
```

Ensure `EXTENSION_ID=nadlcboffmafknogdcgohdcledaomppo` is set in `backend/.env` and `VITE_EXTENSION_ID=nadlcboffmafknogdcgohdcledaomppo` is set in `frontend/.env.local`.

### 3. Start Database, API, Worker & Dashboard

```powershell
# Start PostgreSQL container
docker compose up -d postgres

# Install dependencies & apply Prisma migrations
npm ci
npm run db:generate
npm run db:deploy

# Start services (in separate terminals)
npm run dev:api
npm run dev:worker
npm run dev:web
```

Open **`http://localhost:5173`** in your browser (`http://localhost:3000/health` for API health).

_(Alternatively, run the full stack via `docker compose up --build -d`.)_

### 4. Load the Browser Extension

1. Open `chrome://extensions` or `edge://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension` folder in this repository.
3. On `http://localhost:5173`, **Sign in with GitHub**, enter your **Name** and **LeetCode username**, and open or refresh `https://leetcode.com`.

---

## 🧪 Automated Checks & Testing

Run lint, type checks, unit/extension/UI contrast tests, production builds, and Prettier formatting check:

```powershell
npm run ci
```

Run PostgreSQL integration tests against a disposable `leetsync_test` database:

```powershell
docker compose exec -T postgres createdb -U leetsync leetsync_test
$env:DATABASE_URL = 'postgresql://leetsync:leetsync@localhost:5432/leetsync_test?schema=public'
$env:RUN_DB_TESTS = 'true'
npm run db:deploy
npm run test:db
```

> Do not point integration tests at a production or user database—they create and delete test records.

---

## 📂 Project Structure

```text
📦 LeetSync
 ┣ 📁 backend      # Express API, Prisma schema & migrations, AES-256-GCM crypto, durable sync worker
 ┣ 📁 frontend     # React + Vite dashboard (Bento UI, Dark/Light mode, Ctrl+K command palette)
 ┣ 📁 extension    # Chrome / Edge Manifest V3 extension (page hook, bridge, background worker, popup)
 ┣ 📁 shared       # Shared TypeScript types & Zod schemas
 ┣ 📁 docs         # Deployment runbook, security notes, release status, and legal drafts
 ┗ 📜 docker-compose.yml
```

---

## 🔧 Troubleshooting

- **Extension shows _"LeetSync server is unavailable"_:** Verify `EXTENSION_ID=nadlcboffmafknogdcgohdcledaomppo` is set in `backend/.env` and the API server is running on port `3000`.
- **Extension shows _"Waiting for a LeetCode tab"_:** Keep the dashboard and `https://leetcode.com` open in the same browser profile, confirm you are signed into LeetCode, and refresh the LeetCode tab once.
- **Database safety guard refuses startup:** Local dev scripts require a local PostgreSQL host (`localhost`, `127.0.0.1`, `::1`, or `postgres`) unless `LEETSYNC_ALLOW_REMOTE_DEV_DB=true` is explicitly set.

For production deployment details, see [PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md) and [RELEASE_STATUS.md](docs/RELEASE_STATUS.md).
