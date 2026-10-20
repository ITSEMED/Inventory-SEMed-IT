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

  // สีชุดเดียวกับธีม nx โหมดมืด (--nx-bg/--nx-surface/--nx-text/--nx-soft/--nx-crit) — เขียนค่าตรงเพราะไฟล์นี้
  // ต้องไม่พึ่ง CSS ภายนอก (ดูคอมเมนต์ด้านบน) · หน้าตาเดียวกับ (main)/error.tsx และหน้า 404 (styles/nx-status.css)
  const pill = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 20px", borderRadius: 999, fontSize: 14, fontWeight: 500, textDecoration: "none", cursor: "pointer", fontFamily: "inherit" } as const;
  return (
    <html lang="th">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, 'Noto Sans Thai', sans-serif", background: "#060709", color: "#f4f5f7" }}>
        <div style={{ display: "grid", minHeight: "100vh", placeItems: "center", padding: "24px 16px", textAlign: "center" }}>
          <div style={{ display: "grid", justifyItems: "center", gap: 12, width: "min(28rem, 100%)" }}>
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <rect x="0.5" y="0.5" width="63" height="63" rx="20" fill="rgba(255,93,85,.1)" stroke="rgba(255,93,85,.35)" />
              <path d="M32 22v12M32 40h.01M29.4 15.8 15.3 40a3 3 0 0 0 2.6 4.5h28.2a3 3 0 0 0 2.6-4.5L34.6 15.8a3 3 0 0 0-5.2 0Z" fill="none" stroke="#ff5d55" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h1 style={{ fontSize: 22, fontWeight: 500, margin: 0 }}>ระบบขัดข้อง</h1>
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: "#b9bec8" }}>
              เกิดข้อผิดพลาดร้ายแรงที่ทำให้แสดงหน้าเว็บไม่ได้ ลองรีเฟรชอีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ
            </p>
            {error?.digest && <p style={{ margin: 0, fontSize: 13, color: "#8a8f99", fontFamily: "ui-monospace, Consolas, monospace" }}>ref: {error.digest}</p>}
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 8 }}>
              <button type="button" onClick={reset} style={{ ...pill, border: 0, background: "#f4f5f7", color: "#0a0a0a" }}>
                ลองใหม่
              </button>
              <a href="/dashboard" style={{ ...pill, border: "1px solid rgba(255,255,255,.24)", color: "#f4f5f7", background: "rgba(255,255,255,.04)" }}>
                กลับหน้าหลัก
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
