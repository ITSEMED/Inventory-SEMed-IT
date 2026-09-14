"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bell, ChevronRight, Inbox, Wrench, CalendarClock, CalendarRange, Clock, PackageX, ShieldAlert, ShieldOff, UserX, Check, Eraser } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnimatedList } from "@/components/ui/animated-list";
import { usePathname } from "next/navigation";
import { getAlertSummary, type AlertGroup, type AlertTone } from "@/lib/actions/alerts";
import { clearNotifications } from "@/lib/actions/notify-popup";
import { useAlertPulse, useAlertPulseRefresh } from "@/components/layout/alert-pulse-provider";

const HOVER_DELAY = 120;

const TONE: Record<AlertTone, { dot: string; text: string; ring: string }> = {
  red:   { dot: "bg-destructive",       text: "text-destructive",       ring: "ring-destructive/25" },
  amber: { dot: "bg-warm",              text: "text-warm",              ring: "ring-warm/25" },
  sky:   { dot: "bg-violet",            text: "text-violet",            ring: "ring-violet/25" },
  slate: { dot: "bg-muted-foreground",  text: "text-muted-foreground",  ring: "ring-border-strong/25" },
};
// key ต้องตรงกับที่ getAlertSummary() สร้าง — ไม่ตรงจะตกไปใช้ไอคอนกระดิ่งกลาง ๆ แทน
const ICON: Record<string, typeof Inbox> = {
  requests: Inbox, repair: Wrench, repairToday: Clock, loan: CalendarRange,
  pm: CalendarClock, pmToday: Clock, outofstock: PackageX, expirySoon: ShieldAlert,
  noowner: UserX, warrantyExpired: ShieldOff, lowstock: PackageX, expiryLater: ShieldAlert,
};

export function AlertBell() {
  const pathname = usePathname();
  // ชีพจรย้ายไป poll ที่ <AlertPulseProvider> ตัวเดียวแล้ว (2569-09-02) — เดิมกระดิ่ง poll เองที่นี่
  // แต่พอเมนูข้างต้องใช้เลขเดียวกันทำจุดแดง การ poll สองที่จะยิง query ซ้ำเป็นสองเท่าและเลขไม่ตรงกัน
  const pulse = useAlertPulse();
  const refreshPulse = useAlertPulseRefresh();
  const [groups, setGroups] = useState<AlertGroup[] | null>(null); // null = ยังไม่เคยโหลด
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const prevNew = useRef<number | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // มีคำร้องใหม่เข้ามาระหว่างเปิดหน้าอยู่ → สั่นกระดิ่ง + toast (ไม่เตือนรอบแรกที่โหลด)
  // เดิม logic นี้อยู่ในตัว poll เอง ตอนนี้ poll ย้ายไป provider แล้ว จึงเฝ้าค่าที่ context ส่งมาแทน
  useEffect(() => {
    const n = pulse.newRequests;
    if (prevNew.current !== null && n > prevNew.current) {
      const diff = n - prevNew.current;
      setRing(true);
      const t = setTimeout(() => setRing(false), 2500);
      toast.info(`มีคำร้องแจ้งปัญหาใหม่ ${diff} รายการ`, {
        action: { label: "ดูคำร้อง", onClick: () => { window.location.href = "/repairs/requests"; } },
      });
      setGroups(null); // ข้อมูลใน popover เก่าแล้ว บังคับโหลดใหม่ตอนเปิดครั้งหน้า
      prevNew.current = n;
      return () => clearTimeout(t);
    }
    prevNew.current = n;
  }, [pulse.newRequests]);

  // โหลดรายละเอียด 6 กลุ่มเฉพาะตอนผู้ใช้เปิด popover จริง ๆ
  useEffect(() => {
    if (!open || groups !== null || loadingGroups) return;
    setLoadingGroups(true);
    getAlertSummary()
      .then((s) => setGroups(s.groups))
      .catch(() => setGroups([]))
      .finally(() => setLoadingGroups(false));
  }, [open, groups, loadingGroups]);

  // จำนวนคำร้องใหม่บน title ของแท็บ — ผูกกับ pathname ด้วย
  // เพราะ Next เขียน title ใหม่ทุกครั้งที่เปลี่ยนหน้า prefix เดิมจะหายไป
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = pulse.newRequests > 0 ? `(${pulse.newRequests}) ${base}` : base;
  }, [pulse.newRequests, pathname]);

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

  // "ล้างการแจ้งเตือน" — sync ทุกเครื่องที่ล็อกอินบัญชีเดียวกัน (เขียนลง DB ไม่ใช่ localStorage)
  // รีเซ็ตแค่จุดตัด "อะไรถือว่าใหม่" สำหรับป๊อปอัปกลางจอ/Web Push เท่านั้น — รายการค้างจริง (เกินกำหนด/
  // ของหมด ฯลฯ) ในกลุ่มด้านล่างยังอยู่ครบเหมือนเดิม ไม่ได้ถูกลบ/ปิดงานอะไรทั้งสิ้น
  const handleClear = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await clearNotifications();
      await refreshPulse();
    } finally {
      setClearing(false);
    }
  };

  // badge = "ต้องลงมือวันนี้" เท่านั้น (ดู getAlertPulse) — กองงานสะสมอย่างของที่ตามหาตัวไม่เจอ
  // หรือประกันที่หมดไปแล้ว ยังเห็นได้ใน popover/กระดาน แต่ไม่บวกเลข ไม่งั้นเลขค้างหลักร้อยจนคนเมิน
  const count = pulse.redCount;

  return (
    <div ref={rootRef} className="relative" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count > 0 ? `การแจ้งเตือน ${count} รายการ` : "การแจ้งเตือน"}
        className={cn(
          "group relative flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground backdrop-blur-sm transition-all hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-8 sm:w-8",
          open && "border-primary/40 text-foreground"
        )}
      >
        <Bell className={cn("h-3.5 w-3.5", ring && "animate-bell-ring")} />
        {count > 0 && (
          <span className={cn(
            "absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-bold leading-none text-destructive-foreground",
            pulse.newRequests > 0 && "dark:shadow-[0_0_12px_-1px_hsl(var(--destructive))]"
          )}>
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="สรุปการแจ้งเตือน"
          // w-[21rem] (≈357px) คงที่ล้นจอ 375px แน่ ๆ เมื่อรวม padding ของ topbar (px-4) เข้าไปด้วย —
          // min() หดความกว้างลงตามจอจริง ไม่เกินระยะขอบ 1rem ทั้งสองข้างเมื่อจอแคบกว่า 21rem+2rem
          className="surface-menu absolute right-0 top-full z-50 mt-2 w-[min(21rem,calc(100vw_-_2rem))] rounded-2xl border border-border/80 p-2 dark:shadow-[0_28px_70px_-18px_rgba(0,0,0,0.7),0_0_44px_-16px_hsl(var(--primary)/0.4)] animate-in fade-in-0 zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between px-2 pb-2 pt-1">
            <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">การแจ้งเตือน</p>
            <div className="flex items-center gap-2">
              {/* บอกให้ชัดว่าเลขนี้คืออะไร — "N รายการ" ลอย ๆ ทำให้เข้าใจผิดว่าเป็นยอดรวมทุกอย่าง */}
              {count > 0 && <span className="text-2xs tabular-nums text-muted-foreground">ต้องทำวันนี้ {count}</span>}
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                title="ล้างการแจ้งเตือนใหม่ — ไม่ลบ/ไม่ปิดงานที่ยังค้างอยู่ แค่ให้ป๊อปอัป/กระดิ่งเริ่มนับใหม่ (sync ทุกเครื่อง)"
                className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-2xs text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Eraser className="h-3 w-3" /> ล้าง
              </button>
            </div>
          </div>

          {groups === null ? (
            <div className="space-y-1.5 px-2 py-3" aria-busy="true" aria-label="กำลังโหลดการแจ้งเตือน">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="h-6 w-6 shrink-0 animate-pulse rounded-lg bg-foreground/[0.07]" />
                  <span className="h-3 flex-1 animate-pulse rounded bg-foreground/[0.07]" />
                </div>
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-3 py-7 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary"><Check className="h-5 w-5" /></span>
              <p className="text-sm text-foreground">ไม่มีเรื่องค้าง</p>
              <p className="text-xs text-muted-foreground">ทุกอย่างเรียบร้อยดี</p>
            </div>
          ) : (
            // ไล่เข้ามาทีละแถว (stagger สั้นกว่าดีฟอลต์ เพราะเมนูนี้เปิดด้วย hover ได้ ต้องไม่รู้สึกอืด)
            // ส่งเป็น array ชุดเดียวรวมเส้นแบ่ง เพื่อให้ลำดับการไล่ต่อเนื่องทั้งก้อน
            <AnimatedList stagger={0.03} className="max-h-[26rem] space-y-1 overflow-y-auto">
              {[
                /* สองชั้น: "ต้องทำวันนี้" คือสิ่งที่เลขแดงนับ ส่วนกองงานสะสมเห็นได้แต่ไม่บวกเลข
                   ถ้าไม่แยก กองที่มีเป็นร้อยจะกลบงานจริงไม่กี่รายการจนหาไม่เจอ */
                ...groups.filter((g) => g.tier === "today").map((g) => (
                  <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />
                )),
                ...(groups.some((g) => g.tier === "backlog")
                  ? [
                      <p key="__backlog-divider" className="flex items-center gap-2 px-2 pb-1 pt-3 text-2xs font-medium uppercase tracking-wider text-muted-foreground">
                        <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
                        ค้างสะสม · ไม่ต้องรีบวันนี้
                        <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
                      </p>,
                      ...groups.filter((g) => g.tier === "backlog").map((g) => (
                        <GroupRow key={g.key} g={g} onNavigate={() => setOpen(false)} />
                      )),
                    ]
                  : []),
              ]}
            </AnimatedList>
          )}

          <Link href="/alerts" onClick={() => setOpen(false)}
            className="mt-1.5 flex items-center justify-center gap-1 rounded-xl border border-border-strong py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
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
        <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-2xs font-bold tabular-nums text-primary-foreground", tone.dot)}>{g.count}</span>
      </div>
      <ul className="mt-1 space-y-0.5 pl-8">
        {g.items.map((it, i) => (
          <li key={i} className="truncate text-2xs text-muted-foreground">{it.name} · {it.sub}</li>
        ))}
        {g.count > g.items.length && <li className="text-2xs text-muted-foreground">และอีก {g.count - g.items.length} รายการ</li>}
      </ul>
    </Link>
  );
}
