"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

const IDLE_MS = 15 * 60 * 1000;     // 15 นาที
const COOKIE_THROTTLE = 20 * 1000;  // เขียน cookie อย่างมากทุก 20 วิ

/** ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งานเกิน 15 นาที แล้วให้ล็อกอินใหม่ */
export function IdleLogout() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCookie = useRef(0);
  const loggingOut = useRef(false);

  useEffect(() => {
    const logout = async () => {
      if (loggingOut.current) return;
      loggingOut.current = true;
      document.cookie = "last_activity=; path=/; max-age=0";
      try { await createClient().auth.signOut(); } catch { /* ignore */ }
      window.location.href = "/login?timeout=1";
    };

    const reset = () => {
      if (loggingOut.current) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(logout, IDLE_MS);
      const now = Date.now();
      if (now - lastCookie.current > COOKIE_THROTTLE) {
        lastCookie.current = now;
        document.cookie = `last_activity=${now}; path=/; max-age=3600; samesite=lax`;
      }
    };

    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    // กลับมาโฟกัสแท็บ → เช็คว่าเกินเวลาหรือยัง
    const onVisible = () => { if (document.visibilityState === "visible") reset(); };
    document.addEventListener("visibilitychange", onVisible);

    reset(); // เริ่มจับเวลา + เขียน cookie แรก
    return () => {
      events.forEach((e) => window.removeEventListener(e, reset));
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return null;
}
