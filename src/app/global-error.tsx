"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/actions/client-errors";

/**
 * ตัวจับ error ระดับบนสุด — ใช้เฉพาะตอน RootLayout เอง (src/app/layout.tsx) ล่ม ซึ่ง error.tsx
 * ปกติของ (main) จับไม่ได้ (มันอยู่ *ใต้* RootLayout) เดิมไม่มีไฟล์นี้เลย ถ้า layout หลักพัง
 * ผู้ใช้จะเห็นจอขาว "Application error: a client-side exception has occurred" ภาษาอังกฤษล้วน
 * ไม่มีทางกลับหน้าไหนเลย — ไฟล์นี้ต้องประกาศ <html>/<body> เอง (แทนที่ RootLayout ทั้งหมด)
 * จึงจงใจไม่พึ่ง Tailwind/ThemeProvider ใด ๆ (สิ่งที่ทำให้ RootLayout พังอาจพังจุดเดียวกันซ้ำ) ใช้
 * inline style ล้วนให้ชัวร์ว่าอย่างน้อยหน้านี้ขึ้นได้เสมอ
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    // ไม่มี digest = พังฝั่งเบราว์เซอร์ (มี digest = พังที่ server ซึ่ง onRequestError บันทึกแล้ว) → ส่งเข้า error_logs
    if (!error?.digest) void reportClientError({ message: error?.message ?? String(error), stack: error?.stack ?? null, path: window.location.pathname }).catch(() => {});
  }, [error]);

  return (
    <html lang="th">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#0b0d14", color: "#e6e8ef" }}>
        <div style={{ display: "flex", minHeight: "100vh", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: 40 }}>⚠️</div>
          <div>
            <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>ระบบขัดข้อง</h1>
            <p style={{ marginTop: 8, maxWidth: 420, fontSize: 14, color: "#9aa0b4" }}>
              เกิดข้อผิดพลาดร้ายแรงที่ทำให้แสดงหน้าเว็บไม่ได้ ลองรีเฟรชอีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ
            </p>
            {error?.digest && <p style={{ marginTop: 8, fontSize: 11, color: "#5c6178" }}>ref: {error.digest}</p>}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={reset}
              style={{ cursor: "pointer", borderRadius: 12, border: "none", background: "#4f7cff", padding: "8px 16px", fontSize: 14, fontWeight: 600, color: "#fff" }}
            >
              ลองใหม่
            </button>
            <a
              href="/dashboard"
              style={{ borderRadius: 12, border: "1px solid #2a2e3d", padding: "8px 16px", fontSize: 14, fontWeight: 500, color: "#9aa0b4", textDecoration: "none" }}
            >
              กลับหน้าหลัก
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
