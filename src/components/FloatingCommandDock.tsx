"use client";

import type { RelayMetricsSnapshot } from "@/lib/types";
import type { PacketTone } from "./scene/scrollChoreography";

export interface LastActionFeedback {
  tone: PacketTone;
  headline: string;
  detail: string;
}

interface FloatingCommandDockProps {
  open: boolean;
  isDarkSurface: boolean;
  metrics: RelayMetricsSnapshot | null;
  busyAction: string | null;
  feedback: LastActionFeedback | null;
  onClose: () => void;
  onSendSingle: () => void;
  onTestIdempotencyReplay: () => void;
  onTestConflict409: () => void;
  onBurst20x: () => void;
  onToggleChaos: () => void;
  onTriggerWorkerTick: () => void;
  onReplayFirstDlq: () => void;
  onReset: () => void;
}

export function FloatingCommandDock({
  open,
  isDarkSurface,
  metrics,
  busyAction,
  feedback,
  onClose,
  onSendSingle,
  onTestIdempotencyReplay,
  onTestConflict409,
  onBurst20x,
  onToggleChaos,
  onTriggerWorkerTick,
  onReplayFirstDlq,
  onReset,
}: FloatingCommandDockProps) {
  const isBusy = busyAction !== null;
  const chaosMode = Boolean(metrics?.chaosMode);
  const dlqCount = metrics?.queue.deadLetter ?? 0;
  const tokensText = metrics
    ? `${metrics.bucket.tokens.toFixed(1)}/${metrics.bucket.capacity}`
    : "12.0/12";

  const shellTone = isDarkSurface
    ? "border-[#F4F4F6]/16 bg-[#131317]/95 text-[#F4F4F6]"
    : "border-[#0A0A0C]/14 bg-[#FFFFFF]/95 text-[#0A0A0C]";

  const secondaryBtn = isDarkSurface
    ? "border-[#F4F4F6]/16 bg-[#1C1C22] text-[#F4F4F6] hover:border-[#5B7CFF]"
    : "border-[#0A0A0C]/14 bg-[#F4F4F6] text-[#0A0A0C] hover:border-[#2447FF]";

  return (
    <div
      aria-label="Live Backend Simulator Command Dock"
      data-testid="floating-command-dock"
      aria-hidden={!open}
      className={`dock-spring fixed bottom-4 left-1/2 z-40 w-[calc(100vw-24px)] max-w-[940px] -translate-x-1/2 ${
        open
          ? "pointer-events-auto translate-y-0 opacity-100"
          : "pointer-events-none translate-y-8 opacity-0"
      }`}
    >
      <div
        className={`rounded-3xl border px-4 py-3.5 shadow-[0_24px_60px_-24px_rgba(10,10,12,0.45)] backdrop-blur-md sm:px-5 ${shellTone}`}
      >
        {/* Top Micro Telemetry Strip */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-current/10 pb-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-micro">
            <span
              className={`flex items-center gap-1.5 ${
                isDarkSurface ? "text-[#5B7CFF]" : "text-[#2447FF]"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              LIVE SIMULATOR
            </span>
            <span data-testid="hud-tokens">
              {tokensText} TKN
              {(metrics?.counters.rateLimited429 ?? 0) > 0
                ? ` · ${metrics?.counters.rateLimited429}X 429`
                : ""}
            </span>
            <span data-testid="hud-transactions">
              {metrics?.counters.uniqueTransactions ?? 0} TX
              {(metrics?.counters.idempotentReplays ?? 0) > 0
                ? ` · ${metrics?.counters.idempotentReplays} REPLAYS`
                : ""}
            </span>
            <span data-testid="hud-outbox">
              {metrics?.queue.pending ?? 0} Q · {metrics?.queue.delivered ?? 0} SENT
            </span>
            <span
              data-testid="hud-dlq"
              className={dlqCount > 0 ? "text-[#E02424]" : ""}
            >
              {dlqCount} DLQ
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            tabIndex={open ? 0 : -1}
            data-testid="btn-close-dock"
            aria-label="Close simulator dock"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-current/15 font-mono-tech text-xs hover:border-current/40"
          >
            ×
          </button>
        </div>

        {/* Action Pill Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onSendSingle}
            data-testid="btn-send-single"
            className="min-h-[44px] rounded-full bg-[#2447FF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1B39DB] disabled:opacity-50"
          >
            {busyAction === "single" ? "Sending..." : "Send 1x"}
          </button>

          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onTestIdempotencyReplay}
            data-testid="btn-idempotency-replay"
            className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 ${secondaryBtn}`}
          >
            {busyAction === "replay" ? "Replaying..." : "Replay 5x"}
          </button>

          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onTestConflict409}
            data-testid="btn-conflict-409"
            className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 ${secondaryBtn}`}
          >
            409 Conflict
          </button>

          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onBurst20x}
            data-testid="btn-burst-20x"
            className="min-h-[44px] rounded-full bg-[#D89B00] px-4 text-xs font-semibold text-[#0A0A0C] transition-colors hover:bg-[#E5A900] disabled:opacity-50"
          >
            {busyAction === "burst" ? "Bursting..." : "Burst 20x"}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={chaosMode}
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onToggleChaos}
            data-testid="btn-chaos-toggle"
            className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
              chaosMode
                ? "border-[#E02424] bg-[#E02424] text-white"
                : secondaryBtn
            }`}
          >
            Chaos: {chaosMode ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onTriggerWorkerTick}
            data-testid="btn-worker-tick"
            className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 ${secondaryBtn}`}
          >
            {busyAction === "tick" ? "Ticking..." : "Worker Tick"}
          </button>

          {dlqCount > 0 && (
            <button
              type="button"
              disabled={isBusy}
              tabIndex={open ? 0 : -1}
              onClick={onReplayFirstDlq}
              data-testid="btn-replay-dlq"
              className="min-h-[44px] rounded-full border border-[#E02424] bg-[#E02424] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#C21C1C] disabled:opacity-50"
            >
              Replay DLQ ({dlqCount})
            </button>
          )}

          <button
            type="button"
            disabled={isBusy}
            tabIndex={open ? 0 : -1}
            onClick={onReset}
            data-testid="btn-reset-sim"
            className="ml-auto min-h-[44px] rounded-full px-3 font-mono-micro opacity-70 transition-opacity hover:opacity-100 disabled:opacity-40"
          >
            RESET
          </button>
        </div>

        {/* Single-line real API feedback */}
        {feedback && (
          <div
            role="status"
            aria-live="polite"
            data-testid="sim-feedback-banner"
            className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-current/10 pt-2 font-mono-tech text-[11px]"
          >
            <span
              className={`font-semibold ${
                feedback.tone === "error"
                  ? "text-[#E02424]"
                  : feedback.tone === "warning"
                    ? "text-[#D89B00]"
                    : isDarkSurface
                      ? "text-[#5B7CFF]"
                      : "text-[#2447FF]"
              }`}
            >
              {feedback.headline}
            </span>
            <span className="opacity-75">{feedback.detail}</span>
          </div>
        )}
      </div>
    </div>
  );
}
