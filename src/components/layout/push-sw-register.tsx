"use client";

import { useEffect } from "react";

/**
 * ลงทะเบียน Service Worker แบบเงียบทุกครั้งที่เปิดแอป — ไม่ขอ permission เอง (ต้องกดปุ่มที่ /profile
 * ก่อน) แค่กัน browser ลืม registration ถ้าเคยกดยินยอมไว้ก่อนหน้านี้แล้วแต่ไม่ได้กลับมาหน้า /profile อีก
 * `register()` idempotent อยู่แล้ว (เรียกซ้ำไม่มีผลข้างเคียง) เบราว์เซอร์ที่ไม่รองรับ SW เงียบไปเฉย ๆ
 */
export function PushSwRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
