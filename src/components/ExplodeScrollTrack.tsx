"use client";

import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import { ORDERED_MODULES } from "./scene/sceneLayout";

interface ExplodeScrollTrackProps {
  selectedModule: ModuleId;
  explodeProgress: number;
  metrics: RelayMetricsSnapshot | null;
  onFocusStage: (moduleId: ModuleId, targetExplode: number) => void;
}

const STAGE_SPECS: Record<
  ModuleId,
  {
    explodeTarget: number;
    heading: string;
    detail: string;
    guarantee: string;
    endpoint: string;
  }
> = {
  gateway: {
    explodeTarget: 0.25,
    heading: "Ingress & Canonical Hashing",
    detail:
      "Every write request requires an Idempotency-Key header and passes strict Zod schema validation. Payloads are canonicalized and hashed with SHA-256 so identical retries match regardless of JSON key order while tampered payloads trigger 409 Conflict.",
    guarantee: "Zero schema drift & deterministic payload digest",
    endpoint: "POST /api/transactions",
  },
  limiter: {
    explodeTarget: 0.5,
    heading: "Atomic PostgreSQL Token Bucket",
    detail:
      "Serverless functions cannot trust in-memory counters across cold starts. Each burst locks its row via SELECT ... FOR UPDATE, computes elapsed refill tokens, and decrements atomically before returning X-RateLimit-* headers or HTTP 429 Retry-After.",
    guarantee: "Race-free burst throttling across parallel Vercel invocations",
    endpoint: "rate_limit_buckets (FOR UPDATE)",
  },
  outbox: {
    explodeTarget: 0.75,
    heading: "Idempotent ACID Transaction + Outbox",
    detail:
      "Concurrent requests sharing an Idempotency-Key serialize on pg_advisory_xact_lock. One PostgreSQL transaction commits the domain row, stores the idempotency response, and appends a PENDING row to outbox_events together.",
    guarantee: "Exactly-once transaction commit & zero dual-write loss",
    endpoint: "transactions + outbox_events + idempotency_keys",
  },
  worker: {
    explodeTarget: 1.0,
    heading: "HMAC-SHA256 Relay, Backoff & DLQ",
    detail:
      "Workers claim due rows with FOR UPDATE SKIP LOCKED, sign raw JSON bodies with HMAC-SHA256 + timestamp (verified with crypto.timingSafeEqual), schedule exponential backoff with jitter on 5xx outages, and isolate exhausted jobs in DEAD_LETTER for one-click Replay.",
    guarantee: "Constant-time signature security & recoverable fault isolation",
    endpoint: "POST /api/worker/tick -> /api/webhook-sink -> /api/dlq/:id/replay",
  },
};

export function ExplodeScrollTrack({
  selectedModule,
  explodeProgress,
  metrics,
  onFocusStage,
}: ExplodeScrollTrackProps) {
  return (
    <section
      id="explode-architecture"
      aria-label="Scroll Explode Architecture Layers"
      className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8"
    >
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
        <div className="max-w-2xl">
          <div className="font-mono-tech text-xs font-semibold uppercase tracking-widest text-[var(--accent-cobalt)]">
            02 / ARCHITECTURAL ELEVATION BREAKDOWN
          </div>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
            From ingress to{" "}
            <span className="font-editorial-serif font-normal italic">
              durable delivery.
            </span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Click any architectural stratum or scroll through the four layers below to vertically separate the 3D studio hardware and inspect how stateless serverless APIs maintain ACID guarantees on Neon PostgreSQL.
          </p>
        </div>

        <div className="font-mono-tech text-xs text-[var(--ink-secondary)]">
          EXPLODE ELEVATION: {Math.round(explodeProgress * 100)}%
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ORDERED_MODULES.map((mod) => {
          const spec = STAGE_SPECS[mod.id];
          const isSelected = selectedModule === mod.id;

          let liveReadout = "";
          if (mod.id === "gateway") {
            liveReadout = `${metrics?.counters.uniqueTransactions ?? 0} tx · ${metrics?.counters.idempotentReplays ?? 0} replays`;
          } else if (mod.id === "limiter") {
            liveReadout = `${(metrics?.bucket.tokens ?? 12).toFixed(1)}/${metrics?.bucket.capacity ?? 12} tokens · ${metrics?.counters.rateLimited429 ?? 0}x 429`;
          } else if (mod.id === "outbox") {
            liveReadout = `${metrics?.queue.pending ?? 0} pending · ${metrics?.queue.retrying ?? 0} retrying`;
          } else {
            liveReadout = `${metrics?.queue.delivered ?? 0} delivered · ${metrics?.queue.deadLetter ?? 0} DLQ`;
          }

          return (
            <button
              key={mod.id}
              type="button"
              data-stage-card={mod.id}
              onClick={() => onFocusStage(mod.id, spec.explodeTarget)}
              className={`group flex flex-col justify-between border p-6 text-left transition-colors ${
                isSelected
                  ? "border-[var(--accent-cobalt)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 font-mono-tech text-[11px]">
                  <span className="font-semibold text-[var(--accent-cobalt)]">
                    {mod.index} / 04 · {mod.shortLabel}
                  </span>
                  <span className="text-[var(--ink-secondary)]">{liveReadout}</span>
                </div>
                <h3 className="mt-3 text-xl font-bold tracking-tight text-[var(--ink-primary)]">
                  {spec.heading}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm">
                  {spec.detail}
                </p>
              </div>

              <div className="mt-5 space-y-2 border-t border-[var(--border-hairline)] pt-3 font-mono-tech text-[11px]">
                <div className="text-[var(--ink-primary)]">{spec.guarantee}</div>
                <div className="text-[var(--ink-secondary)]">{spec.endpoint}</div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
