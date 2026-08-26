"use client";

import { useState, useTransition } from "react";
import { Check, Link2, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";
import { linkAgentDeviceToAsset, unlinkAgentDeviceFromAsset } from "@/lib/actions/agent-computers";
import type { AssetLinkSuggestion } from "@/lib/agent-computers/asset-link";
import { AssetPicker, type AssetHit } from "@/components/agent-computers/asset-picker";

const CONFIDENCE_LABEL: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "มั่นใจสูง",
  medium: "น่าจะใช่",
  low: "อาจจะใช่",
};
const CONFIDENCE_CLASS: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "border-active/40 bg-active/5",
  medium: "border-primary/30 bg-primary/5",
  low: "border-border bg-muted/30",
};

export function DeviceAssetLink({
  deviceId,
  linkedAsset,
  linkedVia,
  suggestions = [],
}: {
  deviceId: number;
  linkedAsset: { id: number; assetId: string; deviceName: string | null } | null;
  linkedVia: string | null;
  suggestions?: AssetLinkSuggestion[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handlePick(asset: AssetHit) {
    setError(null);
    startTransition(async () => {
      const r = await linkAgentDeviceToAsset(deviceId, asset.id);
      if (!r.ok) setError(r.error ?? "ผูกไม่สำเร็จ");
    });
  }

  function handleUnlink() {
    setError(null);
    startTransition(async () => {
      const r = await unlinkAgentDeviceFromAsset(deviceId);
      if (!r.ok) setError(r.error ?? "ถอนไม่สำเร็จ");
    });
  }

  if (linkedAsset) {
    return (
      <div className="space-y-1.5 text-sm">
        <div className="flex items-center justify-between">
          <a href={`/assets/item/${linkedAsset.assetId}`} className="flex items-center gap-1.5 font-medium text-primary hover:underline">
            <Link2 className="h-3.5 w-3.5" /> {linkedAsset.assetId} {linkedAsset.deviceName ?? ""}
          </a>
          <button
            type="button"
            onClick={handleUnlink}
            disabled={pending}
            className={cn("flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive", pending && "opacity-50")}
          >
            <Unlink className="h-3 w-3" /> ถอนการผูก
          </button>
        </div>
        <p className="text-2xs text-muted-foreground">
          {linkedVia === "auto_serial" ? "จับคู่อัตโนมัติ (serial ตรงกัน)" : "ยืนยันโดยคน"} — ถ้าเครื่องนี้ยังไม่ track RAM ผ่าน BOM ช่อง RAM ในทะเบียนจะอัปเดตอัตโนมัติตามที่ agent ตรวจพบจริงทุกรอบสแกน (ถ้า track ผ่าน BOM แล้วให้แก้ผ่านหน้า BOM แทน)
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">เครื่องที่น่าจะใช่ — กดยืนยันถ้าถูกต้อง</p>
          {suggestions.map((s) => (
            <div key={s.assetId} className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-sm", CONFIDENCE_CLASS[s.confidence])}>
              <div>
                <p className="font-medium">{s.assetCode} <span className="font-normal text-muted-foreground">{s.deviceName ?? ""}</span></p>
                <p className="text-xs text-muted-foreground">{CONFIDENCE_LABEL[s.confidence]} — {s.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => handlePick({ id: s.assetId, assetId: s.assetCode, label: s.deviceName ?? "", serialNo: s.serialNo })}
                disabled={pending}
                className="shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-50"
              >
                ใช่เครื่องนี้
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">{suggestions.length > 0 ? "หรือค้นหาเอง" : "ค้นหา asset เอง"}</p>
        <AssetPicker onPick={handlePick} />
      </div>
      <p className="text-2xs text-muted-foreground">
        <Check className="mr-1 inline h-3 w-3" /> เครื่องนี้ยังไม่ได้ผูกกับ Asset ในทะเบียน
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {pending && <p className="text-xs text-muted-foreground">กำลังผูก...</p>}
    </div>
  );
}
