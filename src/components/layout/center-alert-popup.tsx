"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { X, ArrowRight } from "lucide-react";
import { useAlertPulse } from "@/components/layout/alert-pulse-provider";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";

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
 *
 * (ต่อ) ผ่านรีวิว /frontend-design + /ui-ux-pro-max แล้วแก้ 3 จุด: (1) ไอคอน SVG (lucide-react) แทน
 * อิโมจิ — อิโมจิเรนเดอร์ไม่เสถียรข้ามเบราว์เซอร์/OS และ screen reader อ่านแต่ละตัวไม่เหมือนกัน ต่างจาก
 * SVG ที่คุมได้แน่นอนเหมือนไอคอนที่เหลือทั้งแอป (2) hover/focus แล้วนาฬิกา auto-dismiss หยุดนับ — อ่าน
 * เนื้อหา 2 บรรทัดที่ยาวขึ้นได้ทันโดยไม่ต้องรีบ (3) เคารพ prefers-reduced-motion — ตัด entrance
 * animation กับแถบนับถอยหลังออกให้คนที่ตั้งค่านี้ไว้ (toast ยังหายตรงเวลาเดิม แค่ไม่มีแอนิเมชัน)
 *
 * 2569-10-20 ย้ายเข้าธีม nx (แบบ A docs/mockups/center-alert-nx-minimal.html ผู้ใช้เลือก) — หน้าตาอยู่ที่
 * nx-shell.css (.nxca-) · ไอคอนและสีของแต่ละใบมาจากการ์ดบริการบน /service ที่หมวดนั้นตรงกัน
 * (POPUP_CATEGORY_META[key].service → PUBLIC_SERVICES.icon + --nxhb-<บริการ>) ผู้ใช้ขอให้สีตรงกับ /service
 */

type Toast = {
  id: string; key: PopupCategoryKey; service: ServiceKey; label: string; goLabel: string; href: string;
  diff: number; name: string; detail: string;
};

const AUTO_DISMISS_MS = 15_000; // ต้องตรงกับ nxca-shrink ใน nx-shell.css เสมอ
const MAX_VISIBLE = 3;

/** ตัวจับเวลาที่ pause/resume ได้จริง (ไม่ใช่แค่ setTimeout เดียวจบ) — เก็บ remaining ms ไว้ตอน pause
 *  แล้วนับต่อจากตรงนั้นตอน resume แทนที่จะรีเซ็ตเป็น AUTO_DISMISS_MS ใหม่ */
function usePausableTimers(onExpire: (id: string) => void) {
  const timers = useRef(new Map<string, { timeoutId: ReturnType<typeof setTimeout>; startedAt: number; remaining: number }>());

  const start = useCallback((id: string, ms: number) => {
    const timeoutId = setTimeout(() => { timers.current.delete(id); onExpire(id); }, ms);
    timers.current.set(id, { timeoutId, startedAt: Date.now(), remaining: ms });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (!t) return;
    clearTimeout(t.timeoutId);
    t.remaining = Math.max(0, t.remaining - (Date.now() - t.startedAt));
  }, []);

  const resume = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (!t) return;
    t.startedAt = Date.now();
    t.timeoutId = setTimeout(() => { timers.current.delete(id); onExpire(id); }, t.remaining);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clear = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) { clearTimeout(t.timeoutId); timers.current.delete(id); }
  }, []);

  const clearAll = useCallback(() => {
    timers.current.forEach((t) => clearTimeout(t.timeoutId));
    timers.current.clear();
  }, []);

  return { start, pause, resume, clear, clearAll };
}

export function CenterAlertPopupHost() {
  const pulse = useAlertPulse();
  const prevRef = useRef<Map<string, number> | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pausedIds, setPausedIds] = useState<Set<string>>(new Set());

  const dismiss = useCallback((id: string) => {
    setToasts((cur) => cur.filter((x) => x.id !== id));
    setPausedIds((cur) => { if (!cur.has(id)) return cur; const next = new Set(cur); next.delete(id); return next; });
  }, []);

  const timers = usePausableTimers(dismiss);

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
            key: item.key,
            service: meta.service,
            label: item.label,
            goLabel: meta.goLabel,
            href: item.href,
            diff: item.unreadCount - before,
            name: item.latest?.name ?? "",
            detail: item.latest?.detail ?? "",
          });
        }
      }
      if (additions.length > 0) {
        setToasts((cur) => {
          // ซ้อนได้สูงสุด MAX_VISIBLE — ใบเก่าสุดถูกดันออกถ้าเกิน (การ์ดใหญ่ขึ้นแล้ว 4+ ใบกินจอเกินไป)
          const next = [...cur, ...additions].slice(-MAX_VISIBLE);
          const dropped = cur.filter((t) => !next.some((n) => n.id === t.id));
          dropped.forEach((t) => timers.clear(t.id));
          for (const a of additions) if (next.some((n) => n.id === a.id)) timers.start(a.id, AUTO_DISMISS_MS);
          return next;
        });
      }
    }
    prevRef.current = new Map(pulse.popup.map((p) => [p.key, p.unreadCount]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse.popup]);

  useEffect(() => () => timers.clearAll(), [timers]);

  if (toasts.length === 0) return null;

  return (
    <div className="nxca" aria-live="polite">
      {toasts.map((t) => {
        const Icon = PUBLIC_SERVICES[t.service].icon;
        const paused = pausedIds.has(t.id);
        return (
          <div
            key={t.id}
            role="status"
            onMouseEnter={() => { timers.pause(t.id); setPausedIds((cur) => new Set(cur).add(t.id)); }}
            onMouseLeave={() => { timers.resume(t.id); setPausedIds((cur) => { const next = new Set(cur); next.delete(t.id); return next; }); }}
            onFocus={() => { timers.pause(t.id); setPausedIds((cur) => new Set(cur).add(t.id)); }}
            onBlur={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; // โฟกัสย้ายไปปุ่มข้างในการ์ดเดียวกัน ไม่นับว่าออก
              timers.resume(t.id);
              setPausedIds((cur) => { const next = new Set(cur); next.delete(t.id); return next; });
            }}
            className={paused ? "nxca-card paused" : "nxca-card"}
            data-s={t.service}
          >
            <div className="nxca-h">
              <span className="nxca-ic">
                <Icon strokeWidth={1.6} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="nxca-k"><i aria-hidden="true" />เข้ามาใหม่ · {t.diff} รายการ</div>
                <p className="nxca-t">{t.label}</p>
              </div>
            </div>
            {(t.name || t.detail) && (
              <div className="nxca-who">
                {t.name && <b>{t.name}</b>}
                {t.detail && <span>{t.detail}</span>}
              </div>
            )}
            {t.diff > 1 && (t.name || t.detail) && <p className="nxca-more">และอีก {t.diff - 1} รายการ</p>}
            <div className="nxca-act">
              <Link href={t.href} onClick={() => dismiss(t.id)} className="nxca-go">
                {t.goLabel} <ArrowRight strokeWidth={1.8} aria-hidden="true" />
              </Link>
              <button type="button" onClick={() => dismiss(t.id)} className="nxca-x" aria-label={`ปิดแจ้งเตือน${t.label}`}>
                <X strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
            <span className="nxca-bar" aria-hidden="true"><i /></span>
          </div>
        );
      })}
    </div>
  );
}
