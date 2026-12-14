"use client";

import { useEffect, useRef, useState } from "react";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";

interface SystemModulesActProps {
  metrics: RelayMetricsSnapshot | null;
  busyAction: string | null;
  lastIdempotencyKey: string | null;
  isDarkTheme: boolean;
  onTestIdempotencyReplay: () => void;
  onTestConflict409: () => void;
  onBurst20x: () => void;
  onSendSingle: () => void;
  onInspectModule: (id: ModuleId) => void;
  onToggleChaos: () => void;
  onTriggerWorkerTick: () => void;
  onReplayFirstDlq: () => void;
}

interface EditorialModuleCardProps {
  cardId: string;
  activeHoverCard: string | null;
  onCardHoverChange: (id: string | null) => void;
  index: string;
  title: string;
  subtitle: string;
  revealDelayMs: number;
  revealed: boolean;
  isDarkTheme: boolean;
  testId: string;
  visual: React.ReactNode;
  actions: React.ReactNode;
  footerStats: string;
}

/**
 * Editorial 2x2 module card with Cobalt Blue (#2447FF) curtain wipe entrance
 * and custom Mustard Amber (#F5C400) target reticle cursor tracking hover.
 */
function EditorialModuleCard({
  cardId,
  activeHoverCard,
  onCardHoverChange,
  index,
  title,
  subtitle,
  revealDelayMs,
  revealed,
  isDarkTheme,
  testId,
  visual,
  actions,
  footerStats,
}: EditorialModuleCardProps) {
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const reticleVisible = activeHoverCard === cardId;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    setCursorPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    if (activeHoverCard !== cardId) onCardHoverChange(cardId);
  };

  return (
    <article data-testid={testId} className="group flex flex-col">
      <div
        data-revealed={revealed ? "true" : "false"}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          if (activeHoverCard === cardId) onCardHoverChange(null);
        }}
        className="cobalt-wipe-card relative flex min-h-[370px] flex-col justify-between bg-[#0E0E13] p-6 text-[#F4F4F6] sm:min-h-[410px] sm:p-8"
      >
        {/* Cobalt Blue editorial curtain wipe */}
        <div
          aria-hidden="true"
          className="cobalt-wipe-curtain"
          style={{ transitionDelay: `${revealDelayMs}ms` }}
        />

        {/* Mustard Amber (#F5C400) target reticle circle with center dot on hover */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            opacity: reticleVisible ? 1 : 0,
          }}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#F5C400] bg-[#F5C400]/10">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F5C400]" />
          </div>
        </div>

        {/* Card Content */}
        <div className="cobalt-wipe-content relative z-10 flex h-full flex-col justify-between gap-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="font-mono-micro text-[#5B7CFF]">{index}</div>
              <h3 className="mt-2 text-xl font-bold tracking-[-0.03em] text-[#F4F4F6] sm:text-2xl">
                {title}
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
                {subtitle}
              </p>
            </div>
          </div>

          {/* Live Bespoke Dark Editorial Visual */}
          <div className="my-auto">{visual}</div>

          {/* Real API Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-2">{actions}</div>
        </div>
      </div>

      {/* Clean minimal technical readout below each card */}
      <div
        className={`mt-3.5 flex items-center justify-between gap-3 px-1 font-mono-micro ${
          isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
        }`}
      >
        <span>{footerStats}</span>
        <span className={isDarkTheme ? "text-[#5B7CFF]" : "text-[#2447FF]"}>
          LIVE API
        </span>
      </div>
    </article>
  );
}

export function SystemModulesAct({
  metrics,
  busyAction,
  lastIdempotencyKey,
  isDarkTheme,
  onTestIdempotencyReplay,
  onTestConflict409,
  onBurst20x,
  onSendSingle,
  onInspectModule,
  onToggleChaos,
  onTriggerWorkerTick,
  onReplayFirstDlq,
}: SystemModulesActProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [activeHoverCard, setActiveHoverCard] = useState<string | null>(null);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const isBusy = busyAction !== null;
  const capacity = metrics?.bucket.capacity ?? 12;
  const tokens = metrics?.bucket.tokens ?? 12;
  const filledSlots = Math.round((tokens / Math.max(1, capacity)) * 12);
  const dlqCount = metrics?.queue.deadLetter ?? 0;
  const chaosMode = Boolean(metrics?.chaosMode);

  return (
    <div className="mx-auto w-full max-w-[1380px] px-5 pb-24 pt-28 sm:px-9 sm:pb-32 sm:pt-36">
      {/* Section Header: Massive Swiss title + (04) superscript on left, brief overview on right */}
      <div className="mb-14 grid gap-8 md:grid-cols-12 md:items-end sm:mb-20">
        <div className="md:col-span-7">
          <div
            className={`font-mono-micro ${
              isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
            }`}
          >
            04 / 06 LIVE SUBSYSTEMS
          </div>
          <h2 className="swiss-display-section mt-3">
            System
            <br />
            <span className="inline-flex items-start gap-2">
              <span>modules</span>
              <span className="font-mono-tech text-base font-medium tracking-normal text-[#2447FF] sm:text-xl">
                (04)
              </span>
            </span>
          </h2>
        </div>

        <div className="md:col-span-5 md:pb-2">
          <p
            className={`max-w-md text-sm leading-relaxed sm:text-base ${
              isDarkTheme ? "text-[#A1A1AA]" : "text-[#52525C]"
            }`}
          >
            Every control below executes real PostgreSQL-safe API routes inside
            this deployment. Trigger parallel races, saturate the atomic token
            bucket, or inject 503 chaos into the HMAC delivery worker.
          </p>
        </div>
      </div>

      {/* 2x2 Spacious Editorial Grid */}
      <div
        ref={gridRef}
        className="grid gap-8 md:grid-cols-2 lg:gap-10"
      >
        {/* 01 / INGRESS & IDEMPOTENCY */}
        <EditorialModuleCard
          cardId="gateway"
          activeHoverCard={activeHoverCard}
          onCardHoverChange={setActiveHoverCard}
          index="01 / INGRESS & IDEMPOTENCY"
          title="Canonical SHA-256 Lock"
          subtitle="Five concurrent identical requests commit exactly one row. Payload mutation under the same key fails with 409 Conflict."
          revealDelayMs={0}
          revealed={revealed}
          isDarkTheme={isDarkTheme}
          testId="module-card-gateway"
          visual={
            <div className="rounded-2xl bg-[#16161D] p-5">
              <div className="flex items-center justify-between font-mono-tech text-[11px] text-[#A1A1AA]">
                <span>IDEMPOTENCY-KEY</span>
                <span className="text-[#E5A900]">SHA-256</span>
              </div>
              <div className="mt-2 truncate font-mono-tech text-sm font-semibold text-[#F4F4F6]">
                {lastIdempotencyKey ?? "idem-awaiting-request"}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 font-mono-tech text-[11px]">
                <div className="rounded-lg bg-[#0E0E13] px-3 py-2">
                  <div className="text-[#A1A1AA]">COMMITS</div>
                  <div className="mt-0.5 text-base font-semibold text-[#5B7CFF]">
                    {metrics?.counters.uniqueTransactions ?? 0}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0E0E13] px-3 py-2">
                  <div className="text-[#A1A1AA]">REPLAYS</div>
                  <div className="mt-0.5 text-base font-semibold text-[#E5A900]">
                    {metrics?.counters.idempotentReplays ?? 0}
                  </div>
                </div>
                <div className="rounded-lg bg-[#0E0E13] px-3 py-2">
                  <div className="text-[#A1A1AA]">409 ERR</div>
                  <div className="mt-0.5 text-base font-semibold text-[#FF6B6B]">
                    {metrics?.counters.payloadConflicts ?? 0}
                  </div>
                </div>
              </div>
            </div>
          }
          actions={
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={onTestIdempotencyReplay}
                data-testid="card-btn-replay-5x"
                className="min-h-[44px] rounded-full bg-[#2447FF] px-4 font-mono-micro text-white transition-colors hover:bg-[#3B5BFF] disabled:opacity-50"
              >
                {busyAction === "replay" ? "RUNNING..." : "TEST 5x REPLAY"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onTestConflict409}
                data-testid="card-btn-conflict-409"
                className="min-h-[44px] rounded-full border border-[#F4F4F6]/20 px-4 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#F5C400] hover:text-[#F5C400] disabled:opacity-50"
              >
                TEST 409
              </button>
            </>
          }
          footerStats={`UNIQUE ${metrics?.counters.uniqueTransactions ?? 0} · REPLAYS ${metrics?.counters.idempotentReplays ?? 0} · 409 ${metrics?.counters.payloadConflicts ?? 0}`}
        />

        {/* 02 / ATOMIC TOKEN BUCKET */}
        <EditorialModuleCard
          cardId="limiter"
          activeHoverCard={activeHoverCard}
          onCardHoverChange={setActiveHoverCard}
          index="02 / ATOMIC TOKEN BUCKET"
          title="Row-Locked Flow Control"
          subtitle="SELECT FOR UPDATE refills and decrements tokens atomically, returning exact X-RateLimit headers and 429 Retry-After."
          revealDelayMs={110}
          revealed={revealed}
          isDarkTheme={isDarkTheme}
          testId="module-card-limiter"
          visual={
            <div className="rounded-2xl bg-[#16161D] p-5">
              <div className="flex items-end justify-between font-mono-tech">
                <div>
                  <div className="text-[11px] text-[#A1A1AA]">BUCKET CAPACITY</div>
                  <div className="mt-1 text-2xl font-bold text-[#F4F4F6]">
                    {tokens.toFixed(1)}
                    <span className="text-sm font-normal text-[#A1A1AA]">
                      {" "}
                      / {capacity} tokens
                    </span>
                  </div>
                </div>
                <div className="text-right text-[11px]">
                  <div className="text-[#A1A1AA]">429 BLOCKED</div>
                  <div className="mt-0.5 text-base font-semibold text-[#E5A900]">
                    {metrics?.counters.rateLimited429 ?? 0}
                  </div>
                </div>
              </div>
              {/* 12 Proportional Architectural Token Columns */}
              <div
                aria-hidden="true"
                className="mt-4 grid h-14 grid-cols-12 items-end gap-1.5"
              >
                {Array.from({ length: 12 }, (_, idx) => {
                  const active = idx < filledSlots;
                  return (
                    <div
                      key={idx}
                      className={`w-full rounded-sm transition-all duration-300 ${
                        active ? "h-full bg-[#E5A900]" : "h-3 bg-[#282833]"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          }
          actions={
            <button
              type="button"
              disabled={isBusy}
              onClick={onBurst20x}
              data-testid="card-btn-burst-20x"
              className="min-h-[44px] rounded-full bg-[#E5A900] px-5 font-mono-micro text-[#0A0A0C] transition-colors hover:bg-[#F5C400] disabled:opacity-50"
            >
              {busyAction === "burst" ? "FIRING BURST..." : "FIRE 20x BURST"}
            </button>
          }
          footerStats={`TOKENS ${tokens.toFixed(1)}/${capacity} · REFILL ${metrics?.bucket.refillRatePerSec ?? 2}/S · 429 ${metrics?.counters.rateLimited429 ?? 0}`}
        />

        {/* 03 / TRANSACTIONAL OUTBOX */}
        <EditorialModuleCard
          cardId="outbox"
          activeHoverCard={activeHoverCard}
          onCardHoverChange={setActiveHoverCard}
          index="03 / TRANSACTIONAL OUTBOX"
          title="Zero Dual-Write Drift"
          subtitle="Writes domain transactions and PENDING outbox events inside one ACID PostgreSQL commit guarded by advisory locks."
          revealDelayMs={200}
          revealed={revealed}
          isDarkTheme={isDarkTheme}
          testId="module-card-outbox"
          visual={
            <div className="rounded-2xl bg-[#16161D] p-5">
              <div className="flex items-center justify-between font-mono-tech text-[11px] text-[#A1A1AA]">
                <span>OUTBOX PIPELINE STATE</span>
                <span className="text-[#5B7CFF]">ACID COMMIT</span>
              </div>
              <div className="mt-4 space-y-2.5 font-mono-tech text-xs">
                <PipelineBar
                  label="PENDING"
                  count={metrics?.queue.pending ?? 0}
                  total={Math.max(1, metrics?.queue.total ?? 1)}
                  colorClass="bg-[#5B7CFF]"
                />
                <PipelineBar
                  label="RETRYING"
                  count={metrics?.queue.retrying ?? 0}
                  total={Math.max(1, metrics?.queue.total ?? 1)}
                  colorClass="bg-[#E5A900]"
                />
                <PipelineBar
                  label="DELIVERED"
                  count={metrics?.queue.delivered ?? 0}
                  total={Math.max(1, metrics?.queue.total ?? 1)}
                  colorClass="bg-[#F4F4F6]"
                />
              </div>
            </div>
          }
          actions={
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={onSendSingle}
                data-testid="card-btn-send-single"
                className="min-h-[44px] rounded-full bg-[#2447FF] px-4 font-mono-micro text-white transition-colors hover:bg-[#3B5BFF] disabled:opacity-50"
              >
                {busyAction === "single" ? "COMMITTING..." : "SEND 1x TRANSACTION"}
              </button>
              <button
                type="button"
                onClick={() => onInspectModule("outbox")}
                data-testid="card-btn-inspect-sql"
                className="min-h-[44px] rounded-full border border-[#F4F4F6]/20 px-4 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#F5C400] hover:text-[#F5C400]"
              >
                INSPECT SQL
              </button>
            </>
          }
          footerStats={`PENDING ${metrics?.queue.pending ?? 0} · DELIVERED ${metrics?.queue.delivered ?? 0} · TOTAL ${metrics?.queue.total ?? 0}`}
        />

        {/* 04 / HMAC WORKER & DLQ */}
        <EditorialModuleCard
          cardId="worker"
          activeHoverCard={activeHoverCard}
          onCardHoverChange={setActiveHoverCard}
          index="04 / HMAC WORKER & DLQ"
          title="Signed Relay & Dead-Letter"
          subtitle="Claims due events via SKIP LOCKED, signs payloads with timing-safe HMAC-SHA256, backs off on 503, and isolates DLQ rows."
          revealDelayMs={290}
          revealed={revealed}
          isDarkTheme={isDarkTheme}
          testId="module-card-worker"
          visual={
            <div className="rounded-2xl bg-[#16161D] p-5">
              <div className="flex items-center justify-between font-mono-tech text-[11px]">
                <span className="text-[#A1A1AA]">WEBHOOK SINK STATUS</span>
                <span
                  className={
                    chaosMode ? "font-semibold text-[#FF6B6B]" : "font-semibold text-[#5B7CFF]"
                  }
                >
                  {chaosMode ? "503 CHAOS ACTIVE" : "200 HMAC VERIFIED"}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 font-mono-tech">
                <div className="rounded-xl bg-[#0E0E13] px-3.5 py-3">
                  <div className="text-[10px] text-[#A1A1AA]">SIGNED DELIVERIES</div>
                  <div className="mt-1 text-xl font-bold text-[#F4F4F6]">
                    {metrics?.queue.delivered ?? 0}
                  </div>
                </div>
                <div
                  className={`rounded-xl px-3.5 py-3 ${
                    dlqCount > 0 ? "bg-[#E02424]/20" : "bg-[#0E0E13]"
                  }`}
                >
                  <div className="text-[10px] text-[#A1A1AA]">DEAD-LETTER QUEUE</div>
                  <div
                    className={`mt-1 text-xl font-bold ${
                      dlqCount > 0 ? "text-[#FF6B6B]" : "text-[#F4F4F6]"
                    }`}
                  >
                    {dlqCount}
                  </div>
                </div>
              </div>
            </div>
          }
          actions={
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={onToggleChaos}
                data-testid="card-btn-toggle-chaos"
                className={`min-h-[44px] rounded-full px-4 font-mono-micro transition-colors disabled:opacity-50 ${
                  chaosMode
                    ? "bg-[#E02424] text-white"
                    : "border border-[#F4F4F6]/20 text-[#F4F4F6] hover:border-[#E02424] hover:text-[#FF6B6B]"
                }`}
              >
                {chaosMode ? "CHAOS: ON" : "TOGGLE CHAOS"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onTriggerWorkerTick}
                data-testid="card-btn-worker-tick"
                className="min-h-[44px] rounded-full border border-[#F4F4F6]/20 px-4 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#5B7CFF] hover:text-[#5B7CFF] disabled:opacity-50"
              >
                WORKER TICK
              </button>
              {dlqCount > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onReplayFirstDlq}
                  data-testid="card-btn-replay-dlq"
                  className="min-h-[44px] rounded-full bg-[#E02424] px-4 font-mono-micro text-white transition-colors hover:bg-[#C21C1C] disabled:opacity-50"
                >
                  REPLAY DLQ
                </button>
              )}
            </>
          }
          footerStats={`DELIVERED ${metrics?.queue.delivered ?? 0} · RETRYING ${metrics?.queue.retrying ?? 0} · DLQ ${dlqCount}`}
        />
      </div>
    </div>
  );
}

function PipelineBar({
  label,
  count,
  total,
  colorClass,
}: {
  label: string;
  count: number;
  total: number;
  colorClass: string;
}) {
  const pct = count === 0 ? 4 : Math.max(8, Math.min(100, (count / total) * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#A1A1AA]">{label}</span>
        <span className="font-semibold text-[#F4F4F6]">{count}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#242430]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
