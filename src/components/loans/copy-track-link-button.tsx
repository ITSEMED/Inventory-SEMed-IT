"use client";

import { toast } from "sonner";
import { Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";

/** คัดลอกลิงก์ติดตามให้ผู้ยืม — ลิงก์เปิดได้โดยไม่ต้องล็อกอิน ใช้ทั้งใน /loans และ /loans/[loanNo] */
export function CopyTrackLinkButton({ token }: { token: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/track-loan/${token}`);
          toast.success("คัดลอกลิงก์ติดตามแล้ว");
        } catch {
          toast.error("คัดลอกไม่สำเร็จ");
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      title={`รหัสติดตาม ${formatTrackToken(token)}`}
    >
      <Copy className="h-3.5 w-3.5" aria-hidden="true" /> ลิงก์ติดตาม
    </button>
  );
}
