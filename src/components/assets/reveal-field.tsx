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

  if (!hasValue) return <span className="text-xs text-muted-foreground">-</span>;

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

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono text-xs text-foreground">
        {shown ? (value ?? "-") : "••••••••"}
      </span>
      <button onClick={toggle} className="text-muted-foreground hover:text-foreground" title={shown ? "ซ่อน" : "แสดง"}>
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
      {shown && value && (
        <button
          onClick={() => { navigator.clipboard.writeText(value); toast.success("คัดลอกแล้ว"); }}
          className="text-muted-foreground hover:text-foreground" title="คัดลอก"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  );
}
