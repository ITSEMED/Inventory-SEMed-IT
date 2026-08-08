"use client";

import { toast } from "sonner";
import { Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";

/**
 * โชว์รหัสติดตาม + ปุ่มคัดลอกลิงก์ให้ผู้ยืม — ลิงก์เปิดได้โดยไม่ต้องล็อกอิน ใช้ทั้งใน /loans และ /loans/[loanNo]
 * เดิมโชว์แค่ปุ่มจางๆ ไม่มีข้อความรหัสให้เห็น (ต้อง hover ถึงจะเห็นใน title) — แยกโชว์ตัวรหัสเป็น chip
 * ให้อ่านได้ตรงๆ แล้วปุ่มคัดลอกใช้สี primary เด่นขึ้นให้เห็นชัดว่ากดได้
 */
export function CopyTrackLinkButton({ token, basePath = "/track-loan" }: {
  token: string;
  /**
   * เส้นทางหน้าติดตามสาธารณะ — ใบยืมใช้ `/track-loan` (ค่าเริ่มต้น) ส่วนคำร้องแจ้งซ่อมใช้ `/track`
   * คนละ token คนละตาราง อย่าสลับกัน
   */
  basePath?: string;
}) {
  return (
    <div className="inline-flex items-center gap-1.5">
      <span className="rounded-lg border border-border bg-foreground/[0.03] px-2 py-1.5 font-mono text-xs tracking-wide text-foreground">
        {formatTrackToken(token)}
      </span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(`${window.location.origin}${basePath}/${token}`);
            toast.success("คัดลอกลิงก์ติดตามแล้ว");
          } catch {
            toast.error("คัดลอกไม่สำเร็จ");
          }
        }}
        className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
        aria-label="คัดลอกลิงก์ติดตาม"
      >
        <Copy className="h-3.5 w-3.5" aria-hidden="true" /> คัดลอกลิงก์
      </button>
    </div>
  );
}
