"use client";

import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import { MODULE_METADATA, ORDERED_MODULES } from "./scene/sceneLayout";

interface ModuleInspectorDrawerProps {
  selectedModule: ModuleId;
  metrics: RelayMetricsSnapshot | null;
  busyAction: string | null;
  onSelectModule: (id: ModuleId) => void;
  onReplayDlqId: (eventId: string) => void;
}

export function ModuleInspectorDrawer({
  selectedModule,
  metrics,
  busyAction,
  onSelectModule,
  onReplayDlqId,
}: ModuleInspectorDrawerProps) {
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
    <aside
      aria-label="Backend Module Inspector"
      data-testid="module-inspector"
      className="flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] lg:h-[62dvh] lg:min-h-[500px] lg:overflow-y-auto"
    >
      {/* Module Tab Strip */}
      <div
        role="tablist"
        aria-label="Select backend layer"
        className="grid grid-cols-4 border-b border-[var(--border-hairline)]"
      >
        {ORDERED_MODULES.map((mod) => {
          const active = mod.id === selectedModule;
          return (
            <button
              key={mod.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectModule(mod.id)}
              data-testid={`inspector-tab-${mod.id}`}
              className={`min-h-[42px] border-b-2 px-2 py-2 font-mono-tech text-[10px] font-semibold tracking-wider transition-colors ${
                active
                  ? "border-[var(--accent-cobalt)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                  : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {mod.index} {mod.shortLabel.split(" ")[0]}
            </button>
          );
        })}
      </div>

      {/* Selected Module Spec */}
      <div className="space-y-4 p-4">
        <div>
          <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--accent-cobalt)]">
            {activeMeta.layerName}
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {activeMeta.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            {activeMeta.subtitle}
          </p>
          <div className="mt-2.5 border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono-tech text-[11px] text-[var(--ink-primary)]">
            {activeMeta.sqlTechnique}
          </div>
        </div>

        {/* Module-Specific Live KPIs */}
        <div className="grid grid-cols-2 gap-2">
          {selectedModule === "gateway" && (
            <>
              <MetricBox
                label="Unique Tx Committed"
                value={String(metrics?.counters.uniqueTransactions ?? 0)}
              />
              <MetricBox
                label="Idempotent Replays"
                value={String(metrics?.counters.idempotentReplays ?? 0)}
              />
              <MetricBox
                label="409 Payload Conflicts"
                value={String(metrics?.counters.payloadConflicts ?? 0)}
              />
              <MetricBox
                label="429 Rejected"
                value={String(metrics?.counters.rateLimited429 ?? 0)}
              />
            </>
          )}
          {selectedModule === "limiter" && (
            <>
              <MetricBox
                label="Available Tokens"
                value={`${(metrics?.bucket.tokens ?? 12).toFixed(1)} / ${metrics?.bucket.capacity ?? 12}`}
              />
              <MetricBox
                label="Refill Rate"
                value={`${metrics?.bucket.refillRatePerSec ?? 2} tok/s`}
              />
              <MetricBox
                label="429 Responses"
                value={String(metrics?.counters.rateLimited429 ?? 0)}
              />
              <MetricBox
                label="Lock Strategy"
                value="FOR UPDATE"
              />
            </>
          )}
          {selectedModule === "outbox" && (
            <>
              <MetricBox
                label="Pending Events"
                value={String(metrics?.queue.pending ?? 0)}
              />
              <MetricBox
                label="Retrying Backoff"
                value={String(metrics?.queue.retrying ?? 0)}
              />
              <MetricBox
                label="Committed Rows"
                value={String(metrics?.counters.uniqueTransactions ?? 0)}
              />
              <MetricBox
                label="Total Outbox"
                value={String(metrics?.queue.total ?? 0)}
              />
            </>
          )}
          {selectedModule === "worker" && (
            <>
              <MetricBox
                label="HMAC Delivered"
                value={String(metrics?.queue.delivered ?? 0)}
              />
              <MetricBox
                label="Dead-Letter Queue"
                value={String(metrics?.queue.deadLetter ?? 0)}
                alert={dlqEvents.length > 0}
              />
              <MetricBox
                label="Retrying"
                value={String(metrics?.queue.retrying ?? 0)}
              />
              <MetricBox
                label="Sink Status"
                value={metrics?.chaosMode ? "503 CHAOS" : "200 OK"}
                alert={Boolean(metrics?.chaosMode)}
              />
            </>
          )}
        </div>

        {/* Dead-Letter Queue Interactive Replay List */}
        {dlqEvents.length > 0 && (
          <div className="border border-[var(--accent-crimson)] bg-[var(--accent-crimson-soft)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-crimson-ink)]">
                Dead-Letter Queue ({dlqEvents.length})
              </span>
            </div>
            <ul className="mt-2 space-y-2">
              {dlqEvents.slice(0, 4).map((ev) => (
                <li
                  key={ev.id}
                  data-testid={`dlq-item-${ev.id}`}
                  className="flex items-center justify-between gap-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono-tech text-[11px] font-semibold text-[var(--ink-primary)]">
                      {ev.id.slice(0, 8)} · {ev.eventType}
                    </div>
                    <div className="truncate text-[11px] text-[var(--accent-crimson-ink)]">
                      {ev.attempts}/{ev.maxAttempts} attempts · {ev.lastError ?? "503"}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => onReplayDlqId(ev.id)}
                    data-testid={`btn-replay-dlq-item`}
                    className="min-h-[34px] shrink-0 bg-[var(--accent-cobalt)] px-2.5 py-1 font-mono-tech text-[10px] font-semibold text-white hover:bg-[var(--accent-cobalt-hover)] disabled:opacity-50"
                  >
                    Replay
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Live Telemetry Log Stream */}
        <div>
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-secondary)]">
            <span>Recent Module Activity</span>
            <span>{visibleLogs.length} events</span>
          </div>
          {visibleLogs.length === 0 ? (
            <p className="mt-2 border border-dashed border-[var(--border-hairline)] p-3 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
              No backend events yet. Fire a single request or 20x burst to observe live state transitions.
            </p>
          ) : (
            <ul
              data-testid="activity-log-list"
              className="mt-2 max-h-[210px] divide-y divide-[var(--border-hairline)] overflow-y-auto border border-[var(--border-hairline)]"
            >
              {visibleLogs.map((log) => (
                <li key={log.id} className="px-2.5 py-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2 font-mono-tech">
                    <span
                      className={`font-semibold uppercase ${
                        log.kind === "dlq" || log.kind === "conflict"
                          ? "text-[var(--accent-crimson-ink)]"
                          : log.kind === "rate_limit" || log.kind === "retry"
                            ? "text-[var(--accent-amber-ink)]"
                            : "text-[var(--accent-cobalt)]"
                      }`}
                    >
                      {log.kind}
                      {log.httpStatus ? ` · ${log.httpStatus}` : ""}
                    </span>
                    <span className="text-[10px] text-[var(--ink-secondary)]">
                      {log.createdAt.slice(11, 19)}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words leading-snug text-[var(--ink-primary)]">
                    {log.summary}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}

function MetricBox({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  return (
    <div
      className={`border px-2.5 py-2 ${
        alert
          ? "border-[var(--accent-crimson)] bg-[var(--accent-crimson-soft)]"
          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
      }`}
    >
      <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
        {label}
      </div>
      <div
        className={`mt-0.5 font-mono-tech text-sm font-semibold ${
          alert ? "text-[var(--accent-crimson-ink)]" : "text-[var(--ink-primary)]"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
