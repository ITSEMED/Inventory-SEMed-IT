"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** เหมือน BackLink แต่ไม่มี href จริงตายตัว — ย้อนใน history ถ้ามี ไม่งั้นไปที่ fallback */
export function BackButton({ fallback = "/dashboard", label = "กลับ" }: { fallback?: string; label?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        // go back if there is history, otherwise fall back to a sensible page
        if (typeof window !== "undefined" && window.history.length > 1) router.back();
        else router.push(fallback);
      }}
      className="group inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card/60 px-3.5 text-sm font-semibold text-foreground backdrop-blur-sm transition-all hover:border-primary/45 hover:bg-primary/[0.08] hover:shadow-[0_0_18px_-8px_hsl(var(--primary)/0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <ArrowLeft className="h-3.5 w-3.5 text-primary transition-transform group-hover:-translate-x-0.5" aria-hidden="true" /> {label}
    </button>
  );
}
