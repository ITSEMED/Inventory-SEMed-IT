"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useAlertPulse } from "@/components/layout/alert-pulse-provider";
import { POPUP_CATEGORY_META, type PopupAccent } from "@/lib/notify-popup";
import { cn } from "@/lib/utils";

/**
 * ป๊อปอัปกลางจอ เด้งเองเมื่อมีคำร้อง/งานใหม่เข้ามาในหมวดที่ผู้ใช้คนนี้เปิดไว้ (ตั้งได้ที่ /profile) —
 * ต่างจาก toast มุมจอเดิมใน alert-bell.tsx ตรงที่ (1) อยู่กลางจอจริง เห็นชัดกว่า (2) กรองตามหมวดที่
 * เกี่ยวกับผู้ใช้คนนั้นเท่านั้น — โปรแกรมเมอร์ HIS จะไม่เห็นป๊อปอัปงานกราฟิก เป็นต้น
 *
 * ใช้ `pulse.popup[].unreadCount` ตัวเดียวกับกระดิ่ง (สร้างจาก getAlertPulse ที่ poll อยู่แล้วทุก 60 วิ
 * ไม่ยิง query เพิ่ม) diff เทียบกับรอบก่อนหน้า — รอบแรกที่โหลดหน้าไม่เด้ง (กันของเก่าที่ยังไม่ถูกล้าง
 * เด้งรัวตอนเปิดเว็บใหม่) เด้งเฉพาะตอนตัวเลข "เพิ่มขึ้น" จากรอบก่อนเท่านั้น
 *
 * ขนาด/พฤติกรรม (2569-09-14 ขยายตามรีวิว mockup กับผู้ใช้): กว้าง 448px (จาก 384px) เน้นสีตามหมวด
 * (เหมือน StreamBadge — primary/sky/warm/violet) หายเองใน 15 วิ (จาก 10) พร้อมแถบนับถอยหลัง ซ้อนได้
 * สูงสุด 3 ใบ (จาก 4 — ใบเก่าสุดถูกดันออกถ้าเกิน) โชว์ชื่อผู้แจ้ง/ผู้ขอ + อาการย่อล่าสุด 1 รายการ
 */

type Toast = { id: string; accent: PopupAccent; emoji: string; label: string; href: string; diff: number; name: string; detail: string };

const AUTO_DISMISS_MS = 15_000; // ต้องตรงกับ animate-toast-shrink ใน tailwind.config.ts เสมอ
const MAX_VISIBLE = 3;

const ACCENT: Record<PopupAccent, { icon: string; btn: string; bar: string }> = {
  primary: { icon: "bg-primary/15 text-primary", btn: "bg-primary/15 text-primary border-primary/30 hover:bg-primary/25", bar: "bg-primary" },
  sky:     { icon: "bg-sky/15 text-sky",         btn: "bg-sky/15 text-sky border-sky/30 hover:bg-sky/25",                 bar: "bg-sky" },
  warm:    { icon: "bg-warm/15 text-warm",       btn: "bg-warm/15 text-warm border-warm/30 hover:bg-warm/25",             bar: "bg-warm" },
  violet:  { icon: "bg-violet/15 text-violet",   btn: "bg-violet/15 text-violet border-violet/30 hover:bg-violet/25",     bar: "bg-violet" },
};

export function CenterAlertPopupHost() {
  const pulse = useAlertPulse();
  const prevRef = useRef<Map<string, number> | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const prev = prevRef.current;
    if (prev) {
      const additions: Toast[] = [];
      for (const item of pulse.popup) {
        const before = prev.get(item.key);
        if (before !== undefined && item.unreadCount > before) {
          const meta = POPUP_CATEGORY_META[item.key];
          additions.push({
            id: `${item.key}-${item.unreadCount}-${Date.now()}`,
            accent: meta.accent,
            emoji: meta.emoji,
            label: item.label,
            href: item.href,
            diff: item.unreadCount - before,
            name: item.latest?.name ?? "",
            detail: item.latest?.detail ?? "",
          });
        }
      }
      if (additions.length > 0) {
        // ซ้อนได้สูงสุด MAX_VISIBLE — ใบเก่าสุดถูกดันออกถ้าเกิน (การ์ดใหญ่ขึ้นแล้ว 4+ ใบกินจอเกินไป)
        setToasts((cur) => [...cur, ...additions].slice(-MAX_VISIBLE));
      }
    }
    prevRef.current = new Map(pulse.popup.map((p) => [p.key, p.unreadCount]));
  }, [pulse.popup]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((t) =>
      setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== t.id)), AUTO_DISMISS_MS)
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toasts.length]);

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[95] flex flex-col items-center justify-center gap-3 px-4"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const a = ACCENT[t.accent];
        const sub = [t.name, t.detail].filter(Boolean).join(" · ");
        return (
          <div
            key={t.id}
            role="status"
            className="surface-menu pointer-events-auto w-full max-w-[28rem] rounded-2xl border border-border/80 p-5 dark:shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75),0_0_46px_-18px_hsl(var(--primary)/0.35)] shadow-2xl animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 duration-200"
          >
            <div className="flex items-start gap-3">
              <span className={cn("flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[13px] text-xl", a.icon)}>
                {t.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-manrope text-base font-bold tracking-tight text-foreground">{t.label}</p>
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                  {sub || (t.diff > 1 ? `เข้ามาใหม่ ${t.diff} รายการ` : "เข้ามาใหม่ 1 รายการ")}
                </p>
                {t.diff > 1 && sub && (
                  <p className="mt-0.5 text-2xs text-muted-foreground">และอีก {t.diff - 1} รายการ</p>
                )}
                <div className="mt-4 flex items-stretch gap-2">
                  <Link
                    href={t.href}
                    onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
                    className={cn(
                      "flex h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[11px] border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                      a.btn
                    )}
                  >
                    ไปดู <span aria-hidden="true">→</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
                    className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] border border-border text-muted-foreground transition-colors hover:border-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    aria-label="ปิด"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-4 h-[3px] overflow-hidden rounded-full bg-foreground/[0.08]">
              <span className={cn("block h-full w-full origin-left animate-toast-shrink", a.bar)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
