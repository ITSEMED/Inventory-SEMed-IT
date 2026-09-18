"use client";

// ⚠️ PROTOTYPE — throwaway. ตัวสลับดูตัวอย่างหน้า /budget/reports (wayfinder ticket #42)
// อยู่นอก production build เสมอ (gate ด้วย NODE_ENV) ห้ามปล่อยขึ้น production

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

const VARIANTS = [
  { key: "A", label: "A — ภาพเดียวจบสำหรับผู้บริหาร" },
  { key: "B", label: "B — สมุดรายงานแบบแท็บ" },
  { key: "C", label: "C — แยกโซนตามผู้อ่าน" },
] as const;

export function PrototypeSwitcher() {
  const router = useRouter();
  const params = useSearchParams();
  const current = params.get("variant") ?? "A";
  const idx = Math.max(0, VARIANTS.findIndex((v) => v.key === current));

  function go(next: number) {
    const wrapped = (next + VARIANTS.length) % VARIANTS.length;
    const sp = new URLSearchParams(params.toString());
    sp.set("variant", VARIANTS[wrapped].key);
    router.replace(`?${sp.toString()}`);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
      if (e.key === "ArrowLeft") go(idx - 1);
      if (e.key === "ArrowRight") go(idx + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  if (process.env.NODE_ENV === "production") return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center print:hidden">
      <div className="flex items-center gap-2 rounded-full border border-primary/40 bg-background/95 px-3 py-2 text-xs shadow-[0_8px_30px_-8px_hsl(var(--primary)/0.5)] backdrop-blur">
        <button type="button" onClick={() => go(idx - 1)} aria-label="ตัวอย่างก่อนหน้า" className="rounded-full p-1.5 hover:bg-primary/10"><ChevronLeft className="h-4 w-4" /></button>
        <span className="min-w-[220px] text-center font-medium text-foreground">{VARIANTS[idx]?.label ?? current}</span>
        <button type="button" onClick={() => go(idx + 1)} aria-label="ตัวอย่างถัดไป" className="rounded-full p-1.5 hover:bg-primary/10"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
