"use client";

import type { RelayMetricsSnapshot } from "@/lib/types";

export interface LastActionFeedback {
  tone: "healthy" | "warning" | "error";
  headline: string;
  detail: string;
}

interface SimulationControlsProps {
  metrics: RelayMetricsSnapshot | null;
  busyAction: string | null;
  lastIdempotencyKey: string | null;
  feedback: LastActionFeedback | null;
  onSendSingle: () => void;
  onTestIdempotencyReplay: () => void;
  onTestConflict409: () => void;
  onBurst20x: () => void;
  onToggleChaos: () => void;
  onTriggerWorkerTick: () => void;
  onReplayFirstDlq: () => void;
  onReset: () => void;
}

export function SimulationControls({
  metrics,
  busyAction,
  lastIdempotencyKey,
  feedback,
  onSendSingle,
  onTestIdempotencyReplay,
  onTestConflict409,
  onBurst20x,
  onToggleChaos,
  onTriggerWorkerTick,
  onReplayFirstDlq,
  onReset,
}: SimulationControlsProps) {
  const chaosMode = Boolean(metrics?.chaosMode);
  const dlqCount = metrics?.queue.deadLetter ?? 0;
  const queuedCount =
    (metrics?.queue.pending ?? 0) + (metrics?.queue.retrying ?? 0);
  const isBusy = busyAction !== null;

  return (
    <section
      aria-label="Simulation Control Deck"
      data-testid="simulation-controls"
      className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 shadow-[var(--shadow-card)] sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-secondary)]">
            TRAFFIC &amp; FAULT INJECTION DECK
          </span>
          <span className="cursor-block" aria-hidden="true" />
        </div>

        <div className="flex items-center gap-2 font-mono-tech text-[11px]">
          <span className="text-[var(--ink-secondary)]">
            {metrics?.storageMode === "postgres" ? "NEON POSTGRESQL" : "ISOLATED MEMORY FALLBACK"}
          </span>
          <button
            type="button"
            onClick={onReset}
            disabled={isBusy}
            data-testid="btn-reset-sim"
            className="min-h-[32px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Primary Action Grid */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
        <button
          type="button"
          onClick={onSendSingle}
          disabled={isBusy}
          data-testid="btn-send-single"
          className="min-h-[44px] bg-[var(--accent-cobalt)] px-4 py-2 text-xs font-semibold tracking-wide text-white transition-colors hover:bg-[var(--accent-cobalt-hover)] disabled:opacity-55"
        >
          {busyAction === "single" ? "Sending..." : "Send Single Request"}
        </button>

        <button
          type="button"
          onClick={onTestIdempotencyReplay}
          disabled={isBusy}
          data-testid="btn-idempotency-replay"
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-55"
        >
          {busyAction === "replay"
            ? "Replaying 5x..."
            : "Test Idempotency Replay (5x)"}
        </button>

        <button
          type="button"
          onClick={onTestConflict409}
          disabled={isBusy}
          data-testid="btn-conflict-409"
          title={
            lastIdempotencyKey
              ? `Reuse ${lastIdempotencyKey} with mutated amountCents to trigger 409`
              : "Creates a key then mutates payload to trigger 409 Conflict"
          }
          className="min-h-[44px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-amber)] disabled:opacity-55"
        >
          {busyAction === "conflict" ? "Testing 409..." : "Payload Mismatch (409)"}
        </button>

        <button
          type="button"
          onClick={onBurst20x}
          disabled={isBusy}
          data-testid="btn-burst-20x"
          className="min-h-[44px] border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] transition-colors hover:brightness-95 disabled:opacity-55"
        >
          {busyAction === "burst" ? "Firing 20x..." : "Burst 20x Parallel"}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={chaosMode}
          onClick={onToggleChaos}
          disabled={isBusy}
          data-testid="btn-chaos-toggle"
          className={`min-h-[44px] border px-3.5 py-2 font-mono-tech text-xs font-semibold transition-colors disabled:opacity-55 ${
            chaosMode
              ? "border-[var(--accent-crimson)] bg-[var(--accent-crimson)] text-white"
              : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent-crimson)]"
          }`}
        >
          Chaos Mode: {chaosMode ? "ON (503)" : "OFF"}
        </button>

        <button
          type="button"
          onClick={onTriggerWorkerTick}
          disabled={isBusy}
          data-testid="btn-worker-tick"
          className="min-h-[44px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--accent-cobalt)] disabled:opacity-55"
        >
          {busyAction === "tick"
            ? "Ticking..."
            : `Trigger Worker Tick${queuedCount > 0 ? ` (${queuedCount})` : ""}`}
        </button>

        {dlqCount > 0 && (
          <button
            type="button"
            onClick={onReplayFirstDlq}
            disabled={isBusy}
            data-testid="btn-replay-dlq"
            className="min-h-[44px] border border-[var(--accent-crimson)] bg-[var(--accent-crimson-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-crimson-ink)] transition-colors hover:brightness-95 disabled:opacity-55"
          >
            {busyAction === "dlq" ? "Replaying..." : `Replay DLQ (${dlqCount})`}
          </button>
        )}
      </div>

      {/* Live Action Telemetry Readout */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          data-testid="sim-feedback-banner"
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 border px-3 py-2 text-xs ${
            feedback.tone === "error"
              ? "border-[var(--accent-crimson)] bg-[var(--accent-crimson-soft)] text-[var(--accent-crimson-ink)]"
              : feedback.tone === "warning"
                ? "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber-ink)]"
                : "border-[var(--accent-cobalt)] bg-[var(--accent-cobalt-soft)] text-[var(--accent-cobalt-ink)]"
          }`}
        >
          <span className="font-semibold">{feedback.headline}</span>
          <span className="font-mono-tech text-[11px]">{feedback.detail}</span>
        </div>
      )}
    </section>
  );
}
