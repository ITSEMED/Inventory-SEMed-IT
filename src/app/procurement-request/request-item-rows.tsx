"use client";

import { Select } from "@/components/ui/select";
import { Minus, Plus, X } from "lucide-react";
import { NxStockItemPicker, type PickItem } from "@/components/procurement/stock-item-picker";
import { blankItemRow, type ProcItemDraft } from "@/app/(main)/procurement/item-rows-editor";

const KINDS: { value: ProcItemDraft["requestKind"]; label: string }[] = [
  { value: "new", label: "เบิกใหม่" },
  { value: "replace_broken", label: "ทดแทนของเสีย" },
  { value: "replace_lost", label: "ทดแทนของหาย" },
];

/**
 * รายการที่ขอของฟอร์มเบิกสาธารณะ — ธีม nx · .nxsf-items ใน components/public/nx-public.css
 * วิธีใช้คงเดิมตามที่ผู้ใช้สั่ง (2569-10-07): เลือกของจากรายการทีละอย่าง จะขอเพิ่มก็กด "เพิ่มรายการ" แล้วเลือกซ้ำ
 * ใช้ ProcItemDraft / blankItemRow ชุดเดียวกับ ItemRowsEditor ของฝั่งเจ้าหน้าที่ (ตัวนั้นไม่เปลี่ยน)
 * ฟอร์มสาธารณะ: ไม่มีหมวด ไม่ค้นอุปกรณ์เดิม ไม่บอกยอดคงเหลือ และเลือกของหมดไม่ได้
 */
export function RequestItemRows({ value, onChange, stockItems, maxRows = 10 }: {
  value: ProcItemDraft[];
  onChange: (v: ProcItemDraft[]) => void;
  stockItems: PickItem[];
  maxRows?: number;
}) {
  const patch = (i: number, p: Partial<ProcItemDraft>) => onChange(value.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const qtyOf = (r: ProcItemDraft) => Math.max(1, Math.min(999, Number(r.quantity) || 1));

  return (
    <div className="nxsf-items">
      {value.map((row, i) => {
        const qty = qtyOf(row);
        return (
          <div key={row.key} className="nxsf-item" role="group" aria-label={`รายการที่ ${i + 1}`}>
            <div className="hd">
              <span>รายการที่ {i + 1}</span>
              {value.length > 1 && (
                <button type="button" className="nxsf-x" aria-label={`ลบรายการที่ ${i + 1}`} onClick={() => onChange(value.filter((_, idx) => idx !== i))}>
                  <X aria-hidden="true" />
                </button>
              )}
            </div>
            <NxStockItemPicker items={stockItems} value={row.pick} onChange={(v) => patch(i, { pick: v })} label={`ของที่ต้องการ รายการที่ ${i + 1}`} />
            <div className="ctl">
              <div className="nxsf-f">
                <span className="nxsf-lb" id={`${row.key}-qty`}>จำนวน</span>
                <span className="nxsf-step" role="group" aria-labelledby={`${row.key}-qty`}>
                  <button type="button" disabled={qty <= 1} aria-label="ลดจำนวน" onClick={() => patch(i, { quantity: String(qty - 1) })}><Minus aria-hidden="true" /></button>
                  <output aria-live="polite">{qty}</output>
                  <button type="button" disabled={qty >= 999} aria-label="เพิ่มจำนวน" onClick={() => patch(i, { quantity: String(qty + 1) })}><Plus aria-hidden="true" /></button>
                </span>
              </div>
              <div className="nxsf-f">
                <label className="nxsf-lb" htmlFor={`${row.key}-kind`}>ประเภท</label>
                <Select id={`${row.key}-kind`} className="nxsf-in" value={row.requestKind} onChange={(e) => patch(i, { requestKind: e.target.value as ProcItemDraft["requestKind"] })}>
                  {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </Select>
              </div>
            </div>
          </div>
        );
      })}

      {value.length < maxRows && (
        <button type="button" className="nxsf-more" onClick={() => onChange([...value, blankItemRow()])}>
          <Plus aria-hidden="true" />เพิ่มรายการ
        </button>
      )}
    </div>
  );
}
