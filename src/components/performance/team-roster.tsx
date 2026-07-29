"use client";

import { isAwayToday } from "@/lib/performance/scoring";
import type { BoardEmployee } from "./types";

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
}

export function TeamRoster({
  employees,
  selectedId,
  onSelect,
  scoreOf,
}: {
  employees: BoardEmployee[];
  selectedId: number;
  onSelect: (id: number) => void;
  scoreOf: (emp: BoardEmployee) => number;
}) {
  return (
    <div style={{ display: "flex", gap: 13, overflowX: "auto", padding: "4px 2px 14px" }}>
      {employees.map((m) => {
        const away = isAwayToday(m.leaveEntries);
        const on = m.id === selectedId;
        return (
          <button
            key={m.id}
            onClick={() => onSelect(m.id)}
            aria-current={on ? "true" : undefined}
            className={on ? "pb-panel pb-variant-on" : "pb-panel"}
            style={{
              position: "relative",
              flex: "none",
              width: 146,
              padding: "0 0 14px",
              textAlign: "center",
              overflow: "hidden",
              transition: "transform .2s, border-color .2s",
            }}
          >
            <div
              style={{
                width: "100%",
                aspectRatio: "1",
                display: "grid",
                placeItems: "center",
                background: "color-mix(in oklch, var(--pb-acc) 8%, transparent)",
                fontFamily: "var(--pb-fdisp)",
                fontSize: 22,
                fontWeight: 600,
                color: "var(--pb-acc)",
              }}
            >
              {initials(m.fullName)}
            </div>
            <div
              style={{
                position: "absolute", left: 8, top: 8, fontFamily: "var(--font-plex-mono),monospace", fontSize: 11,
                padding: "2px 7px", borderRadius: 4, background: "color-mix(in oklch, var(--pb-bg) 70%, transparent)", color: "var(--pb-acc2)",
              }}
            >
              {scoreOf(m)}
            </div>
            {away && (
              <div
                style={{
                  position: "absolute", right: 8, top: 8, fontSize: "10.5px", padding: "2px 7px", borderRadius: 4,
                  background: "color-mix(in oklch, var(--pb-warn) 22%, transparent)", color: "var(--pb-warn)",
                }}
              >
                ลา
              </div>
            )}
            <div style={{ fontSize: "12.5px", lineHeight: 1.35, marginTop: 10, padding: "0 8px", color: "var(--pb-text)" }}>{m.fullName}</div>
            <div style={{ fontSize: "10.5px", color: "var(--pb-ghost)" }}>{m.jobTitle ?? " "}</div>
          </button>
        );
      })}
    </div>
  );
}
