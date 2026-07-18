"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rocker switch: ON (dark) เรืองเขียว · OFF (light) เรืองแดง — โทนสีเว็บ */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label="สลับธีมสว่าง/มืด"
      aria-pressed={isDark}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "relative inline-flex h-7 w-[68px] items-center rounded-full border border-white/10 bg-[#0b0f1a] px-1 transition-colors",
        className
      )}
      style={{ boxShadow: "inset 0 1px 3px rgba(0,0,0,.6)" }}
    >
      {/* ป้าย OFF (ซ้าย) / ON (ขวา) */}
      <span
        className="pointer-events-none absolute left-2 text-[9px] font-bold tracking-wider transition-[color,opacity]"
        style={{ color: isDark ? "rgba(148,163,184,.4)" : "hsl(var(--destructive))", textShadow: isDark ? "none" : "0 0 8px hsl(var(--destructive))" }}
      >
        OFF
      </span>
      <span
        className="pointer-events-none absolute right-2.5 text-[9px] font-bold tracking-wider transition-[color,opacity]"
        style={{ color: isDark ? "hsl(var(--primary))" : "rgba(148,163,184,.4)", textShadow: isDark ? "0 0 8px hsl(var(--primary))" : "none" }}
      >
        ON
      </span>

      {/* knob */}
      <span
        className={cn(
          "relative z-10 flex h-5 w-7 items-center justify-center rounded-full text-white transition-transform duration-300 ease-out",
          isDark ? "translate-x-[32px]" : "translate-x-0"
        )}
        style={{
          background: isDark
            ? "linear-gradient(180deg, hsl(var(--primary)/.95), hsl(142 71% 34%))"
            : "linear-gradient(180deg, hsl(var(--destructive)/.95), hsl(0 72% 40%))",
          boxShadow: `0 0 12px ${isDark ? "hsl(var(--primary)/.75)" : "hsl(var(--destructive)/.7)"}, inset 0 1px 1px rgba(255,255,255,.35)`,
        }}
      >
        {mounted && (isDark ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />)}
      </span>
    </button>
  );
}
