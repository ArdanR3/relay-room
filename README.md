# Relay.Room: 3D Backend Architecture & API Queue Simulator

**Relay.Room** is an interactive 6-act 3D architectural web experience and real distributed systems simulator built with **Next.js 15 App Router**, **React Three Fiber / Three.js**, **Drizzle ORM**, and **Neon PostgreSQL**. A single full-bleed fixed 3D studio diorama (60 sculpted matte-clay and Matte Mustard Amber architectural assemblies) responds live to scroll choreography and executes real stateless-safe backend primitives:

1. **01 API Gateway Desk**: Zod payload validation, mandatory `Idempotency-Key`, and canonical SHA-256 request body hashing.
2. **02 Atomic Token Bucket Tower**: PostgreSQL `SELECT ... FOR UPDATE` token refill & decrement returning `X-RateLimit-*` headers and `429 Too Many Requests` (`Retry-After`).
3. **03 PostgreSQL ACID + Transactional Outbox Vault**: `pg_advisory_xact_lock` race-free idempotency replay (`X-Idempotent-Replayed: true`), `409 Conflict` payload-mismatch guard, and single-transaction commit into `transactions` + `outbox_events`.
4. **04 HMAC-SHA256 Webhook Worker & Dead-Letter Queue (DLQ)**: `FOR UPDATE SKIP LOCKED` batch claiming, `crypto.timingSafeEqual` signature & timestamp replay verification against `/api/webhook-sink`, Chaos Mode (`503`) fault injection, exponential backoff with jitter, and one-click DLQ replay.

## 6-Act Studio Previews

### Act 1: Full-Bleed Architectural Diorama (Light Studio)
![Relay.Room Act 1 Light Diorama](docs/screenshots/act-1-light-diorama.png)

### Act 2: Zero-Gravity Spatial Disassembly
![Relay.Room Act 2 Exploded Statement](docs/screenshots/act-2-exploded-statement.png)

### Act 4: System Modules (04) with Live API Controls
![Relay.Room Act 4 Cobalt Modules](docs/screenshots/act-4-cobalt-modules.png)

### Act 5: Obsidian Climax & 3D Packet Vortex
![Relay.Room Act 5 Obsidian Vortex](docs/screenshots/act-5-obsidian-vortex.png)

### Act 6: Obsidian Zero-Gravity Finale & Architectural Footer
![Relay.Room Act 6 Obsidian Footer](docs/screenshots/act-6-obsidian-footer.png)

---

## System Architecture

```mermaid
flowchart LR
  UI["3D Architectural Studio (Next.js 15 + R3F)"] -->|"POST /api/transactions + Idempotency-Key"| GW["01 API Gateway (Zod + Canonical SHA-256)"]
  GW -->|"SELECT ... FOR UPDATE"| TB["02 Token Bucket (rate_limit_buckets)"]
  TB -->|"429 Retry-After"| UI
  TB -->|"Token Granted"| TX["03 ACID Tx (pg_advisory_xact_lock)"]
  TX -->|"Single Commit"| DB["transactions + idempotency_keys + outbox_events"]
  DB -->|"FOR UPDATE SKIP LOCKED"| WK["04 Webhook Worker (/api/worker/tick)"]
  WK -->|"HMAC-SHA256 + Timestamp"| SINK["Internal Receiver (/api/webhook-sink)"]
  SINK -->|"200 OK"| DEL["DELIVERED"]
  SINK -->|"503 Chaos Mode"| RETRY["RETRYING (Exponential Backoff + Jitter)"]
  RETRY -->|"Max Attempts Exhausted"| DLQ["DEAD_LETTER (/api/dlq/:id/replay)"]
  PS["PulseScope Monitoring"] -->|"GET /api/health"| HEALTH["Health + Neon DB Latency"]
```

---

## Core Distributed Systems Guarantees

| Mechanism | Serverless Implementation (Vercel + Neon PostgreSQL) | Failure Mode Prevented |
| :--- | :--- | :--- |
| **Atomic Token Bucket** | `rate_limit_buckets` row locked with `SELECT ... FOR UPDATE` inside a PostgreSQL transaction | Race conditions & lost decrements across parallel serverless invocations |
| **Idempotency-Key + Hash** | `pg_advisory_xact_lock(hashtext(key))` + canonical SHA-256 digest stored in `idempotency_keys` | Duplicate charges on network retries & silent mutation reuse (`409 Conflict`) |
| **Transactional Outbox** | `transactions` and `outbox_events` (`PENDING`) inserted inside one ACID commit | Dual-write inconsistency when DB commits succeed but webhook delivery fails |
| **HMAC-SHA256 Webhook Auth** | Signed `t=<unix>,v1=<hex>` verified via `crypto.timingSafeEqual` within a 300s window | Webhook spoofing, payload tampering, and stale signature replay attacks |
| **Backoff & Dead-Letter Queue** | `FOR UPDATE SKIP LOCKED` worker claim, exponential backoff + jitter, `DEAD_LETTER` isolation & `/api/dlq/:id/replay` | Thundering-herd retries during downstream outages and permanently lost events |

---

## API Endpoints

- `POST /api/transactions` — Requires `Idempotency-Key` header and JSON body (`customerId`, `amountCents`, `currency`, `description`). Returns `201`, `201` with `X-Idempotent-Replayed: true`, `409 Conflict`, or `429 Too Many Requests`.
- `POST /api/worker/tick` (and `GET` for Vercel Cron) — Claims due `outbox_events`, signs payloads with HMAC-SHA256, delivers to `/api/webhook-sink`, and advances retry/DLQ state.
- `POST /api/webhook-sink` — Verifies `X-Webhook-Signature` and `X-Webhook-Timestamp` in constant time (`401` on invalid signature, `503` when Chaos Mode is enabled, `200` when healthy).
- `POST /api/dlq/:id/replay` — Moves a `DEAD_LETTER` event back to `PENDING` with reset attempts.
- `GET /api/metrics` — Live Token Bucket fill, transaction/replay/429 counters, Outbox/DLQ depth, and activity logs driving the 3D scene.
- `GET /api/health` — PulseScope-ready health endpoint returning `status`, `storageMode`, `dbConnected`, `dbLatencyMs`, `queueDepth`, `dlqCount`, and `buildVersion`.
- `POST /api/simulation/chaos` & `POST /api/simulation/reset` — Persistent Chaos Mode toggle and demo state reset.

---

## Local Development

If `DATABASE_URL` is omitted, RelayRoom runs automatically on an isolated async-mutex in-memory store with identical concurrency and locking semantics for rapid local development and automated tests.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### Running with Neon PostgreSQL

1. Create a free PostgreSQL database on [Neon](https://neon.tech) and copy both the pooled (`-pooler`) and direct connection strings.
2. Add them to `.env.local`:
   ```env
   DATABASE_URL="postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require"
   DIRECT_DATABASE_URL="postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require"
   WEBHOOK_SIGNING_SECRET="your-32-byte-random-hex-secret"
   ```
3. Run the Drizzle SQL migration:
   ```bash
   npm run db:migrate
   ```

---

## Verification & Automated Tests

```bash
npm run typecheck   # TypeScript strict checking across app & tests
npm test            # Vitest unit & parallel race-condition tests (20x idempotency, 20x burst, HMAC, DLQ)
npm run build       # Production Next.js 15 App Router build
npm run test:e2e    # Playwright E2E suite (3D canvas, Light/Obsidian theme, Explode Layers, Burst 429, Chaos -> DLQ -> Replay)
```

---

## Free Production Deployment (Neon + Vercel + PulseScope)

1. Push the repository to GitHub (`ArdanR3/relay-room`).
2. Import the repository into [Vercel](https://vercel.com) (Hobby free plan).
3. Configure Environment Variables in Vercel Production:
   - `DATABASE_URL` (Neon pooled URL)
   - `WEBHOOK_SIGNING_SECRET` (random 32-byte hex string)
   - `CRON_SECRET` (optional random Bearer token for scheduled `/api/worker/tick` runs)
4. Run `npm run db:migrate` once against your Neon `DIRECT_DATABASE_URL`.
5. Register `https://<your-deployment>.vercel.app` with health path `/api/health` in **PulseScope** to monitor uptime and Neon PostgreSQL latency live.
