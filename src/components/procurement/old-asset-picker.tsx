"use client";

import { useEffect, useState } from "react";
import { X, Loader2 } from "lucide-react";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { getEmployeeAssets } from "@/lib/actions/lookups";

export type OldAssetHit = AssetHit;

/**
 * เลือกอุปกรณ์เดิม (กรณีทดแทนของเสีย) — ค้นด้วย Asset ID / SN / ชื่อผู้ใช้ (สแกนบาร์โค้ดได้)
 * ใช้ searchAssetsAny ผ่าน AssetPicker → ค้นทุกเครื่องที่ยังใช้งาน ไม่ต้องพึ่งว่าผู้ขอมี asset ผูกอยู่หรือไม่
 *
 * ถ้ารู้ตัวพนักงานผู้ขอแล้ว (`employeeId`) ให้แสดงเฉพาะอุปกรณ์ที่พนักงานคนนั้นถือครองอยู่ก่อน
 * (ผ่าน getEmployeeAssets — เดิมมีฟังก์ชันนี้แล้วแต่ไม่เคยถูกเรียกใช้จริง) ผู้ใช้ไม่ต้องไล่ค้นอุปกรณ์
 * ทั้งระบบเพื่อหาเครื่องของตัวเอง แต่ยังกดค้นอุปกรณ์อื่นได้เผื่อของเก่าไม่ได้ผูกกับพนักงานนี้ในระบบ
 */
export function OldAssetPicker({
  value, onChange, dispositionLabel, employeeId,
}: {
  value: OldAssetHit | null;
  onChange: (a: OldAssetHit | null) => void;
  dispositionLabel?: string;
  /** พนักงานผู้ขอ (ถ้ารู้แล้ว) — ใช้ดึงอุปกรณ์ที่ถือครองอยู่มาเป็นตัวเลือกหลัก */
  employeeId?: number | null;
}) {
  const [ownAssets, setOwnAssets] = useState<AssetHit[]>([]);
  const [loadingOwn, setLoadingOwn] = useState(false);
  const [searchOther, setSearchOther] = useState(false);

  useEffect(() => {
    setSearchOther(false);
    if (!employeeId) { setOwnAssets([]); return; }
    let active = true;
    setLoadingOwn(true);
    getEmployeeAssets(employeeId).then((rows) => {
      if (!active) return;
      setOwnAssets(rows.map((r) => ({ ...r, needsDisposal: false })));
      setLoadingOwn(false);
    }).catch(() => { if (active) setLoadingOwn(false); });
    return () => { active = false; };
  }, [employeeId]);

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-warm/30 bg-warm/5 px-2.5 py-1.5">
        <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{value.assetId}</span> <span className="text-muted-foreground">{value.label}</span></span>
        {dispositionLabel && <span className="shrink-0 text-2xs text-warm">→ {dispositionLabel}</span>}
        <button type="button" aria-label="เอาของเก่าออก" onClick={() => onChange(null)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }

  // ยังไม่รู้ตัวพนักงาน หรือกดขอค้นอุปกรณ์อื่นแล้ว → ค้นทั้งระบบเหมือนเดิม
  if (!employeeId || searchOther) {
    return (
      <div className="space-y-1.5">
        <AssetPicker
          autoFocus
          placeholder="พิมพ์/สแกนเพื่อค้น: Asset ID, SN, ชื่อผู้ใช้..."
          onPick={onChange}
          renderMeta={(r) => <>{r.category}</>}
        />
        {!!employeeId && ownAssets.length > 0 && (
          <button type="button" onClick={() => setSearchOther(false)} className="text-2xs text-primary hover:underline">
            ← กลับไปเลือกจากอุปกรณ์ของพนักงานคนนี้
          </button>
        )}
      </div>
    );
  }

  if (loadingOwn) {
    return (
      <div className="flex items-center gap-2 px-1 py-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังโหลดอุปกรณ์ของพนักงาน...
      </div>
    );
  }

  if (ownAssets.length === 0) {
    return (
      <div className="space-y-1.5">
        <p className="text-2xs text-muted-foreground">พนักงานคนนี้ไม่มีอุปกรณ์ในระบบที่ถือครองอยู่</p>
        <AssetPicker
          placeholder="พิมพ์/สแกนเพื่อค้น: Asset ID, SN, ชื่อผู้ใช้..."
          onPick={onChange}
          renderMeta={(r) => <>{r.category}</>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
        {ownAssets.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onChange(a)}
            className="flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]"
          >
            <span><span className="font-mono text-xs text-primary">{a.assetId}</span> <span className="text-xs text-muted-foreground">{a.label}</span></span>
            <span className="text-2xs text-muted-foreground">{a.category}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setSearchOther(true)} className="text-2xs text-primary hover:underline">
        ค้นหาอุปกรณ์อื่น →
      </button>
    </div>
  );
}
