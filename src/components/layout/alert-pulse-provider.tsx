"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getAlertPulse, type PopupPulseItem } from "@/lib/actions/alerts";
import { subscribeRefresh } from "@/lib/realtime/hub";
import type { RefreshTopic } from "@/lib/realtime/topics";

/**
 * แหล่ง poll เดียวของ "ชีพจรแจ้งเตือน" ทั้งแอป
 *
 * ก่อนหน้านี้มีแค่กระดิ่ง (`alert-bell.tsx`) ที่ poll `getAlertPulse()` เองทุก 60 วิ พอผู้ใช้ขอจุดแดง
 * ข้างเมนู "คำร้องแจ้งปัญหา" เพิ่ม (2569-09-02) ถ้าให้ `sidebar.tsx` poll เองอีกตัวจะกลายเป็นยิง
 * `getAlertPulse()` สองรอบพร้อมกันตลอดเวลา = **22 count query ต่อนาทีต่อผู้ใช้หนึ่งคน** (ตัว action
 * เดียวยิง 11 query ขนานกัน) และเลขสองที่ยังมีโอกาสไม่ตรงกันชั่วขณะเพราะ poll คนละจังหวะ
 *
 * จึงยกการ poll ขึ้นมาไว้ที่ provider ตัวเดียวใน `(main)/layout.tsx` แล้วให้กระดิ่ง/เมนูข้าง/แถบล่าง
 * อ่านค่าเดียวกัน — จำนวน query เท่าเดิมกับตอนมีแต่กระดิ่ง และทุกจุดบนจอนับตรงกันเสมอ
 *
 * ต้องอยู่ใน layout ไม่ใช่ใน component ใดตัวหนึ่ง เพราะ `<Sidebar>` กับ `<AlertBell>` (อยู่ใน
 * `topbar.tsx` ที่แต่ละหน้า render ผ่าน PageShell) เป็นคนละสาขาของ tree กัน
 */

export type AlertPulse = { newRequests: number; redCount: number; popup: PopupPulseItem[]; menuDots: Record<string, number> };
type PulseContextValue = { pulse: AlertPulse; refresh: () => Promise<void> };

const PulseContext = createContext<PulseContextValue | null>(null);

/**
 * จังหวะถาม server (ลด CPU ของ Vercel 2569-11-14 — เดิมทุกแท็บถามทุก 60 วิ ตลอดวัน)
 *
 * ของใหม่เข้ามา (คำร้อง/งานกราฟิก/ใบขอสิทธิ์/ใบเบิก/คำขอยืม) **ถามทันที** ผ่านสัญญาณเรียลไทม์ — ไม่ต้องรอรอบ
 * (ผู้ใช้กำชับ: ticket เข้าแล้วต้องเด้งให้เห็นเลย กลัวตก KPI) · รอบถามตามเวลาเป็นแค่ตาข่ายสำรอง:
 * - ช่องเรียลไทม์ต่อครบ → ทุก 3 นาที และหยุดเมื่อไม่มีใครขยับเมาส์/กดแป้นเกิน 10 นาที (สัญญาณยังปลุกได้เสมอ)
 * - ช่องหลุดหรือต่อไม่ได้ (เน็ตบล็อก wss) → กลับไปถามทุก 60 วิ แบบเดิม ไม่หยุดตอนว่าง
 */
const POLL_MS = 3 * 60_000;
const POLL_MS_NO_REALTIME = 60_000;
const IDLE_MS = 10 * 60_000;
const CHECK_EVERY_MS = 30_000;
/** สัญญาณมาติด ๆ กัน (เปลี่ยนสถานะหลายใบทีเดียว) ถามครั้งเดียว */
const SIGNAL_DEBOUNCE_MS = 1_500;
/** หัวข้อที่ยิงเมื่อมีของใหม่หรือมีคนแก้ใบ — ครอบคลุมทุกหมวดของป๊อปอัปกลางจอและจุดแดงที่เมนู */
const PULSE_TOPICS: RefreshTopic[] = ["repair-requests", "design-requests", "alerts"];
const EMPTY_PULSE: AlertPulse = { newRequests: 0, redCount: 0, popup: [], menuDots: {} };

/** ค่าชีพจรเป็น JSON ล้วน (ตัวเลข/ข้อความ) เทียบด้วย JSON.stringify ได้ตรงตัว — ลำดับ key มาจาก action ตัวเดียวกันเสมอ */
function samePulse(a: AlertPulse, b: AlertPulse): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function AlertPulseProvider({ children }: { children: React.ReactNode }) {
  const [pulse, setPulse] = useState<AlertPulse>(EMPTY_PULSE);

  const tick = useCallback(async () => {
    try {
      const next = await getAlertPulse();
      // ค่าไม่เปลี่ยน = คืน object เดิม — ไม่งั้นทุกรอบ poll สร้าง object ใหม่ แล้ว Sidebar/กระดิ่ง/ป๊อปอัปเรนเดอร์ใหม่ทั้งหมดทุก 60 วิ
      setPulse((prev) => (samePulse(prev, next) ? prev : next));
    } catch {
      /* เงียบไว้ — ชีพจรแจ้งเตือนพังไม่ควรทำให้ทั้งหน้าพัง (พฤติกรรมเดิมของกระดิ่ง) */
    }
  }, []);

  useEffect(() => {
    let lastTick = 0;
    let lastInput = Date.now();
    const run = () => { lastTick = Date.now(); void tick(); };
    run();

    // สัญญาณเรียลไทม์ → ถามทันที แม้แท็บถูกซ่อนอยู่ (ชื่อแท็บ/เสียงเตือนได้ขึ้นทันที — ถามครั้งเดียวต่อสัญญาณ ไม่แพง)
    let sigTimer: ReturnType<typeof setTimeout> | null = null;
    const onSignal = () => { if (sigTimer) clearTimeout(sigTimer); sigTimer = setTimeout(run, SIGNAL_DEBOUNCE_MS); };
    const live = new Map<RefreshTopic, boolean>();
    const allLive = () => PULSE_TOPICS.every((t) => live.get(t) === true);
    const unsubs = PULSE_TOPICS.map((t) => subscribeRefresh(t, {
      onSignal,
      onStatus: (status) => {
        const up = status === "SUBSCRIBED";
        // ช่องกลับมาหลังหลุด = อาจพลาดสัญญาณระหว่างนั้น (Realtime ไม่ส่งย้อนหลัง) → ถามทันทีหนึ่งครั้ง
        if (up && live.get(t) === false) run();
        live.set(t, up);
      },
    }));

    const id = setInterval(() => {
      if (document.hidden) return;
      const now = Date.now();
      const realtime = allLive();
      if (realtime && now - lastInput > IDLE_MS) return;
      if (now - lastTick >= (realtime ? POLL_MS : POLL_MS_NO_REALTIME)) run();
    }, CHECK_EVERY_MS);

    // กลับมาจากว่าง/กลับมาที่แท็บ = ถามทันที (ถ้าไม่ได้เพิ่งถามไป) — ไม่ต้องรอรอบถัดไป
    const onInput = () => {
      const now = Date.now();
      const wasIdle = now - lastInput > IDLE_MS;
      lastInput = now;
      if (wasIdle && now - lastTick > CHECK_EVERY_MS) run();
    };
    const onVis = () => { if (!document.hidden && Date.now() - lastTick > CHECK_EVERY_MS) run(); };
    const INPUT_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"] as const;
    for (const ev of INPUT_EVENTS) window.addEventListener(ev, onInput, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      if (sigTimer) clearTimeout(sigTimer);
      for (const u of unsubs) u();
      for (const ev of INPUT_EVENTS) window.removeEventListener(ev, onInput);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [tick]);

  const value = useMemo(() => ({ pulse, refresh: tick }), [pulse, tick]);
  return <PulseContext.Provider value={value}>{children}</PulseContext.Provider>;
}

/**
 * คืนค่าชีพจรล่าสุด — ใช้ได้เฉพาะใต้ `<AlertPulseProvider>`
 *
 * นอก provider (เช่นหน้าสาธารณะที่ไม่ได้อยู่ใต้ `(main)/layout.tsx`) คืน 0 ทั้งคู่แทนการ throw
 * เพื่อให้ component ที่ใช้ร่วมกันสองที่ยัง render ได้ตามปกติ แค่ไม่มีจุดแดง/ตัวเลข
 */
export function useAlertPulse(): AlertPulse {
  return useContext(PulseContext)?.pulse ?? EMPTY_PULSE;
}

/** poll ใหม่ทันที (ไม่รอรอบถัดไป) — ใช้หลังกด "ล้างการแจ้งเตือน" ให้ badge ขยับเห็นผลทันที */
export function useAlertPulseRefresh(): () => Promise<void> {
  const ctx = useContext(PulseContext);
  return ctx?.refresh ?? (async () => {});
}
