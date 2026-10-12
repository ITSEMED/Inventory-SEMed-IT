"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatDate } from "@/lib/utils";

/** yyyy-mm-dd → วันที่ไทย (พ.ศ.) — ใช้ UTC เที่ยงคืนตาม DB @db.Date แล้ว formatDate แปลงเขตเวลาไทยให้ */
export const dateOfKey = (k: string | null): string => (k ? formatDate(new Date(`${k}T00:00:00.000Z`)) : "-");

/** เมนูแบบ <details> ของหน้า nx — ปิดเองเมื่อกดนอกเมนู กด Esc หรือเลือกรายการ */
export function Pop({ summary, summaryClass, label, children }: { summary: ReactNode; summaryClass: string; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function onPointer(e: PointerEvent) { const el = ref.current; if (el?.open && !el.contains(e.target as Node)) el.open = false; }
    function onKey(e: KeyboardEvent) { const el = ref.current; if (e.key === "Escape" && el?.open) { el.open = false; el.querySelector("summary")?.focus(); } }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <details className="nxpc-pop" ref={ref} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <summary className={summaryClass} aria-label={label}>{summary}</summary>
      <div className="nxpc-menu" onClick={(e) => { if ((e.target as HTMLElement).closest("button, a") && ref.current) ref.current.open = false; }}>{children}</div>
    </details>
  );
}
