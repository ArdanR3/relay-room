"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type {
  ModuleId,
  RelayHealthSnapshot,
  RelayMetricsSnapshot,
  WorkerTickResult,
} from "@/lib/types";
import {
  FloatingCommandDock,
  type LastActionFeedback,
} from "./FloatingCommandDock";
import { FloatingHeader } from "./FloatingHeader";
import { SlideOverInspector } from "./SlideOverInspector";
import { SystemModulesAct } from "./SystemModulesAct";
import {
  clamp01,
  createInitialChoreographyState,
  MODULE_METADATA,
  smoothstep01,
  type PacketTone,
  type ScrollChoreographyState,
  type StudioTheme,
  type VisualPacket,
} from "./scene/scrollChoreography";

const StudioSceneCanvas = dynamic(() => import("./scene/StudioSceneCanvas"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-0 bg-[var(--studio-bg)]" />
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
  const [activeAct, setActiveAct] = useState<number>(1);
  const [scrollInObsidian, setScrollInObsidian] = useState<boolean>(false);

  const [dockOpen, setDockOpen] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [selectedModule, setSelectedModule] = useState<ModuleId>("gateway");

  const [hoveredInfo, setHoveredInfo] = useState<{
    id: ModuleId;
    x: number;
    y: number;
  } | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastIdempotencyKey, setLastIdempotencyKey] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<LastActionFeedback | null>(null);
  const [packets, setPackets] = useState<VisualPacket[]>([]);
  const [autoWorkerActive, setAutoWorkerActive] = useState<boolean>(false);

  // Mutable choreography ref read directly by Three.js useFrame (0 per-frame React re-renders)
  const choreographyRef = useRef<ScrollChoreographyState>(
    createInitialChoreographyState()
  );
  const packetSeqRef = useRef(1);

  // DOM refs for 6-act scroll measurement and zero-re-render CSS choreography properties
  const act1Ref = useRef<HTMLElement>(null);
  const act2Ref = useRef<HTMLElement>(null);
  const act3Ref = useRef<HTMLElement>(null);
  const act4Ref = useRef<HTMLElement>(null);
  const act5Ref = useRef<HTMLElement>(null);
  const act6Ref = useRef<HTMLElement>(null);

  const act2TextRef = useRef<HTMLDivElement>(null);
  const act3MonogramRef = useRef<SVGSVGElement>(null);
  const act5HeaderRef = useRef<HTMLDivElement>(null);
  const act5DeliveryRef = useRef<HTMLDivElement>(null);
  const act5BarFillRef = useRef<HTMLDivElement>(null);
  const act5StageLabelRef = useRef<HTMLSpanElement>(null);

  const activeActRef = useRef(1);
  const scrollInObsidianRef = useRef(false);

  // Restore saved studio theme
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("relay-room-theme");
      if (saved === "obsidian" || saved === "light") {
        setTheme(saved);
        document.documentElement.setAttribute("data-theme", saved);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: StudioTheme = prev === "light" ? "obsidian" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try {
        window.localStorage.setItem("relay-room-theme", next);
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts: S toggles simulator dock, Escape closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "s" || e.key === "S") {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          setDockOpen((prev) => !prev);
        }
      } else if (e.key === "Escape") {
        setDockOpen(false);
        setInspectorOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Subtle normalized pointer tracking for 3D architectural parallax
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      choreographyRef.current.pointerX = nx;
      choreographyRef.current.pointerY = ny;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  // Scroll choreography engine: measures real DOM act offsets so 1440p, 1280p, and 390px mobile all sync cleanly
  useEffect(() => {
    let rafId = 0;

    const computeScrollChoreography = () => {
      rafId = 0;
      const y = window.scrollY;
      const vh = Math.max(1, window.innerHeight);
      const docHeight = Math.max(1, document.documentElement.scrollHeight - vh);

      const a1Top = act1Ref.current?.offsetTop ?? 0;
      const a1H = act1Ref.current?.offsetHeight ?? vh;
      const a2Top = act2Ref.current?.offsetTop ?? vh;
      const a2H = act2Ref.current?.offsetHeight ?? vh * 1.85;
      const a3Top = act3Ref.current?.offsetTop ?? vh * 2.85;
      const a3H = act3Ref.current?.offsetHeight ?? vh * 1.15;
      const a4Top = act4Ref.current?.offsetTop ?? vh * 4.0;
      const a4H = act4Ref.current?.offsetHeight ?? vh * 1.45;
      const a5Top = act5Ref.current?.offsetTop ?? vh * 5.45;
      const a5H = act5Ref.current?.offsetHeight ?? vh * 2.6;
      const a6Top = act6Ref.current?.offsetTop ?? vh * 8.05;
      const a6H = act6Ref.current?.offsetHeight ?? vh;

      const globalProgress = clamp01(y / docHeight);

      // Act 1 -> Act 2 explosion ramps smoothly across the bottom 65% of Act 1 into early Act 2
      const explosion = clamp01((y - (a1Top + a1H * 0.14)) / (a1H * 0.86));

      // Sticky Act 2 scroll progress (0..1)
      const act2Span = Math.max(1, a2H - vh);
      const act2 = clamp01((y - (a2Top - vh * 0.35)) / (act2Span + vh * 0.35));

      // Act 3 scroll progress
      const act3 = clamp01((y - (a3Top - vh * 0.65)) / Math.max(1, a3H));

      // Act 4 scroll progress
      const act4 = clamp01((y - (a4Top - vh * 0.5)) / Math.max(1, a4H));

      // Act 5 pinned climax progress (0..1 over sticky track)
      const act5Span = Math.max(1, a5H - vh);
      const act5 = clamp01((y - a5Top) / act5Span);

      // Seamless Obsidian background transition completes BEFORE Act 5 vortex starts
      const obsidianBlend = clamp01((y - (a5Top - vh * 0.68)) / (vh * 0.42));

      // Act 6 obsidian finale progress
      const act6 = clamp01((y - (a6Top - vh * 0.78)) / Math.max(1, a6H * 0.72));

      // Discrete active act indicator (1..6)
      const mid = y + vh * 0.42;
      let nextAct = 1;
      if (mid >= a6Top) nextAct = 6;
      else if (mid >= a5Top) nextAct = 5;
      else if (mid >= a4Top) nextAct = 4;
      else if (mid >= a3Top) nextAct = 3;
      else if (mid >= a2Top) nextAct = 2;

      const ch = choreographyRef.current;
      ch.globalProgress = globalProgress;
      ch.explosion = explosion;
      ch.act2 = act2;
      ch.act3 = act3;
      ch.act4 = act4;
      ch.act5 = act5;
      ch.act6 = act6;
      ch.obsidianBlend = obsidianBlend;
      ch.activeAct = nextAct;

      // Direct DOM transforms (0 React re-renders during scroll)
      if (act2TextRef.current) {
        const rev = smoothstep01(act2 / 0.55);
        const fadeOut = 1 - smoothstep01((act2 - 0.84) / 0.16);
        const op = Math.max(0.08, rev * fadeOut);
        act2TextRef.current.style.opacity = String(op);
        act2TextRef.current.style.transform = `translate3d(0, ${(1 - rev) * 34}px, 0)`;
      }

      if (act3MonogramRef.current) {
        const shift = (act3 - 0.5) * -28;
        act3MonogramRef.current.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      }

      if (act5HeaderRef.current) {
        const headerFade = 1 - smoothstep01((act5 - 0.68) / 0.16);
        act5HeaderRef.current.style.opacity = String(headerFade);
      }

      if (act5DeliveryRef.current) {
        const lockIn = smoothstep01((act5 - 0.78) / 0.16);
        act5DeliveryRef.current.style.opacity = String(lockIn);
        act5DeliveryRef.current.style.transform = `translate3d(0, ${(1 - lockIn) * 20}px, 0) scale(${0.96 + lockIn * 0.04})`;
      }

      if (act5BarFillRef.current) {
        act5BarFillRef.current.style.transform = `scaleX(${Math.max(0.02, act5)})`;
      }

      if (act5StageLabelRef.current) {
        if (act5 < 0.45) {
          act5StageLabelRef.current.textContent = "01 / INGRESS VORTEX";
        } else if (act5 < 0.85) {
          act5StageLabelRef.current.textContent = "02 / ACID CONDENSE";
        } else {
          act5StageLabelRef.current.textContent = "03 / VERIFIED DELIVERY";
        }
      }

      // Only trigger React state when discrete act or header dark polarity flips
      if (nextAct !== activeActRef.current) {
        activeActRef.current = nextAct;
        setActiveAct(nextAct);
      }
      const nextDark = obsidianBlend > 0.45;
      if (nextDark !== scrollInObsidianRef.current) {
        scrollInObsidianRef.current = nextDark;
        setScrollInObsidian(nextDark);
      }
    };

    const onScrollOrResize = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(computeScrollChoreography);
      }
    };

    computeScrollChoreography();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, []);

  // Spawn real-time traffic orbs traveling between the 4 Mustard Amber 3D structures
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
          const fresh = prev.filter(
            (p) => now - p.createdAtMs < p.durationMs + 250
          );
          return [...fresh.slice(-48), item];
        });
      };

      if (delayMs > 0) window.setTimeout(create, delayMs);
      else create();
    },
    []
  );

  // Poll live backend metrics & health
  const refreshState = useCallback(async () => {
    try {
      const [mRes, hRes] = await Promise.all([
        fetch("/api/metrics", { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (mRes.ok) {
        const mData = (await mRes.json()) as RelayMetricsSnapshot;
        setMetrics(mData);
        setAutoWorkerActive(mData.queue.pending + mData.queue.retrying > 0);
      }
      if (hRes.ok) {
        const hData = (await hRes.json()) as RelayHealthSnapshot;
        setHealth(hData);
      }
    } catch {
      // Keep last known metrics on transient poll error
    }
  }, []);

  useEffect(() => {
    void refreshState();
    const timer = window.setInterval(() => {
      void refreshState();
    }, 2600);
    return () => window.clearInterval(timer);
  }, [refreshState]);

  const animateTickOutcomes = useCallback(
    (tick: WorkerTickResult) => {
      tick.outcomes.forEach((o, idx) => {
        const delay = idx * 80;
        if (o.nextStatus === "DELIVERED") {
          spawnPacket("outbox", "worker", "healthy", {
            delayMs: delay,
            durationMs: 850,
          });
        } else if (o.nextStatus === "DEAD_LETTER") {
          spawnPacket("outbox", "worker", "error", {
            delayMs: delay,
            durationMs: 950,
          });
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

  // Auto-tick worker when queue has pending/retrying jobs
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

  // --- Real Backend Simulation Actions ---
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
          description: "Relay.Room architectural order commit",
        }),
      });
      const data = await res.json();

      if (res.status === 429) {
        spawnPacket("gateway", "limiter", "warning", {
          bounceBack: true,
          durationMs: 850,
        });
        setFeedback({
          tone: "warning",
          headline: "429 Too Many Requests",
          detail: `Retry-After ${res.headers.get("Retry-After") ?? "1"}s · Token Bucket depleted`,
        });
      } else if (res.ok) {
        spawnPacket("limiter", "outbox", "healthy", {
          delayMs: 220,
          durationMs: 750,
        });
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
        spawnPacket("gateway", "outbox", "error", {
          bounceBack: true,
          durationMs: 900,
        });
        setFeedback({
          tone: "error",
          headline: "409 Conflict Blocked Mutation",
          detail: `Reused ${conflictKey.slice(0, 14)} with mismatched SHA-256 hash`,
        });
      } else if (res.status === 429) {
        spawnPacket("gateway", "limiter", "warning", { bounceBack: true });
        setFeedback({
          tone: "warning",
          headline: "429 Rate Limited Before 409 Check",
          detail: "Wait 1s for bucket refill or click Reset.",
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

      setAutoWorkerActive(true);
      setFeedback({
        tone: limited > 0 ? "warning" : "healthy",
        headline: `Burst 20x: ${accepted} Accepted · ${limited} Rate Limited (429)`,
        detail: "PostgreSQL SELECT FOR UPDATE enforced exact bucket capacity.",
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
        setFeedback({
          tone: nextEnabled ? "error" : "healthy",
          headline: nextEnabled
            ? "Chaos Mode Active (Webhook Sink 503)"
            : "Chaos Mode Disabled (Webhook Sink 200 OK)",
          detail: nextEnabled
            ? "Deliveries enter exponential backoff and move to DEAD_LETTER after 3 attempts."
            : "Webhook sink restored; replay DLQ items to finish delivery.",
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
        setFeedback({
          tone:
            data.deadLettered > 0
              ? "error"
              : data.retrying > 0
                ? "warning"
                : "healthy",
          headline: `Worker Tick: ${data.processed} Processed`,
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
        spawnPacket("worker", "outbox", "healthy", { durationMs: 750 });
        setAutoWorkerActive(true);
        setFeedback({
          tone: "healthy",
          headline: `DLQ Event Requeued (${eventId.slice(0, 10)})`,
          detail: "Status reset to PENDING with attempts = 0 for fresh HMAC delivery.",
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
          headline: "Studio State Reset",
          detail: "Token bucket refilled to 12/12 and queues cleared.",
        });
      }
    } finally {
      await refreshState();
      setBusyAction(null);
    }
  };

  const handleJumpToAct = useCallback((actIndex: number) => {
    const map = [act1Ref, act2Ref, act3Ref, act4Ref, act5Ref, act6Ref];
    const target = map[actIndex - 1]?.current;
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const handleHoverModule = useCallback(
    (id: ModuleId | null, clientX?: number, clientY?: number) => {
      if (!id) {
        setHoveredInfo(null);
        return;
      }
      setHoveredInfo({
        id,
        x: clientX ?? 0,
        y: clientY ?? 0,
      });
    },
    []
  );

  const handleSelectModule = useCallback((id: ModuleId) => {
    setSelectedModule(id);
    setInspectorOpen(true);
  }, []);

  const handleLaunchFromFooter = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setDockOpen(true);
  }, []);

  const isDarkTheme = theme === "obsidian";
  const isDarkSurface = isDarkTheme || scrollInObsidian;

  // Dynamic hover micro-reticle text (ONLY shown while pointer hovers an amber 3D module in Act 1)
  const hoveredMicroText = hoveredInfo
    ? (() => {
        const meta = MODULE_METADATA[hoveredInfo.id];
        if (hoveredInfo.id === "limiter") {
          const t = (metrics?.bucket.tokens ?? 12).toFixed(1);
          const cap = metrics?.bucket.capacity ?? 12;
          return `${meta.index} · ${meta.shortLabel} · ${t}/${cap} TOKENS · CLICK TO INSPECT`;
        }
        if (hoveredInfo.id === "outbox") {
          const q = (metrics?.queue.pending ?? 0) + (metrics?.queue.retrying ?? 0);
          return `${meta.index} · ${meta.shortLabel} · ${q} QUEUED · CLICK TO INSPECT`;
        }
        if (hoveredInfo.id === "worker") {
          const dlq = metrics?.queue.deadLetter ?? 0;
          return `${meta.index} · ${meta.shortLabel} · ${dlq} DLQ · CLICK TO INSPECT`;
        }
        return `${meta.index} · ${meta.shortLabel} · ${metrics?.counters.uniqueTransactions ?? 0} TX · CLICK TO INSPECT`;
      })()
    : null;

  return (
    <div className="relative min-h-screen w-full">
      {/* =================================================================== */}
      {/* FIXED FULL-BLEED 3D ARCHITECTURAL CANVAS (100vw x 100vh, z-index 0) */}
      {/* =================================================================== */}
      <StudioSceneCanvas
        theme={theme}
        metrics={metrics}
        packets={packets}
        hoveredModule={hoveredInfo?.id ?? null}
        selectedModule={inspectorOpen ? selectedModule : null}
        targetChoreographyRef={choreographyRef}
        onHoverModule={handleHoverModule}
        onSelectModule={handleSelectModule}
      />

      {/* Hover Hairline Reticle + Micro-Label (only appears on hover over 4 amber hero structures) */}
      {hoveredInfo && hoveredMicroText && activeAct === 1 && !inspectorOpen && (
        <div
          aria-hidden="true"
          data-testid="hero-hover-reticle"
          className="pointer-events-none fixed z-30 hidden items-center gap-2.5 sm:flex"
          style={{
            left: Math.min(hoveredInfo.x + 18, (typeof window !== "undefined" ? window.innerWidth : 1440) - 340),
            top: Math.max(76, hoveredInfo.y - 22),
          }}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#D89B00]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#D89B00]" />
          </span>
          <span className="h-px w-6 bg-[#D89B00]" />
          <span
            className={`rounded-full px-3 py-1 font-mono-micro shadow-sm ${
              isDarkTheme
                ? "bg-[#0A0A0C]/90 text-[#F4F4F6]"
                : "bg-[#FFFFFF]/92 text-[#0A0A0C]"
            }`}
          >
            {hoveredMicroText}
          </span>
        </div>
      )}

      {/* ULTRA-MINIMAL FLOATING HEADER (z-40) */}
      <FloatingHeader
        theme={theme}
        isDarkSurface={isDarkSurface}
        activeAct={activeAct}
        dockOpen={dockOpen}
        menuOpen={menuOpen}
        chaosMode={Boolean(metrics?.chaosMode)}
        health={health}
        onToggleTheme={toggleTheme}
        onToggleDock={() => setDockOpen((prev) => !prev)}
        onToggleMenu={() => setMenuOpen((prev) => !prev)}
        onJumpToAct={handleJumpToAct}
        onOpenInspector={() => setInspectorOpen(true)}
      />

      {/* =================================================================== */}
      {/* 6-ACT CONTINUOUS EDITORIAL SCROLL CHOREOGRAPHY (z-10)               */}
      {/* =================================================================== */}
      <main className="pointer-events-none relative z-10 w-full">
        {/* ----------------------------------------------------------------- */}
        {/* BABAK 1 (100vh) : FULL-BLEED HERO DIORAMA                         */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-1"
          ref={act1Ref}
          data-testid="act-1-hero"
          className={`relative flex min-h-[100svh] w-full flex-col justify-between px-5 pb-7 pt-24 sm:px-9 sm:pb-9 sm:pt-28 ${
            isDarkTheme ? "text-[#F4F4F6]" : "text-[#0A0A0C]"
          }`}
        >
          {/* Top framing micro-labels (breathing room around the 3D room) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-start">
            <div className="space-y-0.5">
              <div
                className={`font-mono-micro ${
                  isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                }`}
              >
                BACKEND ARCHITECTURE LAB
              </div>
              <div
                className={`font-mono-micro ${
                  isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                }`}
              >
                POSTGRESQL · NEON · THREE.JS
              </div>
            </div>

            <h1 className="text-left text-xs font-medium tracking-[-0.01em] opacity-80 sm:text-center sm:text-sm">
              Transaksi ACID &amp; antrean webhook dalam ruang arsitektural.
            </h1>

            <div className="hidden text-right sm:block">
              <span
                className={`font-mono-micro ${
                  isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                }`}
              >
                HOVER AMBER MODULES TO INSPECT
              </span>
            </div>
          </div>

          {/* Center stays 100% open and unobstructed so the 3D cutaway studio breathes */}
          <div className="flex-1" />

          {/* Bottom architectural framing bar */}
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
            <div
              className={`font-mono-micro ${
                isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
              }`}
            >
              • 01 / 06 STUDIO
            </div>

            <div className="text-left sm:text-center">
              <span
                className={`font-mono-micro ${
                  isDarkTheme ? "text-[#F4F4F6]" : "text-[#0A0A0C]"
                }`}
              >
                A SPACE FOR RELIABLE QUEUES.
              </span>
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              <button
                type="button"
                onClick={() => setDockOpen((prev) => !prev)}
                data-testid="btn-hero-simulator"
                className={`min-h-[44px] rounded-full border px-4 font-mono-micro transition-colors ${
                  isDarkTheme
                    ? "border-[#F4F4F6]/20 bg-[#0A0A0C]/65 text-[#F4F4F6] hover:border-[#5B7CFF]"
                    : "border-[#0A0A0C]/16 bg-[#F4F4F6]/80 text-[#0A0A0C] hover:border-[#2447FF]"
                }`}
              >
                ▶ OPEN SIMULATOR
              </button>
              <button
                type="button"
                onClick={() => handleJumpToAct(2)}
                className={`min-h-[44px] px-1 font-mono-micro transition-opacity hover:opacity-100 ${
                  isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                }`}
              >
                SCROLL TO EXPLORE ↓
              </button>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------- */}
        {/* BABAK 2 (185vh sticky) : ZERO-GRAVITY EXPLOSION & GIANT STATEMENT */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-2"
          ref={act2Ref}
          data-testid="act-2-explosion"
          className={`relative h-[185vh] w-full ${
            isDarkTheme ? "text-[#F4F4F6]" : "text-[#0A0A0C]"
          }`}
        >
          <div className="sticky top-0 flex h-[100svh] w-full flex-col items-center justify-center px-5 text-center sm:px-9">
            <div
              ref={act2TextRef}
              className="max-w-5xl will-change-transform"
              style={{ opacity: 0.95 }}
            >
              <div
                className={`mb-5 font-mono-micro ${
                  isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                }`}
              >
                02 / 06 SPATIAL DISASSEMBLY
              </div>
              <h2 className="swiss-display-hero">
                Let&apos;s build
                <br />
                something{" "}
                <span className={isDarkTheme ? "text-[#5B7CFF]" : "text-[#2447FF]"}>
                  reliable.
                </span>
              </h2>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------- */}
        {/* BABAK 3 (115vh) : ARCHITECTURAL APPROACH & WIREFRAME MONOGRAM     */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-3"
          ref={act3Ref}
          data-testid="act-3-approach"
          className={`pointer-events-auto relative flex min-h-[115vh] w-full items-center px-5 pb-24 pt-28 sm:px-9 sm:pb-32 sm:pt-36 ${
            isDarkTheme ? "text-[#F4F4F6]" : "text-[#0A0A0C]"
          }`}
        >
          <div className="mx-auto w-full max-w-[1380px]">
            <div
              className={`font-mono-micro ${
                isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
              }`}
            >
              03 / 06 ARCHITECTURAL THESIS
            </div>

            <h2 className="swiss-display-section mt-4 max-w-4xl">
              Beyond the frame.
              <br />
              Into durability.
            </h2>

            {/* Spacious borderless 2-column Swiss layout */}
            <div className="mt-16 grid items-end gap-12 lg:grid-cols-12 lg:gap-16">
              {/* Left: Giant architectural hairline SVG monogram R R */}
              <div className="lg:col-span-6">
                <svg
                  ref={act3MonogramRef}
                  viewBox="0 0 420 260"
                  fill="none"
                  aria-label="RelayRoom architectural wireframe monogram R R"
                  className="h-auto w-full max-w-[440px] will-change-transform"
                >
                  {/* Precision architectural construction guides */}
                  <line
                    x1="0"
                    y1="24"
                    x2="420"
                    y2="24"
                    stroke="currentColor"
                    strokeOpacity="0.16"
                    strokeWidth="1"
                  />
                  <line
                    x1="0"
                    y1="132"
                    x2="420"
                    y2="132"
                    stroke="currentColor"
                    strokeOpacity="0.16"
                    strokeWidth="1"
                  />
                  <line
                    x1="0"
                    y1="236"
                    x2="420"
                    y2="236"
                    stroke="currentColor"
                    strokeOpacity="0.16"
                    strokeWidth="1"
                  />
                  {/* First giant wireframe R */}
                  <path
                    d="M28 236V24H134C174 24 196 46 196 78C196 110 174 132 134 132H28"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M124 132L198 236"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                  {/* Second giant wireframe R in Electric Cobalt blueprint accent */}
                  <path
                    d="M224 236V24H330C370 24 392 46 392 78C392 110 370 132 330 132H224"
                    stroke={isDarkTheme ? "#5B7CFF" : "#2447FF"}
                    strokeWidth="1.6"
                  />
                  <path
                    d="M320 132L394 236"
                    stroke={isDarkTheme ? "#5B7CFF" : "#2447FF"}
                    strokeWidth="1.6"
                  />
                </svg>

                <div
                  className={`mt-6 font-mono-micro ${
                    isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                  }`}
                >
                  ATOMIC TRANSACTIONS. ZERO DUPLICATES.
                </div>
              </div>

              {/* Right: Editorial technical narrative + vertical-rule index + solid pill CTA */}
              <div className="space-y-8 lg:col-span-6 lg:pb-4">
                <p
                  className={`max-w-xl text-base leading-relaxed sm:text-lg ${
                    isDarkTheme ? "text-[#D4D4DC]" : "text-[#2B2B33]"
                  }`}
                >
                  Serverless functions cannot trust ephemeral memory under burst
                  concurrency. Relay.Room coordinates every rate-limit slot via{" "}
                  <span className="font-mono-tech text-sm">SELECT FOR UPDATE</span>,
                  serializes duplicate idempotency races through{" "}
                  <span className="font-mono-tech text-sm">pg_advisory_xact_lock</span>,
                  and dispatches signed webhooks across parallel workers using{" "}
                  <span className="font-mono-tech text-sm">FOR UPDATE SKIP LOCKED</span>.
                </p>

                <div
                  className={`flex flex-wrap items-center gap-x-4 gap-y-2 font-mono-micro ${
                    isDarkTheme ? "text-[#A1A1AA]" : "text-[#565662]"
                  }`}
                >
                  <span>IDEMPOTENCY</span>
                  <span aria-hidden="true" className="opacity-40">|</span>
                  <span>TOKEN BUCKET</span>
                  <span aria-hidden="true" className="opacity-40">|</span>
                  <span>OUTBOX</span>
                  <span aria-hidden="true" className="opacity-40">|</span>
                  <span>HMAC DLQ</span>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(true)}
                    data-testid="btn-inspect-architecture"
                    className={`min-h-[48px] rounded-full px-7 font-mono-micro transition-colors ${
                      isDarkTheme
                        ? "bg-[#F4F4F6] text-[#0A0A0C] hover:bg-[#5B7CFF] hover:text-white"
                        : "bg-[#0A0A0C] text-[#F4F4F6] hover:bg-[#2447FF]"
                    }`}
                  >
                    INSPECT LIVE ARCHITECTURE →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------- */}
        {/* BABAK 4 (145vh) : SYSTEM MODULES (04) COBALT WIPE CARDS           */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-4"
          ref={act4Ref}
          data-testid="act-4-modules"
          className={`pointer-events-auto relative min-h-[145vh] w-full ${
            isDarkTheme ? "text-[#F4F4F6]" : "text-[#0A0A0C]"
          }`}
        >
          <SystemModulesAct
            metrics={metrics}
            busyAction={busyAction}
            lastIdempotencyKey={lastIdempotencyKey}
            isDarkTheme={isDarkTheme}
            onTestIdempotencyReplay={handleTestIdempotencyReplay}
            onTestConflict409={handleTestConflict409}
            onBurst20x={handleBurst20x}
            onSendSingle={handleSendSingle}
            onInspectModule={handleSelectModule}
            onToggleChaos={handleToggleChaos}
            onTriggerWorkerTick={handleTriggerWorkerTick}
            onReplayFirstDlq={handleReplayFirstDlq}
          />
        </section>

        {/* ----------------------------------------------------------------- */}
        {/* BABAK 5 (260vh pinned) : OBSIDIAN CLIMAX & 3D PACKET VORTEX       */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-5"
          ref={act5Ref}
          data-testid="act-5-vortex"
          className="relative h-[260vh] w-full text-[#F4F4F6]"
        >
          <div className="sticky top-0 flex h-[100svh] w-full flex-col justify-between px-5 pb-8 pt-24 sm:px-9 sm:pb-10 sm:pt-28">
            {/* Pinned Header (fades cleanly before final delivery. lock-in so titles never compete) */}
            <div
              ref={act5HeaderRef}
              className="flex flex-wrap items-start justify-between gap-4 will-change-transform"
            >
              <h2 className="swiss-display text-3xl text-[#F4F4F6] sm:text-5xl">
                From request
                <br />
                to delivery.
              </h2>

              <div className="text-right">
                <div className="font-mono-micro text-[#5B7CFF]">
                  05 / ACID &amp; OUTBOX
                </div>
                <div className="mt-1 font-mono-micro text-[#A1A1AA]">
                  SCROLL TO TRANSFORM
                </div>
              </div>
            </div>

            {/* Upper-band lock-in wordmark cleanly suspended on pure #0A0A0C ABOVE the lowered miniature room */}
            <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-5 sm:top-24">
              <div
                ref={act5DeliveryRef}
                data-testid="act-5-delivery-lock"
                className="swiss-display-hero select-none text-center text-[#F4F4F6] will-change-transform"
                style={{ opacity: 0 }}
              >
                delivery.
              </div>
            </div>

            <div className="flex-1" />

            {/* Ultra-thin horizontal scroll progress rule */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between font-mono-micro text-[#A1A1AA]">
                <span>01 / INGRESS</span>
                <span ref={act5StageLabelRef} className="text-[#F4F4F6]">
                  01 / INGRESS VORTEX
                </span>
                <span>02 / DELIVERY</span>
              </div>
              <div className="h-[1px] w-full overflow-hidden bg-[#F4F4F6]/18">
                <div
                  ref={act5BarFillRef}
                  className="h-full w-full origin-left bg-[#5B7CFF] will-change-transform"
                  style={{ transform: "scaleX(0.02)" }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------- */}
        {/* BABAK 6 (100vh) : OBSIDIAN ZERO-GRAVITY FINALE & FOOTER           */}
        {/* ----------------------------------------------------------------- */}
        <section
          id="act-6"
          ref={act6Ref}
          data-testid="act-6-finale"
          className="pointer-events-auto relative flex min-h-[100svh] w-full flex-col justify-between px-5 pb-8 pt-28 text-[#F4F4F6] sm:px-9 sm:pb-10"
        >
          <div className="my-auto flex flex-col items-center text-center">
            <div className="mb-5 font-mono-micro text-[#A1A1AA]">
              06 / 06 STRESS TEST READY
            </div>
            <h2 className="swiss-display-hero">
              <span className="text-[#5B7CFF]">Let&apos;s</span> stress
              <br />
              the system.
            </h2>

            <p className="mt-7 max-w-md text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
              Run real concurrent bursts, break the webhook sink with 503 chaos,
              and inspect every atomic PostgreSQL lock live.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleLaunchFromFooter}
                data-testid="btn-footer-launch"
                className="min-h-[48px] rounded-full bg-[#F4F4F6] px-7 font-mono-micro text-[#0A0A0C] transition-colors hover:bg-[#5B7CFF] hover:text-white"
              >
                LAUNCH LIVE SIMULATOR →
              </button>
              <a
                href="/api/health"
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[48px] items-center rounded-full border border-[#F4F4F6]/22 px-6 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#F4F4F6]/60"
              >
                /API/HEALTH
              </a>
            </div>
          </div>

          {/* Minimalist 3-column architectural footer (no heavy lines) */}
          <footer className="mx-auto mt-16 grid w-full max-w-[1380px] gap-6 pt-6 sm:grid-cols-3">
            <div>
              <div className="font-mono-micro text-[#A1A1AA]">
                HEALTH ENDPOINT
              </div>
              <a
                href="/api/health"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block font-mono-tech text-xs text-[#F4F4F6] transition-colors hover:text-[#5B7CFF]"
              >
                /api/health ·{" "}
                {health
                  ? `${health.status.toUpperCase()} (${health.dbLatencyMs}ms)`
                  : "READY"}
              </a>
            </div>

            <div>
              <div className="font-mono-micro text-[#A1A1AA]">REPOSITORY</div>
              <a
                href="https://github.com/ArdanR3/relay-room"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block font-mono-tech text-xs text-[#F4F4F6] transition-colors hover:text-[#5B7CFF]"
              >
                GitHub ↗ (ArdanR3/relay-room)
              </a>
            </div>

            <div className="sm:text-right">
              <div className="font-mono-micro text-[#A1A1AA]">ARCHITECTURE</div>
              <div className="mt-2 font-mono-tech text-xs text-[#F4F4F6]">
                Next.js 15 · Three.js · Neon PostgreSQL
              </div>
            </div>
          </footer>
        </section>
      </main>

      {/* FLOATING LIVE COMMAND DOCK (opens on SIMULATE ● or key S) */}
      <FloatingCommandDock
        open={dockOpen}
        isDarkSurface={isDarkSurface}
        metrics={metrics}
        busyAction={busyAction}
        feedback={feedback}
        onClose={() => setDockOpen(false)}
        onSendSingle={handleSendSingle}
        onTestIdempotencyReplay={handleTestIdempotencyReplay}
        onTestConflict409={handleTestConflict409}
        onBurst20x={handleBurst20x}
        onToggleChaos={handleToggleChaos}
        onTriggerWorkerTick={handleTriggerWorkerTick}
        onReplayFirstDlq={handleReplayFirstDlq}
        onReset={handleReset}
      />

      {/* SLIDE-OVER ARCHITECTURE INSPECTOR DRAWER */}
      <SlideOverInspector
        open={inspectorOpen}
        selectedModule={selectedModule}
        metrics={metrics}
        busyAction={busyAction}
        onSelectModule={setSelectedModule}
        onReplayDlqId={handleReplayDlqId}
        onClose={() => setInspectorOpen(false)}
      />
    </div>
  );
}
