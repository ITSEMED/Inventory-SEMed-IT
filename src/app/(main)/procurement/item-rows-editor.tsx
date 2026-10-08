"use client";

import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StockItemPicker, type PickItem, type PickValue } from "@/components/procurement/stock-item-picker";
import { OldAssetPicker, type OldAssetHit } from "@/components/procurement/old-asset-picker";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

export type ProcItemDraft = {
  key: string;
  pick: PickValue;
  quantity: string;
  requestKind: "new" | "replace_broken" | "replace_lost";
  categoryId: string;
  oldAsset: OldAssetHit | null;
};

let seq = 0;
export const blankItemRow = (): ProcItemDraft => ({
  key: `row-${seq++}`,
  pick: { stockItemId: null, itemDescription: "" },
  quantity: "1",
  requestKind: "new",
  categoryId: "",
  oldAsset: null,
});

type Cat = { id: number; label: string };

export const REQUEST_KINDS: { value: ProcItemDraft["requestKind"]; label: string }[] = [
  { value: "new", label: "เบิกใหม่" },
  { value: "replace_broken", label: "ทดแทนของเสีย" },
  { value: "replace_lost", label: "ทดแทนของหาย" },
];

const PICKER_INPUT = "h-11 w-full rounded-xl border border-input bg-card/60 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15";

/**
 * ช่อง "อุปกรณ์" ของรายการในคำขอ — ของที่เลือกจากคลังแล้วแสดงเป็นป้ายพร้อมยอดคงเหลือ กด ✕ เพื่อกลับไปค้นหาใหม่
 * ยังไม่ได้เลือก (หรือพิมพ์ชื่อเอง) = ช่องค้นหาตัวกลาง StockItemPicker
 */
export function StockPickField({ value, onChange, stockItems, showOnHand = false, disallowOutOfStock = false, label }: {
  value: PickValue;
  onChange: (v: PickValue) => void;
  stockItems: PickItem[];
  showOnHand?: boolean;
  disallowOutOfStock?: boolean;
  /** ชื่อของรายการสำหรับ aria-label ของปุ่มเปลี่ยน เช่น "รายการที่ 2" */
  label: string;
}) {
  const picked = value.stockItemId != null ? stockItems.find((s) => s.id === value.stockItemId) : undefined;
  if (!picked) {
    return <StockItemPicker items={stockItems} value={value} onChange={onChange} showOnHand={showOnHand} disallowOutOfStock={disallowOutOfStock} inputClassName={PICKER_INPUT} />;
  }
  const onHand = picked.onHand ?? 0;
  return (
    <div className="nxqd-pick">
      <b title={picked.name}>{picked.name}</b>
      {showOnHand
        ? <span className={onHand > 0 ? undefined : "out"}>{onHand > 0 ? `ในคลัง ${onHand.toLocaleString()}` : "ของหมด"}</span>
        : <span className={picked.inStock ? undefined : "out"}>{picked.inStock ? "" : "ของหมด"}</span>}
      <button type="button" className="nxpw-rm" aria-label={`เปลี่ยนอุปกรณ์ของ${label}`} onClick={() => onChange({ stockItemId: null, itemDescription: "", custom: false })}>
        <X className="nxpw-ico" aria-hidden />
      </button>
    </div>
  );
}

/**
 * ของที่ขอในคำขอ แบบตาราง แถวละรายการ (หน้าต่างสร้างคำขอของฝั่ง IT) — แบบ docs/mockups/procurement-forms-nx-minimal.html
 * ฟอร์มขอเบิกของพนักงานที่หน้าสาธารณะใช้ app/procurement-request/request-item-rows.tsx คนละไฟล์ (ใช้ ProcItemDraft / blankItemRow ชุดเดียวกัน)
 */
export function ItemRowsEditor({ value, onChange, stockItems, categories = [], showCategory = false, showOldAsset = true, showOnHand = false, disallowOutOfStock = false, maxRows = 20, employeeId = null }: {
  value: ProcItemDraft[];
  onChange: (v: ProcItemDraft[]) => void;
  stockItems: PickItem[];
  categories?: Cat[];
  showCategory?: boolean;
  /** แสดงตัวค้นหาอุปกรณ์เดิม */
  showOldAsset?: boolean;
  /** แสดงยอดคงเหลือจริงในรายการคลัง (เฉพาะฝั่ง IT) */
  showOnHand?: boolean;
  /** ปิดไม่ให้กดเลือกของหมด — ฝั่ง IT ยังเลือกได้ตามเดิมเพื่อสั่งจัดหาล่วงหน้า */
  disallowOutOfStock?: boolean;
  maxRows?: number;
  /** พนักงานผู้ขอ (ถ้ารู้แล้ว) — ส่งต่อให้ OldAssetPicker เสนออุปกรณ์ที่ถือครองอยู่เป็นตัวเลือกหลัก */
  employeeId?: number | null;
}) {
  const patch = (i: number, p: Partial<ProcItemDraft>) => onChange(value.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i));
  const add = () => onChange([...value, blankItemRow()]);

  return (
    <div className={showCategory ? "nxqd-rows" : "nxqd-rows nocat"}>
      <div className="nxqd-rh" aria-hidden="true">
        <span>#</span><span>อุปกรณ์</span><span>จำนวน</span><span>รูปแบบ</span>{showCategory && <span>หมวด</span>}<span />
      </div>
      {value.map((row, i) => (
        <div key={row.key} className="nxqd-row">
          <span className="no">{i + 1}</span>
          <div className="p">
            <StockPickField value={row.pick} stockItems={stockItems} showOnHand={showOnHand} disallowOutOfStock={disallowOutOfStock} label={`รายการที่ ${i + 1}`}
              onChange={(v) => {
                const picked = v.stockItemId != null ? stockItems.find((s) => s.id === v.stockItemId) : null;
                patch(i, { pick: v, categoryId: picked?.categoryId != null ? String(picked.categoryId) : row.categoryId });
              }} />
          </div>
          <div className="q">
            <Input value={row.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} inputMode="numeric" placeholder="จำนวน" aria-label={`จำนวนของรายการที่ ${i + 1}`} />
          </div>
          <div className="k">
            <Select value={row.requestKind} onChange={(e) => patch(i, { requestKind: e.target.value as ProcItemDraft["requestKind"] })} aria-label={`รูปแบบการเบิกของรายการที่ ${i + 1}`}>
              {REQUEST_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </Select>
          </div>
          {showCategory && (
            <div className="c">
              <Select value={row.categoryId} onChange={(e) => patch(i, { categoryId: e.target.value })} aria-label={`หมวดอุปกรณ์ของรายการที่ ${i + 1}`}>
                <option value="">— ไม่ระบุหมวด —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </div>
          )}
          <button type="button" className="nxpw-rm x" aria-label={`ลบรายการที่ ${i + 1}`} disabled={value.length === 1} onClick={() => remove(i)}>
            <X className="nxpw-ico" aria-hidden />
          </button>
          {showOldAsset && row.requestKind !== "new" && (
            <div className="old">
              <small>อุปกรณ์เดิมที่จะถูกแทน (เว้นว่างได้ — เลือกตอนจ่ายได้)</small>
              <OldAssetPicker value={row.oldAsset} onChange={(v) => patch(i, { oldAsset: v })}
                dispositionLabel={row.requestKind === "replace_lost" ? "สูญหาย" : "ชำรุด"} employeeId={employeeId} />
            </div>
          )}
        </div>
      ))}
      {maxRows > 1 && value.length < maxRows && (
        <button type="button" className="nxpw-more" onClick={add}><Plus className="nxpw-ico" aria-hidden /> เพิ่มรายการ</button>
      )}
    </div>
  );
}
