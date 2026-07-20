"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bell, ChevronRight, Inbox, Wrench, CalendarClock, PackageX, ShieldAlert, UserX, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { getAlertSummary, type AlertGroup, type AlertSummary, type AlertTone } from "@/lib/actions/alerts";

const POLL_MS = 60_000;
const HOVER_DELAY = 120;

const TONE: Record<AlertTone, { dot: string; text: string; ring: string }> = {
  red:   { dot: "bg-red-500",   text: "text-red-600 dark:text-red-400",     ring: "ring-red-500/25" },
  amber: { dot: "bg-amber-500", text: "text-amber-600 dark:text-amber-400", ring: "ring-amber-500/25" },
  sky:   { dot: "bg-sky-500",   text: "text-sky-600 dark:text-sky-400",     ring: "ring-sky-500/25" },
  slate: { dot: "bg-slate-400", text: "text-slate-600 dark:text-slate-300", ring: "ring-slate-500/25" },
};
const ICON: Record<string, typeof Inbox> = {
  requests: Inbox, repair: Wrench, pm: CalendarClock, stock: PackageX, expiry: ShieldAlert, noowner: UserX,
};

export function AlertBell() {
  const [data, setData] = useState<AlertSummary>({ urgentCount: 0, newRequests: 0, groups: [] });
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const prevNew = useRef<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const s = await getAlertSummary();
      setData(s);
      // มีคำร้องใหม่เข้ามาระหว่างเปิดหน้าอยู่ → สั่น + toast (ไม่เตือนรอบแรก)
      if (prevNew.current !== null && s.newRequests > prevNew.current) {
        const diff = s.newRequests - prevNew.current;
        setRing(true);
        setTimeout(() => setRing(false), 2500);
        toast.info(`มีคำร้องแจ้งปัญหาใหม่ ${diff} รายการ`, {
          action: { label: "ดูคำร้อง", onClick: () => { window.location.href = "/repairs/requests"; } },
        });
      }
      prevNew.current = s.newRequests;
    } catch { /* เงียบไว้ — กระดิ่งไม่ควรทำให้หน้าพัง */ }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  // แสดงจำนวนคำร้องใหม่ค้างไว้บน title ของแท็บ
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = data.newRequests > 0 ? `(${data.newRequests}) ${base}` : base;
  }, [data.newRequests]);

  // ปิดเมื่อคลิกนอก / กด Esc
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const hoverOpen = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setOpen(true), HOVER_DELAY); };
  const hoverClose = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setOpen(false), 180); };

  const count = data.urgentCount;

  return (
    <div ref={rootRef} className="relative" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count > 0 ? `การแจ้งเตือน ${count} รายการ` : "การแจ้งเตือน"}
        className={cn(
          "group relative flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground backdrop-blur-sm transition-all hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          open && "border-primary/40 text-foreground"
        )}
      >
        <Bell className={cn("h-3.5 w-3.5", ring && "animate-bell-ring")} />
        {count > 0 && (
          <span className={cn(
            "absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-bold leading-none text-white",
            data.newRequests > 0 && "shadow-[0_0_12px_-1px_rgb(239,68,68)]"
          )}>
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="สรุปการแจ้งเตือน"
          className="surface absolute right-0 top-full z-50 mt-2 w-[21rem] rounded-2xl border border-border/80 p-2 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.7),0_0_44px_-16px_hsl(var(--primary)/0.4)] animate-in fade-in-0 zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between px-2 pb-2 pt-1">
            <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">การแจ้งเตือน</p>
            {count > 0 && <span className="text-2xs tabular-nums text-muted-foreground">{count} รายการ</span>}
          </div>

          {data.groups.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-3 py-7 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-500"><Check className="h-5 w-5" /></span>
              <p className="text-sm text-foreground">ไม่มีเรื่องค้าง</p>
              <p className="text-xs text-muted-foreground">ทุกอย่างเรียบร้อยดี</p>
            </div>
          ) : (
            <div className="max-h-[26rem] space-y-1 overflow-y-auto">
              {data.groups.map((g) => <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />)}
            </div>
          )}

          <Link href="/alerts" onClick={() => setOpen(false)}
            className="mt-1.5 flex items-center justify-center gap-1 rounded-xl border border-border/70 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            ดูการแจ้งเตือนทั้งหมด <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}

function GroupRow({ g, onNavigate }: { g: AlertGroup; onNavigate: () => void }) {
  const tone = TONE[g.tone];
  const Icon = ICON[g.key] ?? Bell;
  return (
    <Link href={g.href} onClick={onNavigate}
      className="block rounded-xl px-2 py-2 transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
      <div className="flex items-center gap-2">
        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ring-1", tone.ring, tone.text)}><Icon className="h-3.5 w-3.5" /></span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{g.label}</span>
        <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-2xs font-bold tabular-nums text-white", tone.dot)}>{g.count}</span>
      </div>
      <ul className="mt-1 space-y-0.5 pl-8">
        {g.items.map((it, i) => (
          <li key={i} className="truncate text-2xs text-muted-foreground">{it.name} · {it.sub}</li>
        ))}
        {g.count > g.items.length && <li className="text-2xs text-muted-foreground/70">และอีก {g.count - g.items.length} รายการ</li>}
      </ul>
    </Link>
  );
}
