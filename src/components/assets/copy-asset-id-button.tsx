"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";

/** ปุ่มคัดลอกรหัสอุปกรณ์ข้างรหัสในหัวหน้ารายละเอียด (แบบ B: docs/mockups/asset-item-id-label.html) */
export function CopyAssetIdButton({ assetId }: { assetId: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(assetId);
      toast.success(`คัดลอก ${assetId} แล้ว`);
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }
  return (
    <button type="button" className="nxai-copy" onClick={copy} aria-label={`คัดลอกรหัสอุปกรณ์ ${assetId}`}>
      <Copy aria-hidden="true" />
    </button>
  );
}
