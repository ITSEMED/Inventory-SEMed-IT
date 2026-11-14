"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/actions/client-errors";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import Link from "@/components/ui/link";
import "@/styles/nx-theme.css";
import "@/styles/nx-status.css";

/** Error boundary สำหรับทุกหน้าใน (main) — แทนจอขาว "Application error" · ธีม nx (styles/nx-status.css ใช้ร่วมกับหน้า 404)
 *  วางในกรอบเนื้อหาของ shell (.nxs) จึงไม่ต้องตั้งพื้นเอง · ฟอนต์ Geist มาจาก .app-root */
export default function MainError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    // ไม่มี digest = พังฝั่งเบราว์เซอร์ (มี digest = พังที่ server ซึ่ง onRequestError บันทึกแล้ว) → ส่งเข้า error_logs
    if (!error?.digest) void reportClientError({ message: error?.message ?? String(error), stack: error?.stack ?? null, path: window.location.pathname }).catch(() => {});
  }, [error]);

  return (
    <div className="nasx nxst">
      <div className="nxst-card">
        <span className="nxst-ic crit"><AlertTriangle aria-hidden="true" /></span>
        <h2>เกิดข้อผิดพลาดในการแสดงหน้านี้</h2>
        <p>ระบบเจอปัญหาชั่วคราว ลองใหม่อีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ</p>
        {error?.digest && <span className="nxst-ref">ref: {error.digest}</span>}
        <div className="nxst-act">
          <button type="button" onClick={reset} className="nxst-btn solid"><RotateCcw aria-hidden="true" /> ลองใหม่</button>
          <Link href="/dashboard" className="nxst-btn"><Home aria-hidden="true" /> กลับหน้าหลัก</Link>
        </div>
      </div>
    </div>
  );
}
