# Chung Cư Mini — mini-apartment management

[![CI](https://github.com/khanhle24/apartment_mini/actions/workflows/ci.yml/badge.svg)](https://github.com/khanhle24/apartment_mini/actions/workflows/ci.yml)

**English** · [Tiếng Việt](README.vi.md)

A full-stack web app for running a Vietnamese "chung cư mini" (a small rental apartment building, 10–50 rooms). Built for real tenants and a real building manager, so it puts security, correct money handling and a phone-first UI ahead of feature count. The interface is in Vietnamese.

It replaces the usual mix of Zalo groups, paper meter readings and spreadsheets with a single app. Monthly invoices are calculated from meter readings and price lists. Tenants pay, report problems, book morning bike pickups, chat with neighbours and sell second-hand items.

## Screenshots

Manager on desktop (top) and tenant on a phone (bottom), taken from the demo mode with fake data.

<p>
  <img src="docs/screenshots/manager-dashboard.png" alt="Manager dashboard: revenue, outstanding debt and a to-do list" width="49%">
  <img src="docs/screenshots/manager-billing.png" alt="Monthly meter readings and invoices per room" width="49%">
</p>
<p>
  <img src="docs/screenshots/login-mobile.png" alt="Login page with one-click demo roles" width="19%">
  <img src="docs/screenshots/tenant-home.png" alt="Tenant home: invoice due and tomorrow's bike pickup" width="19%">
  <img src="docs/screenshots/tenant-invoice.png" alt="Invoice detail" width="19%">
  <img src="docs/screenshots/tenant-pickups.png" alt="Booking a morning bike pickup time" width="19%">
  <img src="docs/screenshots/tenant-chat.png" alt="Building group chat" width="19%">
</p>

## Features

| Role | What they can do |
|---|---|
| **Tenant** (mostly on a phone) | View and pay monthly invoices; report a bank transfer for the manager to confirm. Register motorbikes and book a morning pickup time (the list locks at 21:30 the night before). Open support tickets with photos and rate them. Building chat (group and 1-to-1), second-hand market, announcements, push notifications. Give notice of moving out. |
| **Manager** | Rooms, tenants, contracts, deposits and move-out settlement. Excel import for onboarding a whole building. Meter readings → draft invoices → issue, with price lists that have effective dates (old invoices keep old prices). Record cash, partial or bank-transfer payments. Bank webhook (SePay) auto-matches transfers. Dashboard: revenue, debt, to-do list. Approve vehicles, handle tickets, moderate the market. |
| **Admin** | Buildings, manager accounts, building assignment. The data model is multi-building from day one. |

## Highlights

- **Money is never wrong.** Invoice maths is a pure, unit-tested module (`billing/calculate.js`). Amounts are integer VND. Issued invoices are immutable and every money action is audit-logged. Draft generation is idempotent and re-checks the total right before issuing. Bank webhooks are signature-verified and de-duplicated by transaction ID.
- **Authorization on every query.** Identity only comes from the token, never from the request body. Every query is scoped to the buildings the user may access. Every route has a permission-matrix test: admin, manager of this building, manager of another building, tenant of this room, tenant of another room, former tenant.
- **Authentication hardening.** bcrypt passwords and forced change of temporary passwords. Account lockout plus rate limits designed for a whole building sharing one Wi-Fi IP. Rotating refresh tokens with reuse detection, kept in `HttpOnly` / `SameSite=Strict` cookies. Responses don't reveal which accounts exist. Email password reset uses single-use hashed tokens.
- **Privacy by design.** No ID-card numbers or photos are stored. Tenants accept a privacy notice on first login. Former tenants are anonymised automatically after 2 months.
- **Uploads.** File type is checked by magic bytes, never by extension or client-sent MIME, and SVG/HTML are rejected. Files are delivered only through short-lived signed URLs. Images are resized and EXIF-stripped on the phone before upload, so a 7 MB photo becomes about 200 KB.
- **Realtime and PWA.** Socket.IO for chat and live updates. Installable PWA with Web Push.
- **Fast on 4G.** Every page is lazy-loaded, so the first load is about 370 KB gzipped (down from 580 KB) and the React vendor chunk is cached across deploys.
- **Operations.** Docker Compose with Caddy for automatic HTTPS. A one-command VPS hardening script: SSH key-only login, firewall, unattended upgrades, swap. Nightly `pg_dump` and upload backups, with restore into a *new* database. Runs on a 1 vCPU / 2 GB VPS.
- **Public demo mode.** With `DEMO_MODE=true` the login page offers one-click "try as Manager / Tenant / Admin". The app runs on realistic fake data that resets every night. Password changes, account administration and uploads are disabled, and the reset refuses to touch any database it did not create.

## Tech stack

| | |
|---|---|
| Backend | Node.js 20 (ESM), Express 5, Prisma 6, PostgreSQL, zod, JWT, Socket.IO, pino, node-cron, web-push |
| Frontend | React 18, TypeScript, Vite, Ant Design 5 (light and dark theme), React Router 7, TanStack Query |
| Quality | 380+ backend integration tests (`node:test` + supertest on a real Postgres), Playwright end-to-end tests, ESLint, Prettier, GitHub Actions CI (lint, tests, build, runtime dependency audit, Docker build) |
| Deploy | Docker Compose, Caddy, a small VPS, DuckDNS/Cloudflare |

## Architecture

```text
Browser (React SPA, PWA) ──HTTPS──> Caddy ──> /api, /socket.io ──> Express API ──> PostgreSQL
                                        └──> static files (Vite build)        └──> uploads volume
```

The backend is organised by feature in `backend/src/modules/<feature>/`. Each feature has a `*.routes.js` file (zod schemas and permission checks) and a `*.service.js` file (business logic and Prisma queries). Shared middleware handles auth, onboarding, building scope and rate limits. Business time (due dates, the 21:30 pickup cut-off) always uses `Asia/Ho_Chi_Minh`.

## Run locally (Windows)

Requirements: Node.js 20+ and PostgreSQL 18 binaries. The project runs its own local cluster on port 55433.

```powershell
npm install
copy backend\.env.example backend\.env
npm run db:start      # start the project's PostgreSQL
npm run db:migrate    # create tables
npm run db:seed       # sample data: 1 building, admin, manager, 2 tenants
npm run dev:api       # http://localhost:3001/api/health
npm run dev:web       # http://localhost:5173
```

Sample accounts are `0900000001`–`0900000004`. The password is `SEED_PASSWORD` from `backend/.env`. To try demo mode instead, see [docs/DEPLOY.md](docs/DEPLOY.md) section 10.

| Command | |
|---|---|
| `npm run check` | lint, format check, backend tests, frontend build, runtime dependency audit: must pass before every commit |
| `npm run e2e` | Playwright UI tests (starts its own API and web on separate ports and a test DB) |
| `npm run db:backup` / `db:restore` | Back up / restore into a new database |
| `node e2e/screenshots.mjs` | Retake the README screenshots from a running demo (API with `DEMO_MODE=true` + web on port 5175) |

## Documentation (Vietnamese)

- [docs/SPEC.md](docs/SPEC.md): business rules (invoices, deposits, move-out, pickups, market…)
- [docs/SECURITY.md](docs/SECURITY.md): security and privacy checklist, with the status of each item
- [docs/DEPLOY.md](docs/DEPLOY.md): step-by-step VPS deployment, backups, demo mode
- [docs/ROADMAP.md](docs/ROADMAP.md): phases and the definition of done
- [docs/design-system.md](docs/design-system.md): design tokens and component rules

## License

[MIT](LICENSE)
