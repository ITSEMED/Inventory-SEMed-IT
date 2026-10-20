"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { IDLE_TIMEOUT_MS as IDLE_MS } from "@/lib/session-config";

const WARN_MS = 60 * 1000;          // เตือนล่วงหน้า 60 วินาทีก่อนเด้งออก
const COOKIE_THROTTLE = 20 * 1000;  // เขียน cookie อย่างมากทุก 20 วิ
// อายุคุกกี้ต้องยาวกว่า IDLE_MS เสมอ (เหมือน proxy.ts ที่เช็คฝั่งเซิร์ฟเวอร์) — ไม่งั้นถ้าปิดแท็บไปแล้ว
// เปิดใหม่หลังคุกกี้หมดอายุแต่ยังไม่ถึงเวลา idle จริง proxy.ts จะเห็นคุกกี้หายแล้วตีความว่า "เพิ่งเข้าใหม่"
// แทนที่จะบังคับออกจากระบบตามเวลาที่ตั้งไว้จริง (ตัว setTimeout ในไฟล์นี้บังคับ logout ได้เองถ้าแท็บยังเปิด
// ค้างอยู่ แต่ถ้าปิดแท็บไปแล้ว มีแค่คุกกี้นี้เท่านั้นที่ยังบอกได้ว่าห่างจาก activity ล่าสุดไปเท่าไร)
const COOKIE_MAX_AGE_SEC = Math.ceil(IDLE_MS / 1000) * 2;

/** ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งานเกินเวลาที่ตั้งไว้ (ดู IDLE_TIMEOUT_MS) — เตือนล่วงหน้า 60 วิ ให้กด "อยู่ต่อ" ได้ */
export function IdleLogout() {
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdown = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastCookie = useRef(0);
  const loggingOut = useRef(false);
  // วินาทีที่เหลือก่อนเด้งออก — null = ยังไม่เตือน (ไม่แสดง modal)
  const [secLeft, setSecLeft] = useState<number | null>(null);
  // เก็บ reset ล่าสุดไว้ให้ปุ่ม "อยู่ต่อ" เรียกได้ (reset ถูกสร้างใหม่ใน effect)
  const resetRef = useRef<() => void>(() => {});
  // mirror secLeft ลง ref เพื่อให้ event handler (สร้างครั้งเดียว) อ่านค่าล่าสุดได้
  const secLeftRef = useRef<number | null>(null);
  secLeftRef.current = secLeft;

  useEffect(() => {
    const clearTimers = () => {
      if (warnTimer.current) clearTimeout(warnTimer.current);
      if (countdown.current) clearInterval(countdown.current);
      warnTimer.current = null;
      countdown.current = null;
    };

    const logout = async () => {
      if (loggingOut.current) return;
      loggingOut.current = true;
      clearTimers();
      document.cookie = "last_activity=; path=/; max-age=0";
      try { await createClient().auth.signOut(); } catch { /* ignore */ }
      window.location.href = "/login?timeout=1";
    };

    const startWarning = () => {
      if (loggingOut.current) return;
      let left = Math.round(WARN_MS / 1000);
      setSecLeft(left);
      countdown.current = setInterval(() => {
        left -= 1;
        if (left <= 0) { logout(); return; }
        setSecLeft(left);
      }, 1000);
    };

    const reset = () => {
      if (loggingOut.current) return;
      clearTimers();
      setSecLeft(null);
      warnTimer.current = setTimeout(startWarning, IDLE_MS - WARN_MS);
      const now = Date.now();
      if (now - lastCookie.current > COOKIE_THROTTLE) {
        lastCookie.current = now;
        document.cookie = `last_activity=${now}; path=/; max-age=${COOKIE_MAX_AGE_SEC}; samesite=lax`;
      }
    };
    resetRef.current = reset;

    // ระหว่างแสดง modal เตือน อย่าให้ mousemove/scroll เผลอรีเซ็ตเอง — ผู้ใช้ต้องกดปุ่มยืนยัน
    const onActivity = () => { if (secLeftRef.current === null) reset(); };

    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    // กลับมาโฟกัสแท็บ → ถ้ายังไม่ได้เตือน เริ่มจับเวลาใหม่
    const onVisible = () => { if (document.visibilityState === "visible" && secLeftRef.current === null) reset(); };
    document.addEventListener("visibilitychange", onVisible);

    reset(); // เริ่มจับเวลา + เขียน cookie แรก
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (secLeft === null) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-warn-title"
      aria-describedby="idle-warn-desc"
      className="nxil"
    >
      {/* ธีม nx (.nxil- ใน nx-shell.css) — วาดใต้ .app-root.nxs จึงใช้ --nx-* ได้ · แถบ = เวลาที่เหลือจาก 60 วิ */}
      <div className="nxil-card">
        <span className="nxil-n" aria-hidden="true">{secLeft}</span>
        <h2 id="idle-warn-title">กำลังจะออกจากระบบ</h2>
        <p id="idle-warn-desc" aria-live="polite">
          ไม่มีการใช้งานมาสักพัก ระบบจะออกจากระบบอัตโนมัติใน <b>{secLeft}</b> วินาที
        </p>
        <span className="nxil-bar" aria-hidden="true"><i style={{ transform: `scaleX(${secLeft / (WARN_MS / 1000)})` }} /></span>
        <button type="button" autoFocus onClick={() => resetRef.current()} className="nxil-go">
          อยู่ต่อในระบบ
        </button>
      </div>
    </div>
  );
}
