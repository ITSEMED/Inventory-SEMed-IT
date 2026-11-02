"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { IDLE_TIMEOUT_MS as IDLE_MS } from "@/lib/session-config";

const WARN_MS = 60 * 1000;          // เตือนล่วงหน้า 60 วินาทีก่อนเด้งออก
// คุกกี้เวลาใช้งานล่าสุด server เป็นคนออกและเซ็น (httpOnly — src/lib/idle-cookie.ts) ฝั่งนี้เขียนเองไม่ได้แล้ว
// ขยับเมาส์/พิมพ์โดยไม่เปลี่ยนหน้า = ไม่มีคำขอผ่าน proxy → ต้อง ping ให้ server ต่อเวลา · ระยะนี้ผูกกับ
// IDLE_SERVER_GRACE_MS ใน idle-cookie.ts (server เผื่อเวลาให้ไว้แล้ว) ถ้าขยายตรงนี้ต้องขยายฝั่งนั้นด้วย
const PING_THROTTLE_MS = 60 * 1000;

/**
 * ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งานเกินเวลาที่ตั้งไว้ (ดู IDLE_TIMEOUT_MS) — เตือนล่วงหน้า 60 วิ ให้กด "อยู่ต่อ" ได้
 * remembered = session ที่เปิด "จดจำฉัน": ไม่ตั้งนาฬิกาฝั่งนี้ ยัง ping ต่อเวลาตามปกติ แล้วให้ proxy ตัดสินเมื่อครบ 30 วัน —
 * setTimeout รับได้ไม่เกิน 2^31-1 ms (~24.8 วัน) เกินนี้จะล้นแล้วทำงานทันที หน้าเตือนจะเด้งขึ้นทุกครั้งที่เปิดหน้า
 */
export function IdleLogout({ remembered = false }: { remembered?: boolean }) {
  const warnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdown = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastPing = useRef(0);
  const loggingOut = useRef(false);
  // วินาทีที่เหลือก่อนเด้งออก — null = ยังไม่เตือน (ไม่แสดง modal)
  const [secLeft, setSecLeft] = useState<number | null>(null);
  // เก็บ reset ล่าสุดไว้ให้ปุ่ม "อยู่ต่อ" เรียกได้ (reset ถูกสร้างใหม่ใน effect)
  const resetRef = useRef<(force?: boolean) => void>(() => {});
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

    // force = ปุ่ม "อยู่ต่อ" — ต้องถึง server ทันที ไม่รอ throttle (เวลาในคุกกี้อาจใกล้หมดแล้ว)
    const ping = (force: boolean) => {
      const now = Date.now();
      if (!force && now - lastPing.current < PING_THROTTLE_MS) return;
      lastPing.current = now;
      fetch("/api/session/ping", { method: "POST", cache: "no-store", credentials: "same-origin" })
        .then((res) => {
          // 401 = server ตัดสินว่าหมดเวลาแล้ว · ถูกพาไป /login = session หายไปแล้ว (ออกจากระบบที่แท็บอื่น ฯลฯ)
          if (res.status === 401 || (res.redirected && new URL(res.url).pathname.startsWith("/login"))) logout();
        })
        .catch(() => { lastPing.current = 0; }); // เน็ตหลุด — ขยับครั้งถัดไปค่อยลองใหม่
    };

    const reset = (force = false) => {
      if (loggingOut.current) return;
      clearTimers();
      setSecLeft(null);
      if (!remembered) warnTimer.current = setTimeout(startWarning, IDLE_MS - WARN_MS);
      ping(force);
    };
    resetRef.current = reset;

    // ระหว่างแสดง modal เตือน อย่าให้ mousemove/scroll เผลอรีเซ็ตเอง — ผู้ใช้ต้องกดปุ่มยืนยัน
    const onActivity = () => { if (secLeftRef.current === null) reset(); };

    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    // กลับมาโฟกัสแท็บ → ถ้ายังไม่ได้เตือน เริ่มจับเวลาใหม่
    const onVisible = () => { if (document.visibilityState === "visible" && secLeftRef.current === null) reset(); };
    document.addEventListener("visibilitychange", onVisible);

    lastPing.current = Date.now(); // หน้านี้เพิ่งโหลดผ่าน proxy มา (ต่อเวลาให้แล้ว) ไม่ต้อง ping ซ้ำทันที
    reset(); // เริ่มจับเวลา
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remembered]);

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
        <button type="button" autoFocus onClick={() => resetRef.current(true)} className="nxil-go">
          อยู่ต่อในระบบ
        </button>
      </div>
    </div>
  );
}
