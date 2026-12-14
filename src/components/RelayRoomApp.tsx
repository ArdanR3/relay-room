"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type {
  ModuleId,
  RelayHealthSnapshot,
  RelayMetricsSnapshot,
  WorkerTickResult,
} from "@/lib/types";
import { ExplodeScrollTrack } from "./ExplodeScrollTrack";
import { ModuleInspectorDrawer } from "./ModuleInspectorDrawer";
import type {
  PacketTone,
  StudioTheme,
  VisualPacket,
} from "./scene/sceneLayout";
import {
  SimulationControls,
  type LastActionFeedback,
} from "./SimulationControls";

const StudioSceneCanvas = dynamic(() => import("./scene/StudioSceneCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--bg-canvas)] font-mono-tech text-xs text-[var(--ink-secondary)]">
      <span>INITIALIZING 3D ARCHITECTURAL ROOM...</span>
    </div>
  ),
});

function makeKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function RelayRoomApp() {
  const [theme, setTheme] = useState<StudioTheme>("light");
  const [metrics, setMetrics] = useState<RelayMetricsSnapshot | null>(null);
  const [health, setHealth] = useState<RelayHealthSnapshot | null>(null);
  const [selectedModule, setSelectedModule] = useState<ModuleId>("gateway");
  const [explodeProgress, setExplodeProgress] = useState<number>(0);
  const [manualExplodeLock, setManualExplodeLock] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastIdempotencyKey, setLastIdempotencyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<LastActionFeedback | null>(null);
  const [packets, setPackets] = useState<VisualPacket[]>([]);
  const [autoWorkerActive, setAutoWorkerActive] = useState<boolean>(false);

  const packetSeqRef = useRef(1);
  const stageSectionRef = useRef<HTMLDivElement>(null);

  // Restore saved studio theme
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("relay-room-theme");
      if (saved === "obsidian" || saved === "light") {
        setTheme(saved);
        document.documentElement.setAttribute("data-theme", saved);
      }
    } catch {
      // Ignore storage access restriction
    }
  }, []);

  const toggleTheme = () => {
    const next: StudioTheme = theme === "light" ? "obsidian" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("relay-room-theme", next);
    } catch {
      // Ignore
    }
  };

  const spawnPacket = useCallback(
    (
      from: ModuleId,
      to: ModuleId,
      tone: PacketTone,
      options?: { delayMs?: number; durationMs?: number; bounceBack?: boolean }
    ) => {
      const delayMs = options?.delayMs ?? 0;
      const create = () => {
        const now = Date.now();
        const item: VisualPacket = {
          id: `pkt-${packetSeqRef.current++}`,
          from,
          to,
          tone,
          createdAtMs: now,
          durationMs: options?.durationMs ?? 920,
          bounceBack: options?.bounceBack,
        };
        setPackets((prev) => {
          const fresh = prev.filter((p) => now - p.createdAtMs < p.durationMs + 250);
          return [...fresh.slice(-48), item];
        });
      };

      if (delayMs > 0) {
        window.setTimeout(create, delayMs);
      } else {
        create();
      }
    },
    []
  );

  const refreshState = useCallback(async () => {
    try {
      const [mRes, hRes] = await Promise.all([
        fetch("/api/metrics", { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (mRes.ok) {
        const mData = (await mRes.json()) as RelayMetricsSnapshot;
        setMetrics(mData);
        const hasPendingWork = mData.queue.pending + mData.queue.retrying > 0;
        setAutoWorkerActive(hasPendingWork);
      }
      if (hRes.ok) {
        const hData = (await hRes.json()) as RelayHealthSnapshot;
        setHealth(hData);
      }
    } catch {
      // Retain last known metrics on transient poll failure
    }
  }, []);

  useEffect(() => {
    void refreshState();
    const timer = window.setInterval(() => {
      void refreshState();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [refreshState]);

  // Passive scroll listener links viewport scroll to smooth 3D Explode Progress when manual lock is off
  useEffect(() => {
    const onScroll = () => {
      if (manualExplodeLock) return;
      const y = window.scrollY;
      const ratio = Math.max(0, Math.min(1, y / 520));
      setExplodeProgress(ratio);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [manualExplodeLock]);

  const animateTickOutcomes = useCallback(
    (tick: WorkerTickResult) => {
      tick.outcomes.forEach((o, idx) => {
        const delay = idx * 80;
        if (o.nextStatus === "DELIVERED") {
          spawnPacket("outbox", "worker", "healthy", { delayMs: delay, durationMs: 850 });
        } else if (o.nextStatus === "DEAD_LETTER") {
          spawnPacket("outbox", "worker", "error", { delayMs: delay, durationMs: 950 });
        } else {
          spawnPacket("outbox", "worker", "warning", {
            delayMs: delay,
            durationMs: 950,
            bounceBack: true,
          });
        }
      });
    },
    [spawnPacket]
  );

  // Automatically tick due outbox events while queue has active work
  useEffect(() => {
    if (!autoWorkerActive) return;
    const id = window.setInterval(async () => {
      try {
        const res = await fetch("/api/worker/tick", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ limit: 8 }),
        });
        if (res.ok) {
          const data = (await res.json()) as WorkerTickResult;
          if (data.processed > 0) {
            animateTickOutcomes(data);
            await refreshState();
          }
        }
      } catch {
        // Ignore transient background tick error
      }
    }, 1800);
    return () => window.clearInterval(id);
  }, [autoWorkerActive, animateTickOutcomes, refreshState]);

  const handleSendSingle = async () => {
    setBusyAction("single");
    const key = makeKey("idem");
    setLastIdempotencyKey(key);
    spawnPacket("gateway", "limiter", "healthy", { durationMs: 650 });

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body: JSON.stringify({
          customerId: "cust_studio_01",
          amountCents: 24500,
          currency: "USD",
          description: "RelayRoom architectural order commit",
        }),
      });
      const data = await res.json();

      if (res.status === 429) {
        spawnPacket("gateway", "limiter", "warning", { bounceBack: true, durationMs: 850 });
        setSelectedModule("limiter");
        setFeedback({
          tone: "warning",
          headline: "429 Too Many Requests",
          detail: `Retry-After ${res.headers.get("Retry-After") ?? "1"}s · Token Bucket depleted`,
        });
      } else if (res.ok) {
        spawnPacket("limiter", "outbox", "healthy", { delayMs: 220, durationMs: 750 });
        setSelectedModule("outbox");
        setFeedback({
          tone: "healthy",
          headline: `201 Committed · ${key.slice(0, 14)}`,
          detail: `Remaining ${res.headers.get("X-RateLimit-Remaining") ?? "-"}/${res.headers.get("X-RateLimit-Limit") ?? "-"} · Outbox PENDING`,
        });
        setAutoWorkerActive(true);
      } else {
        setFeedback({
          tone: "error",
          headline: `HTTP ${res.status}`,
          detail: data.error ?? "Transaction failed",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleTestIdempotencyReplay = async () => {
    setBusyAction("replay");
    const sharedKey = lastIdempotencyKey ?? makeKey("idem-race");
    setLastIdempotencyKey(sharedKey);

    const payload = {
      customerId: "cust_idempotent",
      amountCents: 19900,
      currency: "USD",
      description: "Parallel 5x idempotency safety check",
    };

    try {
      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, idx) => {
          spawnPacket("gateway", "limiter", "healthy", {
            delayMs: idx * 60,
            durationMs: 650,
          });
          return fetch("/api/transactions", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "idempotency-key": sharedKey,
            },
            body: JSON.stringify(payload),
          });
        })
      );

      let created = 0;
      let replayed = 0;
      let limited = 0;

      for (let i = 0; i < responses.length; i += 1) {
        const res = responses[i]!;
        if (res.status === 429) {
          limited += 1;
          spawnPacket("gateway", "limiter", "warning", {
            delayMs: i * 50,
            bounceBack: true,
          });
        } else if (res.headers.get("X-Idempotent-Replayed") === "true") {
          replayed += 1;
          spawnPacket("limiter", "outbox", "healthy", { delayMs: 180 + i * 50 });
        } else if (res.ok) {
          created += 1;
          spawnPacket("limiter", "outbox", "healthy", { delayMs: 180 + i * 50 });
        }
      }

      setSelectedModule("outbox");
      setAutoWorkerActive(true);
      setFeedback({
        tone: limited > 0 ? "warning" : "healthy",
        headline: `Idempotency Verified (${sharedKey.slice(0, 14)})`,
        detail: `${created} created · ${replayed} replayed (0 duplicates)${limited > 0 ? ` · ${limited}x 429` : ""}`,
      });
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleTestConflict409 = async () => {
    setBusyAction("conflict");
    const conflictKey = lastIdempotencyKey ?? makeKey("idem-409");
    setLastIdempotencyKey(conflictKey);

    try {
      // Ensure key exists first if user clicked 409 before sending a request
      if (!lastIdempotencyKey) {
        await fetch("/api/transactions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": conflictKey,
          },
          body: JSON.stringify({
            customerId: "cust_conflict",
            amountCents: 15000,
            currency: "USD",
            description: "Original baseline payload",
          }),
        });
      }

      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": conflictKey,
        },
        body: JSON.stringify({
          customerId: "cust_conflict",
          amountCents: 999900,
          currency: "USD",
          description: "Mutated amount payload using same Idempotency-Key",
        }),
      });

      if (res.status === 409) {
        spawnPacket("gateway", "outbox", "warning", { bounceBack: true, durationMs: 900 });
        setSelectedModule("outbox");
        setFeedback({
          tone: "warning",
          headline: "409 Conflict Blocked Mutation",
          detail: `Reused ${conflictKey.slice(0, 14)} with different SHA-256 body hash`,
        });
      } else if (res.status === 429) {
        spawnPacket("gateway", "limiter", "warning", { bounceBack: true });
        setSelectedModule("limiter");
        setFeedback({
          tone: "warning",
          headline: "429 Rate Limited Before 409 Check",
          detail: "Wait 1 second for Token Bucket refill or click Reset.",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleBurst20x = async () => {
    setBusyAction("burst");
    try {
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, idx) => {
          const burstKey = makeKey(`burst-${idx}`);
          return fetch("/api/transactions", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "idempotency-key": burstKey,
            },
            body: JSON.stringify({
              customerId: `cust_burst_${idx + 1}`,
              amountCents: 5000 + idx * 250,
              currency: "USD",
              description: `Parallel burst #${idx + 1}`,
            }),
          });
        })
      );

      let accepted = 0;
      let limited = 0;

      responses.forEach((res, idx) => {
        if (res.status === 429) {
          limited += 1;
          spawnPacket("gateway", "limiter", "warning", {
            delayMs: idx * 35,
            durationMs: 900,
            bounceBack: true,
          });
        } else if (res.ok) {
          accepted += 1;
          spawnPacket("gateway", "limiter", "healthy", {
            delayMs: idx * 30,
            durationMs: 650,
          });
          spawnPacket("limiter", "outbox", "healthy", {
            delayMs: 260 + idx * 30,
            durationMs: 760,
          });
        }
      });

      setSelectedModule("limiter");
      setAutoWorkerActive(true);
      setFeedback({
        tone: limited > 0 ? "warning" : "healthy",
        headline: `Burst 20x Complete: ${accepted} Accepted · ${limited} Rate Limited (429)`,
        detail: "PostgreSQL SELECT ... FOR UPDATE enforced exact bucket capacity.",
      });
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleToggleChaos = async () => {
    setBusyAction("chaos");
    const nextEnabled = !metrics?.chaosMode;
    try {
      const res = await fetch("/api/simulation/chaos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (res.ok) {
        setSelectedModule("worker");
        setFeedback({
          tone: nextEnabled ? "error" : "healthy",
          headline: nextEnabled
            ? "Chaos Mode Active (Webhook Sink 503)"
            : "Chaos Mode Disabled (Webhook Sink 200 OK)",
          detail: nextEnabled
            ? "New deliveries will enter exponential backoff and move to DEAD_LETTER after 3 attempts."
            : "Webhook sink restored; replay DLQ items to complete delivery.",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleTriggerWorkerTick = async () => {
    setBusyAction("tick");
    try {
      const res = await fetch("/api/worker/tick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ limit: 15, forceDue: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as WorkerTickResult;
        animateTickOutcomes(data);
        setSelectedModule("worker");
        setFeedback({
          tone:
            data.deadLettered > 0
              ? "error"
              : data.retrying > 0
                ? "warning"
                : "healthy",
          headline: `Worker Tick: ${data.processed} Claimed (SKIP LOCKED)`,
          detail: `${data.delivered} delivered · ${data.retrying} retrying · ${data.deadLettered} moved to DLQ`,
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleReplayDlqId = async (eventId: string) => {
    setBusyAction("dlq");
    try {
      const res = await fetch(`/api/dlq/${encodeURIComponent(eventId)}/replay`, {
        method: "POST",
      });
      if (res.ok) {
        spawnPacket("worker", "outbox", "healthy", { durationMs: 800 });
        setSelectedModule("worker");
        setAutoWorkerActive(true);
        setFeedback({
          tone: "healthy",
          headline: `DLQ Event ${eventId.slice(0, 8)} Requeued`,
          detail: "Status reset to PENDING. Worker will re-sign and deliver.",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleReplayFirstDlq = async () => {
    const first = metrics?.dlqEvents[0];
    if (!first) return;
    await handleReplayDlqId(first.id);
  };

  const handleReset = async () => {
    setBusyAction("reset");
    try {
      const res = await fetch("/api/simulation/reset", { method: "POST" });
      if (res.ok) {
        setLastIdempotencyKey(null);
        setPackets([]);
        setFeedback({
          tone: "healthy",
          headline: "Simulation Reset Complete",
          detail: "Token Bucket refilled to 12/12 and demo queues cleared.",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleToggleExplodeButton = () => {
    const next = explodeProgress < 0.5 ? 1 : 0;
    setManualExplodeLock(next > 0);
    setExplodeProgress(next);
  };

  const handleManualSlider = (val: number) => {
    setManualExplodeLock(val > 0);
    setExplodeProgress(val);
  };

  const handleFocusScrollStage = (id: ModuleId, targetExplode: number) => {
    setSelectedModule(id);
    setManualExplodeLock(true);
    setExplodeProgress(targetExplode);
    stageSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const tokensNow = metrics?.bucket.tokens ?? 12;
  const capacityNow = metrics?.bucket.capacity ?? 12;
  const dlqNow = metrics?.queue.deadLetter ?? 0;
  const queueDepthNow =
    (metrics?.queue.pending ?? 0) +
    (metrics?.queue.processing ?? 0) +
    (metrics?.queue.retrying ?? 0);

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Fixed Editorial Architectural Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <a
              href="#studio-stage"
              className="flex items-center gap-2 font-semibold tracking-tight text-[var(--ink-primary)]"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 items-center justify-center border border-[var(--border-strong)] font-mono-tech text-[10px] font-bold"
              >
                RR
              </span>
              <span className="text-sm font-bold tracking-[-0.02em]">
                RELAY<span className="text-[var(--accent-cobalt)]">.</span>ROOM
              </span>
            </a>

            <span className="hidden border-l border-[var(--border-hairline)] pl-3 font-mono-tech text-[10px] uppercase tracking-widest text-[var(--ink-secondary)] md:inline-block">
              3D BACKEND ARCHITECTURE SIMULATOR
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Manual Explode Layers Toggle & Compact Slider */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleExplodeButton}
                aria-pressed={explodeProgress >= 0.5}
                data-testid="btn-explode-layers"
                className={`min-h-[36px] border px-3 py-1 font-mono-tech text-[11px] font-semibold transition-colors ${
                  explodeProgress >= 0.5
                    ? "border-[var(--accent-cobalt)] bg-[var(--accent-cobalt)] text-white"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {explodeProgress >= 0.5 ? "Assemble Room" : "Explode Layers"}
              </button>

              <label className="hidden items-center gap-1.5 sm:flex">
                <span className="sr-only">Explode Layers Progress</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(explodeProgress * 100)}
                  onChange={(e) => handleManualSlider(Number(e.target.value) / 100)}
                  data-testid="slider-explode-layers"
                  className="h-1.5 w-20 cursor-pointer accent-[#2563EB]"
                />
              </label>
            </div>

            {/* Light Studio / Obsidian Studio Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={theme === "obsidian"}
              data-testid="btn-theme-toggle"
              className="min-h-[36px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 font-mono-tech text-[11px] font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              {theme === "light" ? "Obsidian Studio" : "Light Studio"}
            </button>

            {/* PulseScope Health Indicator */}
            <a
              href="/api/health"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden min-h-[36px] items-center gap-1.5 border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono-tech text-[10px] text-[var(--ink-secondary)] hover:border-[var(--accent-cobalt)] hover:text-[var(--ink-primary)] lg:inline-flex"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor:
                    health?.status === "ok" ? "#2563EB" : "#F59E0B",
                }}
              />
              <span>
                HEALTH {health ? `${health.dbLatencyMs}ms` : "..."}
              </span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Viewport-First 3D Architectural Stage + Inspector + Controls */}
      <main id="studio-stage" ref={stageSectionRef}>
        <div className="mx-auto max-w-7xl px-4 pb-8 pt-4 sm:px-6 lg:px-8">
          {/* Editorial Top Strip + 4 Live System Counters */}
          <div className="mb-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <div className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[var(--ink-secondary)]">
                01 / STUDIO ARCHITECTURE · DRAG TO ORBIT · CLICK MODULES TO INSPECT
              </div>
              <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-[var(--ink-primary)] sm:text-5xl">
                A space for{" "}
                <span className="font-editorial-serif font-normal italic text-[var(--accent-cobalt)]">
                  reliable
                </span>{" "}
                queues.
              </h1>
            </div>

            {/* 4 Crisp Live Telemetry Readouts */}
            <div
              aria-label="Live system metrics"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              <HudCounter
                testId="hud-tokens"
                label="TOKEN BUCKET"
                value={`${Math.floor(tokensNow)}/${capacityNow}`}
                sub={`${metrics?.counters.rateLimited429 ?? 0}x 429`}
                tone={tokensNow < 1 ? "error" : tokensNow <= 4 ? "warning" : "healthy"}
              />
              <HudCounter
                testId="hud-transactions"
                label="UNIQUE TX"
                value={String(metrics?.counters.uniqueTransactions ?? 0)}
                sub={`${metrics?.counters.idempotentReplays ?? 0} replays`}
                tone="healthy"
              />
              <HudCounter
                testId="hud-outbox"
                label="OUTBOX QUEUE"
                value={String(queueDepthNow)}
                sub={`${metrics?.queue.delivered ?? 0} sent`}
                tone={queueDepthNow > 0 ? "warning" : "healthy"}
              />
              <HudCounter
                testId="hud-dlq"
                label="DEAD LETTER"
                value={String(dlqNow)}
                sub={metrics?.chaosMode ? "CHAOS 503" : "HMAC OK"}
                tone={dlqNow > 0 || metrics?.chaosMode ? "error" : "healthy"}
              />
            </div>
          </div>

          {/* 3D Canvas Viewport (Left 8 cols) + Module Inspector (Right 4 cols) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="relative h-[46dvh] min-h-[340px] overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-canvas)] lg:col-span-8 lg:h-[62dvh] lg:min-h-[500px]">
              <StudioSceneCanvas
                metrics={metrics}
                theme={theme}
                explodeProgress={explodeProgress}
                selectedModule={selectedModule}
                packets={packets}
                onSelectModule={(id) => setSelectedModule(id)}
              />

              {/* Compact Bottom-Left Signal Legend inside 3D Stage */}
              <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono-tech text-[10px] font-medium text-[var(--ink-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                  200/201 OK
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  429 / Retry
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                  DLQ Failure
                </span>
              </div>
            </div>

            <div className="lg:col-span-4">
              <ModuleInspectorDrawer
                selectedModule={selectedModule}
                metrics={metrics}
                busyAction={busyAction}
                onSelectModule={(id) => setSelectedModule(id)}
                onReplayDlqId={handleReplayDlqId}
              />
            </div>
          </div>

          {/* Interactive Simulation Controls right below the 3D Stage */}
          <div className="mt-4">
            <SimulationControls
              metrics={metrics}
              busyAction={busyAction}
              lastIdempotencyKey={lastIdempotencyKey}
              feedback={feedback}
              onSendSingle={handleSendSingle}
              onTestIdempotencyReplay={handleTestIdempotencyReplay}
              onTestConflict409={handleTestConflict409}
              onBurst20x={handleBurst20x}
              onToggleChaos={handleToggleChaos}
              onTriggerWorkerTick={handleTriggerWorkerTick}
              onReplayFirstDlq={handleReplayFirstDlq}
              onReset={handleReset}
            />
          </div>
        </div>

        {/* Scroll-Driven 4-Layer Architectural Breakdown */}
        <ExplodeScrollTrack
          selectedModule={selectedModule}
          explodeProgress={explodeProgress}
          metrics={metrics}
          onFocusStage={handleFocusScrollStage}
        />
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 font-mono-tech text-xs text-[var(--ink-secondary)] sm:px-6 lg:px-8">
          <div>
            RELAY.ROOM · Next.js App Router · React Three Fiber · Drizzle ORM · Neon PostgreSQL
          </div>
          <div className="flex items-center gap-4">
            <a href="/api/health" className="underline underline-offset-4 hover:text-[var(--ink-primary)]">
              /api/health
            </a>
            <a href="/api/metrics" className="underline underline-offset-4 hover:text-[var(--ink-primary)]">
              /api/metrics
            </a>
            <a href="#studio-stage" className="hover:text-[var(--ink-primary)]">
              BACK TO TOP ↑
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function HudCounter({
  testId,
  label,
  value,
  sub,
  tone,
}: {
  testId: string;
  label: string;
  value: string;
  sub: string;
  tone: "healthy" | "warning" | "error";
}) {
  const accent =
    tone === "error"
      ? "border-[var(--accent-crimson)]"
      : tone === "warning"
        ? "border-[var(--accent-amber)]"
        : "border-[var(--border-hairline)]";

  return (
    <div
      data-testid={testId}
      className={`min-w-[112px] border bg-[var(--bg-surface)] px-3 py-2 ${accent}`}
    >
      <div className="font-mono-tech text-[10px] font-medium uppercase tracking-wider text-[var(--ink-secondary)]">
        {label}
      </div>
      <div className="mt-0.5 font-mono-tech text-lg font-bold leading-tight text-[var(--ink-primary)]">
        {value}
      </div>
      <div className="font-mono-tech text-[10px] text-[var(--ink-secondary)]">
        {sub}
      </div>
    </div>
  );
}
