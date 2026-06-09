"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label="สลับธีม"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "group relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-xl border border-border bg-card/60 text-muted-foreground backdrop-blur-sm transition-all hover:text-foreground hover:border-primary/40",
        className
      )}
    >
      {/* hover glow */}
      <span className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(circle at 50% 50%, hsl(var(--primary)/0.15), transparent 70%)" }} />

      {!mounted ? (
        <Sun className="h-3.5 w-3.5 opacity-0" />
      ) : (
        <span className="relative h-3.5 w-3.5">
          <Sun
            className={cn(
              "absolute inset-0 h-3.5 w-3.5 transition-all duration-500",
              isDark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"
            )}
          />
          <Moon
            className={cn(
              "absolute inset-0 h-3.5 w-3.5 transition-all duration-500",
              isDark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"
            )}
          />
        </span>
      )}
    </button>
  );
}
