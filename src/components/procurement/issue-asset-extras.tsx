"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";
import { OldAssetPicker, type OldAssetHit } from "@/components/procurement/old-asset-picker";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

export type { OldAssetHit };
export type IssuePiece = { label: string; serialNo: string; warrantyAdvice: string };
export type IssueMode = "new" | "broken" | "lost";

export type IssueExtrasValue = {
  vendorName: string;
  warrantyEnd: string;
  pieces: IssuePiece[];
  mode: IssueMode;
  oldAsset: OldAssetHit | null;
};

export const emptyIssueExtras = (mode: IssueMode = "new", warrantyEnd: string = ""): IssueExtrasValue => ({
  vendorName: "",
  warrantyEnd,
  pieces: [{ label: "", serialNo: "", warrantyAdvice: "" }],
  mode,
  oldAsset: null,
});

const MODE_LABEL: Record<IssueMode, string> = {
  new: "เบิกใหม่",
  broken: "ทดแทนของเสีย",
  lost: "ทดแทนของหาย",
};

/**
 * ฟิลด์ร่วมของการเบิก→สร้าง Asset: ร้านค้า + วันหมดประกัน (ระดับใบเบิก),
 * SN + เลขประกันรายชิ้น (ชุด), โหมด 3 ทาง + ค้น/สแกนของเก่า
 * รองรับปืนบาร์โค้ด: ช่อง SN แรก autofocus, Enter → เลื่อนช่องถัดไป/เพิ่มชิ้น
 * เป็น controlled component เดียว (value/onChange) ให้ 2 dialog ใช้ร่วมกัน
 */
export function IssueAssetExtras({
  value, onChange, vendorNames, allowLost = true, employeeId = null, oldAssetError,
}: {
  value: IssueExtrasValue;
  onChange: (v: IssueExtrasValue) => void;
  vendorNames: string[];
  allowLost?: boolean;   // false = ซ่อนตัวเลือก "ทดแทน–ของเก่าหาย" (หน้าจ่ายอุปกรณ์)
  /** ผู้เบิก/ผู้รับของ (ถ้ารู้แล้ว) — ส่งต่อให้ OldAssetPicker เสนออุปกรณ์ที่ถือครองอยู่เป็นตัวเลือกหลัก */
  employeeId?: number | null;
  /** จาก validateIssueForm() ของ issue-stock-form.tsx (คีย์ "oldAsset") — โหมดทดแทนแล้วยังไม่เลือกของเก่า */
  oldAssetError?: string;
}) {
  const modes: IssueMode[] = allowLost ? ["new", "broken", "lost"] : ["new", "broken"];
  const snRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [focusIdx, setFocusIdx] = useState<number | null>(null);

  const set = (patch: Partial<IssueExtrasValue>) => onChange({ ...value, ...patch });
  const setPieces = (pieces: IssuePiece[]) => set({ pieces });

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
    <>
      {/* S/N + เลขประกัน รายชิ้น — แบบ docs/mockups/stock-forms-nx-minimal.html */}
      <div className="nxpw-sh"><h3>S/N และเลขประกัน</h3><span>ยิงบาร์โค้ดที่ช่อง S/N ได้ · Enter = ชิ้นถัดไป</span></div>
      <div className={isSet ? "nxqd-pcs set" : "nxqd-pcs"}>
        {value.pieces.map((p, i) => (
          <div key={i} className="nxqd-pc">
            {isSet && (
              <Input placeholder="ชิ้น เช่น คีย์บอร์ด" aria-label={`ชื่อของชิ้นที่ ${i + 1}`}
                value={p.label} onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
            )}
            <Input
              ref={(el) => { snRefs.current[i] = el; }}
              autoFocus={i === 0}
              placeholder={isSet ? `S/N ชิ้นที่ ${i + 1}` : "S/N (สแกนหรือพิมพ์)"} aria-label={`S/N ชิ้นที่ ${i + 1}`}
              value={p.serialNo}
              onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, serialNo: e.target.value } : x))}
              onKeyDown={(e) => onSnKeyDown(e, i)}
            />
            <Input placeholder="เลขประกัน" aria-label={`เลขประกันชิ้นที่ ${i + 1}`}
              value={p.warrantyAdvice} onChange={(e) => setPieces(value.pieces.map((x, j) => j === i ? { ...x, warrantyAdvice: e.target.value } : x))} />
            <button type="button" className="nxpw-rm" aria-label={`ลบชิ้นที่ ${i + 1}`} disabled={!isSet}
              onClick={() => setPieces(value.pieces.filter((_, j) => j !== i))}><X className="nxpw-ico" aria-hidden /></button>
          </div>
        ))}
        <button type="button" className="nxpw-more" onClick={() => setPieces([...value.pieces, { label: "", serialNo: "", warrantyAdvice: "" }])}>
          <Plus className="nxpw-ico" aria-hidden /> เพิ่มชิ้น (ของที่เป็นชุด เช่น คีย์บอร์ด + เมาส์)
        </button>
      </div>

      {/* ร้านค้า + วันหมดประกัน (ระดับใบเบิก) */}
      <div className="nxpw-g2">
        <Field label="ร้านที่ซื้อ">
          <Combobox value={value.vendorName} onChange={(v) => set({ vendorName: v })} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
        </Field>
        <Field label="วันหมดประกัน">
          <DatePicker value={value.warrantyEnd} onChange={(v) => set({ warrantyEnd: v })} placeholder="วันหมดประกัน" />
        </Field>
      </div>

      <Field label="รูปแบบการเบิก">
        <div className="nxqd-seg" role="group" aria-label="รูปแบบการเบิก">
          {modes.map((m) => (
            <button key={m} type="button" aria-pressed={value.mode === m} onClick={() => set({ mode: m, oldAsset: null })}>{MODE_LABEL[m]}</button>
          ))}
        </div>
      </Field>

      {/* ค้น/สแกนของเก่า (เมื่อทดแทน) */}
      {value.mode !== "new" && (
        <Field label="อุปกรณ์เดิมที่จะปลดระวาง" required error={oldAssetError} id="f-oldAsset"
          hint={`ระบบตั้งเครื่องเดิมเป็น${value.mode === "lost" ? "สูญหาย" : "ชำรุด"}ให้ตอนยืนยัน`}>
          <OldAssetPicker value={value.oldAsset} onChange={(a) => set({ oldAsset: a })}
            dispositionLabel={value.mode === "lost" ? "สูญหาย" : "ชำรุด"} employeeId={employeeId} />
        </Field>
      )}
    </>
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
