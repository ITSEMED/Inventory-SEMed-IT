"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { revealSecret, revealNetworkLogin, revealHikconnectPass } from "@/lib/actions/secrets";

type SecretField = "osProductKey" | "msProductKey" | "anyDeskPass" | "ubuntuPass" | "omId" | "omPass";

export function RevealField({
  assetId,
  field,
  hasValue,
  source = "spec",
}: {
  assetId: number;
  field?: SecretField;
  hasValue: boolean;
  source?: "spec" | "network" | "hikconnect";
}) {
  const [value, setValue] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!hasValue) return <span className="nxai-dim">-</span>;

  function toggle() {
    if (shown) { setShown(false); return; }
    if (value !== null) { setShown(true); return; }
    startTransition(async () => {
      const res = source === "network"
        ? await revealNetworkLogin({ assetId })
        : source === "hikconnect"
        ? await revealHikconnectPass({ assetId })
        : await revealSecret({ assetId, field: field! });
      if (res.ok) { setValue(res.value ?? "-"); setShown(true); }
      else toast.error(res.error ?? "ไม่สามารถแสดงข้อมูลได้");
    });
  }

  // ธีม nx (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้) — ปุ่มเป็นคำ ไม่ใช่ไอคอนอย่างเดียว และสูง 44px
  return (
    <span className="nxai-rv">
      <span className="nxai-mono">{shown ? (value ?? "-") : "••••••••"}</span>
      <span className="nxai-row">
        {shown && value && (
          <button type="button" className="nxai-btn sm" onClick={() => { navigator.clipboard.writeText(value); toast.success("คัดลอกแล้ว"); }}>
            <Copy aria-hidden="true" />คัดลอก
          </button>
        )}
        <button type="button" className="nxai-btn sm" onClick={toggle} disabled={pending} aria-pressed={shown}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {shown ? "ซ่อน" : "แสดง"}
        </button>
      </span>
    </span>
  );
}
