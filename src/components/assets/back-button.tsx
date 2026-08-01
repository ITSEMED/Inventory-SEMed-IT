"use client";

import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { BACK_PILL_CLASS, BackPillInner } from "@/components/ui/back-link";

/** เหมือน BackLink แต่ไม่มี href จริงตายตัว — ย้อนใน history ถ้ามี ไม่งั้นไปที่ fallback */
export function BackButton({ fallback = "/dashboard", label = "กลับ", className }: { fallback?: string; label?: string; className?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        // go back if there is history, otherwise fall back to a sensible page
        if (typeof window !== "undefined" && window.history.length > 1) router.back();
        else router.push(fallback);
      }}
      className={cn(BACK_PILL_CLASS, className)}
    >
      <BackPillInner label={label} />
    </button>
  );
}
