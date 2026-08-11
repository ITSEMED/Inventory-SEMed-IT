"use client";

import { X } from "lucide-react";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";

export type OldAssetHit = AssetHit;

/**
 * เลือกอุปกรณ์เดิม (กรณีทดแทนของเสีย) — ค้นด้วย Asset ID / SN / ชื่อผู้ใช้ (สแกนบาร์โค้ดได้)
 * ใช้ searchAssetsAny ผ่าน AssetPicker → ค้นทุกเครื่องที่ยังใช้งาน ไม่ต้องพึ่งว่าผู้ขอมี asset ผูกอยู่หรือไม่
 */
export function OldAssetPicker({
  value, onChange, dispositionLabel,
}: {
  value: OldAssetHit | null;
  onChange: (a: OldAssetHit | null) => void;
  dispositionLabel?: string;
}) {
  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5">
        <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{value.assetId}</span> <span className="text-muted-foreground">{value.label}</span></span>
        {dispositionLabel && <span className="shrink-0 text-2xs text-amber-600 dark:text-amber-400">→ {dispositionLabel}</span>}
        <button type="button" aria-label="เอาของเก่าออก" onClick={() => onChange(null)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }

  return (
    <AssetPicker
      autoFocus
      placeholder="พิมพ์/สแกนเพื่อค้น: Asset ID, SN, ชื่อผู้ใช้..."
      onPick={onChange}
      renderMeta={(r) => <>{r.category}</>}
    />
  );
}
