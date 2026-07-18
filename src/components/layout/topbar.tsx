import Link from "next/link";
import { ScanLine } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GlobalSearch } from "./global-search";
import { AlertBell } from "./alert-bell";

interface TopBarProps {
  title: string;
  subtitle?: string;
}

export function TopBar({ title, subtitle }: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-background/70 px-4 backdrop-blur-xl md:px-6">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/25 to-transparent" />

      <div className="min-w-0 pl-12 md:pl-0">
        <h1 className="text-gradient truncate font-manrope text-base font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="truncate text-[11px] tracking-tight text-muted-foreground">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-2">
        <GlobalSearch />

        <Link href="/scan" className="flex h-8 items-center gap-1.5 rounded-xl border border-primary/30 bg-gradient-to-r from-primary/20 to-violet-500/10 px-3 text-xs font-medium text-primary transition-all hover:from-primary/30 hover:shadow-[0_0_18px_-6px_hsl(var(--primary)/0.7)]" title="สแกนบาร์โค้ด">
          <ScanLine className="h-3.5 w-3.5" /> <span className="hidden sm:inline">สแกน</span>
        </Link>

        <ThemeToggle />
        <AlertBell />

        <div className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-xl bg-primary/15 blur-sm" />
          <span className="relative z-10 text-[11px] font-bold text-primary">IT</span>
        </div>
      </div>
    </header>
  );
}
