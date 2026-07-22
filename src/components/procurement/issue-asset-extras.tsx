"use client";

import { useState, useEffect, useRef } from "react";
import { Loader2, X, ScanLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";
import { searchAssetsAny } from "@/lib/actions/lookups";

export type OldAssetHit = { id: number; assetId: string; label: string; category: string; status: string; user: string | null };
export type IssuePiece = { label: string; serialNo: string; warrantyAdvice: string };
export type IssueMode = "new" | "broken" | "lost";

export type IssueExtrasValue = {
  vendorName: string;
  warrantyEnd: string;
  pieces: IssuePiece[];
  mode: IssueMode;
  oldAsset: OldAssetHit | null;
};

export const emptyIssueExtras = (mode: IssueMode = "new"): IssueExtrasValue => ({
  vendorName: "",
  warrantyEnd: "",
  pieces: [{ label: "", serialNo: "", warrantyAdvice: "" }],
  mode,
  oldAsset: null,
});

const MODES: { key: IssueMode; label: string }[] = [
  { key: "new", label: "เบิกใหม่ (ไม่เคยมี)" },
  { key: "broken", label: "ทดแทน–ของเก่าเสีย" },
  { key: "lost", label: "ทดแทน–ของเก่าหาย" },
];

/**
 * ฟิลด์ร่วมของการเบิก→สร้าง Asset: ร้านค้า + วันหมดประกัน (ระดับใบเบิก),
 * SN + เลขประกันรายชิ้น (ชุด), โหมด 3 ทาง + ค้น/สแกนของเก่า
 * รองรับปืนบาร์โค้ด: ช่อง SN แรก autofocus, Enter → เลื่อนช่องถัดไป/เพิ่มชิ้น
 * เป็น controlled component เดียว (value/onChange) ให้ 2 dialog ใช้ร่วมกัน
 */
export function IssueAssetExtras({
  value, onChange, vendorNames, oldQueryPrefill = "",
}: {
  value: IssueExtrasValue;
  onChange: (v: IssueExtrasValue) => void;
  vendorNames: string[];
  oldQueryPrefill?: string;
}) {
  const [oldQuery, setOldQuery] = useState(oldQueryPrefill);
  const [oldResults, setOldResults] = useState<OldAssetHit[]>([]);
  const [oldLoading, setOldLoading] = useState(false);
  const snRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusIdx, setFocusIdx] = useState<number | null>(null);

  const set = (patch: Partial<IssueExtrasValue>) => onChange({ ...value, ...patch });
  const setPieces = (pieces: IssuePiece[]) => set({ pieces });

  // ค้นของเก่า (debounce) เมื่อโหมดต้องการของเก่าและยังไม่ได้เลือก
  useEffect(() => {
    if (value.mode === "new" || value.oldAsset) return;
    let active = true;
    setOldLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(oldQuery);
      if (active) { setOldResults(r); setOldLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [oldQuery, value.mode, value.oldAsset]);

  // โฟกัสช่อง SN ที่เพิ่งเพิ่ม (สแกนต่อเนื่อง)
  useEffect(() => {
    if (focusIdx == null) return;
    snRefs.current[focusIdx]?.focus();
    setFocusIdx(null);
  }, [focusIdx, value.pieces.length]);

  const isSet = value.pieces.length > 1;

  function onSnKeyDown(e: React.KeyboardEvent<HTMLInputElement>, i: number) {
    if (e.key !== "Enter") return;
    e.preventDefault(); // ปืนบาร์โค้ดส่ง Enter ท้ายสแกน — กันไม่ให้ submit ฟอร์ม
    if (i < value.pieces.length - 1) {
      snRefs.current[i + 1]?.focus();
    } else {
      setPieces([...value.pieces, { label: "", serialNo: "", warrantyAdvice: "" }]);
      setFocusIdx(i + 1);
    }
  }

  return (
    <div className="space-y-3">
      {/* ร้านค้า + วันหมดประกัน (ระดับใบเบิก) */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="ร้านที่ซื้อ">
          <Combobox value={value.vendorName} onChange={(v) => set({ vendorName: v })} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
        </Field>
        <Field label="วันหมดประกัน">
          <DatePicker value={value.warrantyEnd} onChange={(v) => set({ warrantyEnd: v })} placeholder="วันหมดประกัน" />
        </Field>
      </div>

      {/* SN + เลขประกัน รายชิ้น */}
      <Field label="SN / เลขประกัน (ยิงบาร์โค้ดที่ช่อง SN ได้)">
        <div className="space-y-2">
          {value.pieces.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              {isSet && (
                <Input className="w-24 shrink-0" placeholder="ชิ้น เช่น คีย์บอร์ด"
                  value={p.label} onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
              )}
              <div className="relative flex-1">
                <ScanLine className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={(el) => { snRefs.current[i] = el; }}
                  className="pl-8"
                  autoFocus={i === 0}
                  placeholder={isSet ? `SN ชิ้นที่ ${i + 1}` : "SN (สแกน/พิมพ์)"}
                  value={p.serialNo}
                  onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, serialNo: e.target.value } : x))}
                  onKeyDown={(e) => onSnKeyDown(e, i)}
                />
              </div>
              <Input className="w-32 shrink-0" placeholder="เลขประกัน"
                value={p.warrantyAdvice} onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, warrantyAdvice: e.target.value } : x))} />
              {isSet && (
                <button type="button" aria-label="ลบชิ้น" className="shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setPieces(value.pieces.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setPieces([...value.pieces, { label: "", serialNo: "", warrantyAdvice: "" }])}
            className="text-xs text-primary hover:underline">+ เพิ่มชิ้น (ชุด เช่น คีย์บอร์ด+เมาส์ → SN แยกชิ้น)</button>
        </div>
      </Field>

      {/* โหมด 3 ทาง */}
      <Field label="รูปแบบการเบิก">
        <div className="flex gap-1.5 rounded-lg border border-border bg-muted/20 p-1">
          {MODES.map((m) => (
            <button key={m.key} type="button"
              onClick={() => { set({ mode: m.key, oldAsset: null }); setOldResults([]); }}
              className={cn("flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                value.mode === m.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40")}>
              {m.label}
            </button>
          ))}
        </div>
      </Field>

      {/* ค้น/สแกนของเก่า (เมื่อทดแทน) */}
      {value.mode !== "new" && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3">
          {value.oldAsset ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{value.oldAsset.assetId}</span> <span className="text-muted-foreground">{value.oldAsset.label}</span></span>
              <span className="shrink-0 text-2xs text-amber-600 dark:text-amber-400">→ {value.mode === "lost" ? "สูญหาย" : "ชำรุด"}</span>
              <button type="button" aria-label="เอาของเก่าออก" onClick={() => set({ oldAsset: null })} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
            </div>
          ) : (
            <>
              <Input value={oldQuery} onChange={(e) => setOldQuery(e.target.value)} placeholder="ค้น/สแกนของเก่า: Asset ID, SN, ชื่อผู้ใช้..." />
              <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-border bg-card">
                {oldLoading && <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> ค้นหา...</div>}
                {!oldLoading && oldResults.length === 0 && <div className="px-2.5 py-1.5 text-xs text-muted-foreground">ไม่พบ</div>}
                {oldResults.map((r) => (
                  <button type="button" key={r.id} onClick={() => set({ oldAsset: r })} className="flex w-full items-center gap-2 border-b border-border px-2.5 py-1.5 text-left last:border-0 hover:bg-foreground/[0.04]">
                    <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{r.assetId}</span> <span className="text-muted-foreground">{r.label}</span></span>
                    <span className="shrink-0 text-2xs text-muted-foreground/70">{r.category}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** แปลง value → args ของ issueStockToInternal / issueFromRequest */
export function buildIssuePayload(v: IssueExtrasValue) {
  // ส่ง pieces เสมอ (แม้ 1 ชิ้น) เพื่อไม่ให้ warrantyAdvice ของชิ้นเดียวหาย
  const cleanPieces = v.pieces.map((p) => ({
    label: p.label.trim() || null,
    serialNo: p.serialNo.trim() || null,
    warrantyAdvice: p.warrantyAdvice.trim() || null,
  }));
  const useOld = v.mode !== "new" && v.oldAsset;
  return {
    vendorName: v.vendorName.trim() || null,
    warrantyEnd: v.warrantyEnd || null,
    pieces: cleanPieces,
    oldAssetId: useOld ? v.oldAsset!.id : null,
    oldDisposition: (v.mode === "lost" ? "lost" : v.mode === "broken" ? "retired" : "none") as "retired" | "lost" | "none",
    returnedOldAssetId: useOld ? v.oldAsset!.id : null,
    returnedOldDisposition: (v.mode === "lost" ? "lost" : "retired") as "retired" | "lost",
  };
}
