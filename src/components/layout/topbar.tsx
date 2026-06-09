"use client";

import { Bell, Search } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";

interface TopBarProps {
  title: string;
  subtitle?: string;
}

export function TopBar({ title, subtitle }: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background/70 px-6 backdrop-blur-xl">
      {/* Bottom hairline glow */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/25 to-transparent" />

      <div>
        <h1 className="font-manrope text-base font-semibold tracking-tight text-foreground">{title}</h1>
        {subtitle && <p className="text-[11px] tracking-tight text-muted-foreground">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-2">
        {/* Search */}
        <div className="relative hidden md:block">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="ค้นหาอุปกรณ์ รหัส Asset..."
            className="h-8 w-64 rounded-xl border border-border bg-card/60 pl-9 pr-4 text-xs text-foreground placeholder:text-muted-foreground/70 backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <ThemeToggle />

        {/* Notifications */}
        <button className="group relative flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground backdrop-blur-sm transition-all hover:border-primary/40 hover:text-foreground">
          <Bell className="h-3.5 w-3.5" />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary glow-primary-sm" />
        </button>

        {/* Avatar */}
        <div className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-xl bg-primary/15 blur-sm" />
          <span className="relative z-10 text-[11px] font-bold text-primary">IT</span>
        </div>
      </div>
    </header>
  );
}
