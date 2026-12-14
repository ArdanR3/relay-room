"use client";

import { useEffect } from "react";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import { MODULE_METADATA, ORDERED_MODULES } from "./scene/scrollChoreography";

interface SlideOverInspectorProps {
  open: boolean;
  selectedModule: ModuleId;
  metrics: RelayMetricsSnapshot | null;
  busyAction: string | null;
  onSelectModule: (id: ModuleId) => void;
  onReplayDlqId: (eventId: string) => void;
  onClose: () => void;
}

export function SlideOverInspector({
  open,
  selectedModule,
  metrics,
  busyAction,
  onSelectModule,
  onReplayDlqId,
  onClose,
}: SlideOverInspectorProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const activeMeta = MODULE_METADATA[selectedModule];
  const filteredLogs = (metrics?.recentLogs ?? []).filter(
    (log) => log.module === selectedModule
  );
  const visibleLogs =
    filteredLogs.length > 0
      ? filteredLogs.slice(0, 8)
      : (metrics?.recentLogs ?? []).slice(0, 8);
  const dlqEvents = metrics?.dlqEvents ?? [];

  return (
    <>
      {/* Subtle scrim */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-[#0A0A0C]/45 transition-opacity duration-300 ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Architecture Module Inspector"
        aria-hidden={!open}
        data-testid="module-inspector"
        className={`drawer-spring fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] flex-col bg-[#0F0F14] text-[#F4F4F6] shadow-2xl ${
          open ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-full opacity-0"
        }`}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-[#F4F4F6]/12 px-6 py-5">
          <div>
            <div className="font-mono-micro text-[#5B7CFF]">
              ARCHITECTURE INSPECTOR
            </div>
            <div className="mt-1 text-base font-semibold tracking-[-0.02em]">
              Live Backend Internals
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            tabIndex={open ? 0 : -1}
            data-testid="btn-close-inspector"
            aria-label="Close inspector"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#F4F4F6]/18 font-mono-tech text-sm text-[#F4F4F6] transition-colors hover:border-[#F4F4F6]/50"
          >
            ×
          </button>
        </div>

        {/* 4 Module Tabs */}
        <div
          role="tablist"
          aria-label="Backend subsystems"
          className="grid grid-cols-4 border-b border-[#F4F4F6]/12"
        >
          {ORDERED_MODULES.map((mod) => {
            const active = mod.id === selectedModule;
            return (
              <button
                key={mod.id}
                type="button"
                role="tab"
                tabIndex={open ? 0 : -1}
                aria-selected={active}
                onClick={() => onSelectModule(mod.id)}
                data-testid={`inspector-tab-${mod.id}`}
                className={`min-h-[44px] border-b-2 px-2 py-2.5 font-mono-tech text-[10px] font-semibold tracking-wider transition-colors ${
                  active
                    ? "border-[#E5A900] bg-[#181820] text-[#F4F4F6]"
                    : "border-transparent text-[#A1A1AA] hover:text-[#F4F4F6]"
                }`}
              >
                {mod.index} {mod.shortLabel.split(" ")[0]}
              </button>
            );
          })}
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div>
            <div className="font-mono-micro text-[#E5A900]">
              {activeMeta.layerName}
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.03em]">
              {activeMeta.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
              {activeMeta.subtitle}
            </p>
          </div>

          {/* Real SQL / Concurrency Guard Preview */}
          <div>
            <div className="font-mono-micro text-[#A1A1AA]">
              ATOMIC PATTERN
            </div>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-[#17171E] p-4 font-mono-tech text-[11px] leading-relaxed text-[#E4E4EC]">
              <code>{activeMeta.sqlPreview}</code>
            </pre>
          </div>

          {/* Module-specific real metrics */}
          <div className="grid grid-cols-2 gap-3">
            {selectedModule === "gateway" && (
              <>
                <InspectorStat
                  label="Unique Transactions"
                  value={String(metrics?.counters.uniqueTransactions ?? 0)}
                />
                <InspectorStat
                  label="Idempotent Replays"
                  value={String(metrics?.counters.idempotentReplays ?? 0)}
                />
                <InspectorStat
                  label="409 Payload Conflicts"
                  value={String(metrics?.counters.payloadConflicts ?? 0)}
                />
                <InspectorStat
                  label="429 Rejected"
                  value={String(metrics?.counters.rateLimited429 ?? 0)}
                />
              </>
            )}
            {selectedModule === "limiter" && (
              <>
                <InspectorStat
                  label="Available Tokens"
                  value={`${(metrics?.bucket.tokens ?? 12).toFixed(1)} / ${metrics?.bucket.capacity ?? 12}`}
                />
                <InspectorStat
                  label="Refill Rate"
                  value={`${metrics?.bucket.refillRatePerSec ?? 2} tok/s`}
                />
                <InspectorStat
                  label="429 Rate Limited"
                  value={String(metrics?.counters.rateLimited429 ?? 0)}
                />
                <InspectorStat label="Row Lock" value="FOR UPDATE" />
              </>
            )}
            {selectedModule === "outbox" && (
              <>
                <InspectorStat
                  label="Pending Events"
                  value={String(metrics?.queue.pending ?? 0)}
                />
                <InspectorStat
                  label="Retrying Backoff"
                  value={String(metrics?.queue.retrying ?? 0)}
                />
                <InspectorStat
                  label="Committed Rows"
                  value={String(metrics?.counters.uniqueTransactions ?? 0)}
                />
                <InspectorStat
                  label="Total Outbox"
                  value={String(metrics?.queue.total ?? 0)}
                />
              </>
            )}
            {selectedModule === "worker" && (
              <>
                <InspectorStat
                  label="HMAC Delivered"
                  value={String(metrics?.queue.delivered ?? 0)}
                />
                <InspectorStat
                  label="Dead-Letter Queue"
                  value={String(metrics?.queue.deadLetter ?? 0)}
                  alert={dlqEvents.length > 0}
                />
                <InspectorStat
                  label="Retrying"
                  value={String(metrics?.queue.retrying ?? 0)}
                />
                <InspectorStat
                  label="Webhook Sink"
                  value={metrics?.chaosMode ? "503 CHAOS" : "200 OK"}
                  alert={Boolean(metrics?.chaosMode)}
                />
              </>
            )}
          </div>

          {/* Dead-Letter Queue Replay List */}
          {dlqEvents.length > 0 && (
            <div className="rounded-2xl border border-[#E02424]/45 bg-[#E02424]/12 p-4">
              <div className="font-mono-micro text-[#FF7A7A]">
                DEAD-LETTER QUEUE ({dlqEvents.length})
              </div>
              <ul className="mt-3 space-y-2">
                {dlqEvents.slice(0, 4).map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#0F0F14]/80 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono-tech text-[11px] font-semibold text-[#F4F4F6]">
                        {ev.id.slice(0, 12)} · {ev.attempts}/{ev.maxAttempts} attempts
                      </div>
                      <div className="truncate text-[11px] text-[#A1A1AA]">
                        {ev.lastError ?? "HTTP 503 downstream failure"}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      tabIndex={open ? 0 : -1}
                      onClick={() => onReplayDlqId(ev.id)}
                      className="min-h-[36px] shrink-0 rounded-full bg-[#E02424] px-3 font-mono-tech text-[10px] font-semibold text-white hover:bg-[#C21C1C] disabled:opacity-50"
                    >
                      REPLAY
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Live Event Stream */}
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono-micro text-[#A1A1AA]">
                RECENT LIVE EVENTS
              </span>
              <span className="font-mono-tech text-[10px] text-[#A1A1AA]">
                {metrics?.storageMode === "postgres"
                  ? "NEON POSTGRESQL"
                  : "LOCAL MUTEX STORE"}
              </span>
            </div>

            {visibleLogs.length === 0 ? (
              <p className="mt-3 rounded-xl bg-[#17171E] p-4 font-mono-tech text-xs text-[#A1A1AA]">
                No events recorded yet. Open SIMULATE or trigger an action in System Modules.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {visibleLogs.map((log) => (
                  <li
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-xl bg-[#17171E] px-3.5 py-2.5 font-mono-tech text-[11px]"
                  >
                    <span className="leading-snug text-[#E4E4EC]">
                      {log.summary}
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${
                        log.kind === "dlq" || log.kind === "conflict"
                          ? "text-[#FF6B6B]"
                          : log.kind === "rate_limit" || log.kind === "retry"
                            ? "text-[#E5A900]"
                            : "text-[#5B7CFF]"
                      }`}
                    >
                      {log.httpStatus ?? log.kind.toUpperCase()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

function InspectorStat({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  return (
    <div className="rounded-xl bg-[#17171E] px-4 py-3">
      <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[#A1A1AA]">
        {label}
      </div>
      <div
        className={`mt-1 font-mono-tech text-lg font-semibold ${
          alert ? "text-[#FF6B6B]" : "text-[#F4F4F6]"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
