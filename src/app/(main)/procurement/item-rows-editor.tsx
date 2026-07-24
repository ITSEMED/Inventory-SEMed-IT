"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { StockItemPicker, type PickItem, type PickValue } from "@/components/procurement/stock-item-picker";
import { OldAssetPicker, type OldAssetHit } from "@/components/procurement/old-asset-picker";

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

export function ItemRowsEditor({ value, onChange, stockItems, categories = [], showCategory = false, showOldAsset = true, maxRows = 20 }: {
  value: ProcItemDraft[];
  onChange: (v: ProcItemDraft[]) => void;
  stockItems: PickItem[];
  categories?: Cat[];
  showCategory?: boolean;
  /** แสดงตัวค้นหาอุปกรณ์เดิม (ปิดในหน้า public เพื่อไม่ให้ค้น asset ได้) */
  showOldAsset?: boolean;
  maxRows?: number;
}) {
  const patch = (i: number, p: Partial<ProcItemDraft>) => onChange(value.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i));
  const add = () => onChange([...value, blankItemRow()]);

  return (
    <div className="space-y-3">
      {value.map((row, i) => (
        <div key={row.key} className="space-y-2 rounded-xl border border-border p-2.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label={i === 0 ? "อุปกรณ์ที่ต้องการ" : ""}>
                <StockItemPicker items={stockItems} value={row.pick} onChange={(v) => patch(i, { pick: v })} showOnHand />
              </Field>
            </div>
            <Field label={i === 0 ? "จำนวน" : ""}>
              <Input value={row.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} inputMode="numeric" className="w-20" />
            </Field>
            <Field label={i === 0 ? "ประเภท" : ""}>
              <Select value={row.requestKind} onChange={(e) => patch(i, { requestKind: e.target.value as ProcItemDraft["requestKind"] })} className="w-36">
                <option value="new">เบิกใหม่</option>
                <option value="replace_broken">ทดแทนของเสีย</option>
                <option value="replace_lost">ทดแทนของหาย</option>
              </Select>
            </Field>
            {showCategory && (
              <Field label={i === 0 ? "หมวด" : ""}>
                <Select value={row.categoryId} onChange={(e) => patch(i, { categoryId: e.target.value })} className="w-28">
                  <option value="">— หมวด —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </Field>
            )}
            <Button type="button" variant="ghost" size="icon" aria-label={`ลบรายการที่ ${i + 1}`}
              disabled={value.length === 1} onClick={() => remove(i)}><Trash2 className="h-4 w-4" /></Button>
          </div>

          {showOldAsset && row.requestKind !== "new" && (
            <Field label="อุปกรณ์เดิมที่จะถูกแทน (เว้นว่างได้ — IT เลือกตอนจ่ายได้)">
              <OldAssetPicker value={row.oldAsset} onChange={(v) => patch(i, { oldAsset: v })}
                dispositionLabel={row.requestKind === "replace_lost" ? "สูญหาย" : "ชำรุด"} />
            </Field>
          )}
        </div>
      ))}

      <Button type="button" variant="ghost" onClick={add} disabled={value.length >= maxRows} className="gap-1.5">
        <Plus className="h-4 w-4" /> เพิ่มรายการ{maxRows > 1 ? " (ขอหลายอย่างในใบเดียวได้)" : ""}
      </Button>
    </div>
  );
}
