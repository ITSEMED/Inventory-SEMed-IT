"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X, Bell } from "lucide-react";
import { useAlertPulse } from "@/components/layout/alert-pulse-provider";

/**
 * ป๊อปอัปกลางจอ เด้งเองเมื่อมีคำร้อง/งานใหม่เข้ามาในหมวดที่ผู้ใช้คนนี้เปิดไว้ (ตั้งได้ที่ /profile) —
 * ต่างจาก toast มุมจอเดิมใน alert-bell.tsx ตรงที่ (1) อยู่กลางจอจริง เห็นชัดกว่า (2) กรองตามหมวดที่
 * เกี่ยวกับผู้ใช้คนนั้นเท่านั้น — โปรแกรมเมอร์ HIS จะไม่เห็นป๊อปอัปงานกราฟิก เป็นต้น
 *
 * ใช้ `pulse.popup[].unreadCount` ตัวเดียวกับกระดิ่ง (สร้างจาก getAlertPulse ที่ poll อยู่แล้วทุก 60 วิ
 * ไม่ยิง query เพิ่ม) diff เทียบกับรอบก่อนหน้า — รอบแรกที่โหลดหน้าไม่เด้ง (กันของเก่าที่ยังไม่ถูกล้าง
 * เด้งรัวตอนเปิดเว็บใหม่) เด้งเฉพาะตอนตัวเลข "เพิ่มขึ้น" จากรอบก่อนเท่านั้น
 */

type Toast = { id: string; label: string; href: string; diff: number };

const AUTO_DISMISS_MS = 10_000;
const MAX_VISIBLE = 4;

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
          additions.push({
            id: `${item.key}-${item.unreadCount}-${Date.now()}`,
            label: item.label,
            href: item.href,
            diff: item.unreadCount - before,
          });
        }
      }
      if (additions.length > 0) {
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
      className="pointer-events-none fixed inset-0 z-[95] flex flex-col items-center justify-center gap-2.5 px-4"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="surface-menu pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border border-primary/30 p-3.5 dark:shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75),0_0_50px_-14px_hsl(var(--primary)/0.5)] shadow-2xl animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 duration-200"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/25">
            <Bell className="h-4 w-4 animate-bell-ring" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{t.label}</p>
            <p className="text-xs text-muted-foreground">
              {t.diff > 1 ? `เข้ามาใหม่ ${t.diff} รายการ` : "เข้ามาใหม่ 1 รายการ"}
            </p>
          </div>
          <Link
            href={t.href}
            onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
            className="shrink-0 rounded-xl border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            ไปดู
          </Link>
          <button
            type="button"
            onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
            className="shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label="ปิด"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
