"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { revealSoftwareLicenseKey } from "@/lib/actions/software";

/** เดิมโชว์ license key เต็มตรงๆ ในหน้ารายละเอียด ไม่ต้องมีสิทธิ์ secret:reveal เลย —
 * ต่างจาก product key ของ asset ที่ต้องกดเปิดดูทีละครั้งพร้อม audit log เหมือนกัน */
export function RevealLicenseKey({ licenseId }: { licenseId: number }) {
  const [value, setValue] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [pending, start] = useTransition();

  function toggle() {
    if (shown) { setShown(false); return; }
    if (value !== null) { setShown(true); return; }
    start(async () => {
      const res = await revealSoftwareLicenseKey(licenseId);
      if (res.ok) { setValue(res.value ?? "-"); setShown(true); }
      else toast.error(res.error ?? "ไม่สามารถแสดงข้อมูลได้");
    });
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="break-all font-mono text-xs text-foreground">{shown ? (value ?? "-") : "••••••••"}</span>
      <button onClick={toggle} className="text-muted-foreground hover:text-foreground" title={shown ? "ซ่อน" : "แสดง"}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : shown ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {shown && value && (
        <button
          onClick={() => { navigator.clipboard.writeText(value); toast.success("คัดลอกแล้ว"); }}
          className="text-muted-foreground hover:text-foreground" title="คัดลอก"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
