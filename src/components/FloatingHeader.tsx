"use client";

import { useEffect } from "react";
import type { RelayHealthSnapshot } from "@/lib/types";
import type { StudioTheme } from "./scene/scrollChoreography";

interface FloatingHeaderProps {
  theme: StudioTheme;
  isDarkSurface: boolean;
  activeAct: number;
  dockOpen: boolean;
  menuOpen: boolean;
  chaosMode: boolean;
  health: RelayHealthSnapshot | null;
  onToggleTheme: () => void;
  onToggleDock: () => void;
  onToggleMenu: () => void;
  onJumpToAct: (actIndex: number) => void;
  onOpenInspector: () => void;
}

const NAV_ACTS = [
  { id: 1, code: "01", label: "Studio Diorama", sub: "Full-bleed 3D architectural model" },
  { id: 2, code: "02", label: "Zero-Gravity Split", sub: "Spatial disassembly on scroll" },
  { id: 3, code: "03", label: "Durability Thesis", sub: "ACID locks in stateless Postgres" },
  { id: 4, code: "04", label: "System Modules", sub: "4 interactive backend subsystems" },
  { id: 5, code: "05", label: "Request to Delivery", sub: "Obsidian vortex & outbox relay" },
  { id: 6, code: "06", label: "Stress the System", sub: "Live simulator & health endpoint" },
];

export function FloatingHeader({
  theme,
  isDarkSurface,
  activeAct,
  dockOpen,
  menuOpen,
  chaosMode,
  health,
  onToggleTheme,
  onToggleDock,
  onToggleMenu,
  onJumpToAct,
  onOpenInspector,
}: FloatingHeaderProps) {
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onToggleMenu();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, onToggleMenu]);

  const inkClass = isDarkSurface ? "text-[#F4F4F6]" : "text-[#0A0A0C]";
  const pillClass = isDarkSurface
    ? "border border-[#F4F4F6]/20 bg-[#0A0A0C]/55 text-[#F4F4F6] hover:border-[#F4F4F6]/45"
    : "border border-[#0A0A0C]/14 bg-[#F4F4F6]/70 text-[#0A0A0C] hover:border-[#0A0A0C]/40";

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-5 py-5 sm:px-9 sm:py-7">
        {/* Left: Delicate geometric RR hairline monogram + Relay.Room wordmark */}
        <button
          type="button"
          onClick={() => onJumpToAct(1)}
          aria-label="Return to Relay.Room Act 1 Studio"
          className={`pointer-events-auto group flex min-h-[44px] items-center gap-3 transition-colors duration-300 ${inkClass}`}
        >
          <svg
            width="28"
            height="22"
            viewBox="0 0 28 22"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M2 20V2H10.5C13.2 2 14.5 3.4 14.5 6C14.5 8.5 13 9.9 10.4 10.2L15 20"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="square"
            />
            <path
              d="M2 10.4H10.2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M15.5 20V2H22.2C24.7 2 26 3.4 26 6C26 8.4 24.6 9.8 22.1 10.2L26.5 20"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="square"
            />
            <path
              d="M15.5 10.4H22"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          <span className="text-[15px] font-semibold tracking-[-0.03em]">
            Relay.Room
          </span>
        </button>

        {/* Right: Minimal theme circle + SIMULATE pill + MENU pill */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5">
          {/* Circular Light / Obsidian theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            data-testid="btn-theme-toggle"
            aria-label={
              theme === "light"
                ? "Switch studio to Obsidian theme"
                : "Switch studio to Light theme"
            }
            aria-pressed={theme === "obsidian"}
            title={theme === "light" ? "Obsidian Studio" : "Light Studio"}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-300 ${pillClass}`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="8"
                cy="8"
                r="6.25"
                stroke="currentColor"
                strokeWidth="1.35"
              />
              <path
                d="M8 1.75A6.25 6.25 0 0 1 8 14.25V1.75Z"
                fill="currentColor"
              />
            </svg>
          </button>

          {/* SIMULATE ● pill button */}
          <button
            type="button"
            onClick={onToggleDock}
            data-testid="btn-open-simulator"
            aria-expanded={dockOpen}
            className={`flex min-h-[44px] items-center gap-2 rounded-full px-4 font-mono-micro transition-colors duration-300 ${
              dockOpen
                ? "bg-[#2447FF] text-white"
                : pillClass
            }`}
          >
            <span>SIMULATE</span>
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                chaosMode
                  ? "bg-[#E02424]"
                  : dockOpen
                    ? "bg-white"
                    : isDarkSurface
                      ? "bg-[#5B7CFF]"
                      : "bg-[#2447FF]"
              }`}
            />
          </button>

          {/* MENU = pill button */}
          <button
            type="button"
            onClick={onToggleMenu}
            data-testid="btn-open-menu"
            aria-expanded={menuOpen}
            className={`flex min-h-[44px] items-center gap-2 rounded-full px-4 font-mono-micro transition-colors duration-300 ${pillClass}`}
          >
            <span className="hidden sm:inline">{menuOpen ? "CLOSE" : "MENU"}</span>
            <span aria-hidden="true" className="flex flex-col gap-[3px]">
              <span className="block h-[1.5px] w-3.5 bg-current" />
              <span className="block h-[1.5px] w-3.5 bg-current" />
            </span>
          </button>
        </div>
      </header>

      {/* Full-bleed Swiss Navigation Overlay */}
      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Relay.Room Navigation"
          data-testid="navigation-overlay"
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0A0A0C] px-6 py-7 text-[#F4F4F6] sm:px-12 sm:py-10"
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-micro text-[#A1A1AA]">
              RELAY.ROOM · NAVIGATION INDEX
            </span>
            <button
              type="button"
              onClick={onToggleMenu}
              data-testid="btn-close-menu"
              className="flex min-h-[44px] items-center gap-2 rounded-full border border-[#F4F4F6]/20 px-4 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#F4F4F6]/50"
            >
              CLOSE ×
            </button>
          </div>

          <nav aria-label="Scroll acts" className="my-auto grid gap-3 py-6 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {NAV_ACTS.map((item) => {
              const isCurrent = activeAct === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onToggleMenu();
                    onJumpToAct(item.id);
                  }}
                  className="group flex flex-col items-start border-t border-[#F4F4F6]/15 pt-4 text-left transition-colors hover:border-[#5B7CFF]"
                >
                  <span
                    className={`font-mono-micro ${
                      isCurrent ? "text-[#5B7CFF]" : "text-[#A1A1AA]"
                    }`}
                  >
                    {item.code} / 06
                  </span>
                  <span className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-[#F4F4F6] transition-colors group-hover:text-[#5B7CFF] sm:text-3xl">
                    {item.label}
                  </span>
                  <span className="mt-1 text-xs text-[#A1A1AA]">{item.sub}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F4F4F6]/15 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onToggleMenu();
                  onOpenInspector();
                }}
                className="min-h-[44px] rounded-full bg-[#F4F4F6] px-5 font-mono-micro text-[#0A0A0C] transition-colors hover:bg-[#5B7CFF] hover:text-white"
              >
                INSPECT LIVE ARCHITECTURE →
              </button>
              <a
                href="/api/health"
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[44px] items-center rounded-full border border-[#F4F4F6]/20 px-5 font-mono-micro text-[#F4F4F6] transition-colors hover:border-[#F4F4F6]/50"
              >
                /API/HEALTH
              </a>
            </div>
            <div className="font-mono-micro text-[#A1A1AA]">
              {health
                ? `STATUS ${health.status.toUpperCase()} · ${health.storageMode.toUpperCase()} · ${health.dbLatencyMs}MS`
                : "CHECKING /API/HEALTH"}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
