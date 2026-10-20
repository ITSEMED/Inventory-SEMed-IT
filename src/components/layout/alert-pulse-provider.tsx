"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getAlertPulse, type PopupPulseItem } from "@/lib/actions/alerts";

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

const POLL_MS = 60_000;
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
    tick();
    // ไม่ poll ตอนแท็บถูกซ่อน — กันยิง query ทิ้งขณะผู้ใช้ไปทำอย่างอื่น แล้ว sync ทันทีตอนกลับมา
    const id = setInterval(() => { if (!document.hidden) tick(); }, POLL_MS);
    const onVis = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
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

/** poll ใหม่ทันที (ไม่รอรอบ 60 วิ) — ใช้หลังกด "ล้างการแจ้งเตือน" ให้ badge ขยับเห็นผลทันที */
export function useAlertPulseRefresh(): () => Promise<void> {
  const ctx = useContext(PulseContext);
  return ctx?.refresh ?? (async () => {});
}
