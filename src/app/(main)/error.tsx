"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/actions/client-errors";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import Link from "next/link";

/** Error boundary สำหรับทุกหน้าใน (main) — แทนจอขาว "Application error" */
export default function MainError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    // ไม่มี digest = พังฝั่งเบราว์เซอร์ (มี digest = พังที่ server ซึ่ง onRequestError บันทึกแล้ว) → ส่งเข้า error_logs
    if (!error?.digest) void reportClientError({ message: error?.message ?? String(error), stack: error?.stack ?? null, path: window.location.pathname }).catch(() => {});
  }, [error]);

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10">
        <AlertTriangle className="h-7 w-7 text-destructive" />
      </div>
      <div>
        <h2 className="font-manrope text-lg font-bold text-foreground">เกิดข้อผิดพลาดในการแสดงหน้านี้</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          ระบบเจอปัญหาชั่วคราว ลองใหม่อีกครั้ง หากยังพบปัญหาให้แจ้งผู้ดูแลระบบ
        </p>
        {error?.digest && <p className="mt-2 font-mono text-2xs text-muted-foreground">ref: {error.digest}</p>}
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110"
        >
          <RotateCcw className="h-4 w-4" /> ลองใหม่
        </button>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <Home className="h-4 w-4" /> กลับหน้าหลัก
        </Link>
      </div>
    </div>
  );
}
