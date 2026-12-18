# OBLIVION VIEW WEB — Staff Dashboard & Inspection Backend

A standalone **Next.js + TypeScript + Tailwind CSS + PostgreSQL** application. It holds the staff dashboard, the REST API, and the WebSocket live feed that the OBLIVION VIEW PC Checker desktop app talks to. It runs and deploys on its own — it does not need the desktop source code.

## Features

- **Admin dashboard** with live queue, animated statistics, event stream and session command panel.
- **PC Checker management** — administrator creates, disables and resets passwords for PC Checker accounts (role-based access control: `ADMIN` / `CHECKER`).
- **Player inspection codes** — one-time codes in the format `OV-XXXX-XXXX`, stored only as SHA-256 hashes, with expiry (5–240 minutes). Issuing a new code revokes the previous one.
- **Active inspection sessions** — live table with progress, code state, assignment and actions.
- **Inspection reports** — verdict (`CLEAN` / `REVIEW` / `SUSPICIOUS`), integrity score, findings review (confirm / dismiss / reset), full collected observations.
- **Live monitoring** — real WebSocket snapshots (`/ws`) for every signed-in staff member; REST is used for mutations.
- **User authentication** — signed HttpOnly session cookie (HMAC‑SHA256), scrypt password hashes, rate-limited login.
- **Role & permission management** — admin-only account management, rule severity / enable toggle, session assignment; PC Checkers see only the sessions assigned to them.
- **Server-side rule engine** — 14 detection rules over 27 probes in 6 categories. The desktop agent sends raw facts only; the server computes findings and verdict.
- **Session exclusions** — exclude a session from statistics by fingerprint prefix or label substring.

## Requirements

- Node.js 18.18 or newer (Node 20 LTS recommended)
- PostgreSQL 14 or newer
- A Windows, Linux or macOS server

## Folder structure

```
oblivion-view-web/
├─ app/                    Next.js App Router
│  ├─ api/[...path]/       REST entry point → api/router.ts
│  ├─ dashboard/           Staff pages: overview, inspections, checkers, reports, settings
│  ├─ login/               Staff sign-in
│  ├─ layout.tsx, page.tsx, globals.css
├─ api/                    REST router, player API, staff state, HTTP helpers
├─ components/             Logo, LoginScreen, Shell (sidebar + top bar), Pill
├─ dashboard/              Client components: Provider (state + WebSocket), Overview, Reports, Settings…
├─ database/               migrations/001_init.sql, schema.sql, migrate.mjs, seed.mjs
├─ lib/                    env loader, tokens (sha256/scrypt/HMAC), rules engine
├─ public/                 static assets
├─ server.mjs              Custom Next.js server + WebSocket hub on /ws
└─ package.json
```

## Quick start (local)

```bash
cd oblivion-view-web
cp .env.example .env          # edit DATABASE_URL and (optional) OV_ADMIN_PASSWORD
npm install
npm run db:setup              # applies migrations + seeds rules + bootstraps the admin
npm run build
npm start                     # http://127.0.0.1:4173
```

Open `http://127.0.0.1:4173/login` and sign in with the admin account. The seed script prints the credentials and also writes them to `.admin-login.txt` when it generates the password itself (first run only).

Development mode with hot reload: `npm run dev`.

## Environment variables (`.env`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | HTTP port, default `4173` |
| `HOST` | no | Bind address, default `127.0.0.1`. Use `0.0.0.0` behind a reverse proxy. |
| `DATABASE_URL` | **yes** | PostgreSQL connection string, e.g. `postgres://ov_app:secret@127.0.0.1:5432/oblivion_view` |
| `OV_ADMIN_USER` | no | Bootstrap admin username, default `admin` |
| `OV_ADMIN_PASSWORD` | no | Bootstrap admin password (min 8 chars). If empty, a strong password is generated and written to `.admin-login.txt`. |
| `OV_AUTH_SECRET` | no | Fixed HMAC secret for session cookies. If empty, a random secret is stored in the `settings` table. |

Secrets and database credentials are read only by the server. They are never sent to the browser or to the desktop checker.

## npm scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Next.js dev server through `server.mjs` (includes WebSocket hub) |
| `npm run build` | Production build (`next build`) |
| `npm start` | Production server (`server.mjs`) |
| `npm run typecheck` | TypeScript check without emit |
| `npm run db:migrate` | Apply pending SQL migrations from `database/migrations/` |
| `npm run db:seed` | Seed auth secret + detection rules + bootstrap admin |
| `npm run db:setup` | `db:migrate` then `db:seed` |

## Authentication & roles

- **Staff** sign in at `/login`. The server sets an `ov_session` HttpOnly, SameSite=Lax cookie signed with HMAC-SHA256 (12-hour TTL). Passwords use scrypt with a per-user random salt.
- **ADMIN** — full access: all sessions, assignment, PC Checker accounts, detection rules, exclusions.
- **CHECKER** — only sessions assigned to them; can issue codes, review findings, close sessions, manage exclusions. No access to accounts or rules.
- **Players** never get staff accounts and never see this dashboard. The desktop checker exchanges a one-time code for a short-lived **player bearer token** that is stored hashed (`sha256`) in `sessions.player_token_hash`.

All state-changing staff requests must be same-origin (`Origin` host check) and carry the session cookie.

## REST API & WebSocket

See `../documentation/API.md` for the full reference. Summary:

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password`
- `GET /api/staff/state`, `POST /api/staff/sessions`, `POST /api/staff/sessions/:id/code|assign|close`, `POST /api/staff/sessions/:id/findings/:fid/review`
- `POST /api/staff/exclusions`, `DELETE /api/staff/exclusions/:id`
- `GET|POST /api/staff/users`, `PATCH /api/staff/users/:id` (admin)
- `GET /api/staff/rules`, `PATCH /api/staff/rules/:id` (admin)
- Player agent: `POST /api/player/verify|consent|progress|complete`, `GET /api/player/session`
- WebSocket: `ws://<host>/ws` — cookie-authenticated staff connections receive `{ type: "snapshot", data: <staff state> }` after every change.

## Database

- `database/migrations/001_init.sql` — tables `users`, `sessions`, `codes`, `events`, `rules`, `exclusions`, `settings`, `schema_migrations`.
- `database/schema.sql` — full schema copy for reference or manual `psql` import.
- `database/migrate.mjs` applies migrations in name order and records them in `schema_migrations`.

## Deployment notes

1. Use a dedicated PostgreSQL role with access only to the `oblivion_view` database.
2. Put the app behind an HTTPS reverse proxy (nginx, Caddy, Cloudflare Tunnel). The WebSocket path `/ws` must be proxied with upgrade headers.
3. Set `HOST=127.0.0.1` when a reverse proxy is in front, or `0.0.0.0` to expose the port directly.
4. Point the desktop checker at the public HTTPS URL in `Configuration/appsettings.json`.
5. Change the bootstrap admin password after first login (`Settings → Change password`).

## Security model

- Codes are hashed, single-use and expire; issuing a new code revokes the old one.
- The player token is bound to one session; all player endpoints check it as `Authorization: Bearer <token>` and enforce the session state machine (`WAITING → SCANNING → COMPLETED / CLOSED`).
- The desktop agent only reports raw observations. Verdicts, scoring, duplicate-fingerprint detection and exclusions are computed on the server.
- Login and code verification are rate-limited per IP.
- No secrets in client bundles: `lib/env.mjs`, `api/state.mjs` and `api/router.ts` run only on the server.
