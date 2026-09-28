"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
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

const PICKER_INPUT = "h-10 w-full rounded-lg border border-border bg-card/60 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15";

export function ItemRowsEditor({ value, onChange, stockItems, categories = [], showCategory = false, showOldAsset = true, showOnHand = false, disallowOutOfStock = false, maxRows = 20, employeeId = null }: {
  value: ProcItemDraft[];
  onChange: (v: ProcItemDraft[]) => void;
  stockItems: PickItem[];
  categories?: Cat[];
  showCategory?: boolean;
  /** แสดงตัวค้นหาอุปกรณ์เดิม (ปิดในหน้า public เพื่อไม่ให้ค้น asset ได้) */
  showOldAsset?: boolean;
  /** แสดงยอดคงเหลือจริงในรายการคลัง (เฉพาะฝั่ง IT — public โชว์แค่ "หมด") */
  showOnHand?: boolean;
  /** ปิดไม่ให้กดเลือกของหมด (public form) — ฝั่ง IT ยังเลือกได้ตามเดิมเพื่อสั่งจัดหาล่วงหน้า */
  disallowOutOfStock?: boolean;
  maxRows?: number;
  /** พนักงานผู้ขอ (ถ้ารู้แล้ว) — ส่งต่อให้ OldAssetPicker เสนออุปกรณ์ที่ถือครองอยู่เป็นตัวเลือกหลัก */
  employeeId?: number | null;
}) {
  const patch = (i: number, p: Partial<ProcItemDraft>) => onChange(value.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const remove = (i: number) => onChange(value.filter((_, idx) => idx !== i));
  const add = () => onChange([...value, blankItemRow()]);

  return (
    <div className="space-y-2.5">
      {value.map((row, i) => (
        <div key={row.key} className="space-y-2 rounded-xl border border-border bg-muted/10 p-3">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-medium text-muted-foreground">รายการที่ {i + 1}</span>
            <Button type="button" variant="ghost" size="icon" aria-label={`ลบรายการที่ ${i + 1}`} className="h-11 w-11 sm:h-7 sm:w-7"
              disabled={value.length === 1} onClick={() => remove(i)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>

          {/* อุปกรณ์ — เต็มความกว้าง */}
          <StockItemPicker items={stockItems} value={row.pick}
            onChange={(v) => {
              const picked = v.stockItemId != null ? stockItems.find((s) => s.id === v.stockItemId) : null;
              patch(i, { pick: v, categoryId: picked?.categoryId != null ? String(picked.categoryId) : row.categoryId });
            }}
            showOnHand={showOnHand} disallowOutOfStock={disallowOutOfStock} inputClassName={PICKER_INPUT} />

          {/* จำนวน / ประเภท / หมวด */}
          <div className={cn("grid gap-2", showCategory ? "grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)]" : "grid-cols-[5rem_minmax(0,1fr)]")}>
            <label className="space-y-0.5">
              <span className="block text-2xs text-muted-foreground">จำนวน</span>
              <Input value={row.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} inputMode="numeric" className="h-9" />
            </label>
            <label className="space-y-0.5">
              <span className="block text-2xs text-muted-foreground">ประเภท</span>
              <Select value={row.requestKind} onChange={(e) => patch(i, { requestKind: e.target.value as ProcItemDraft["requestKind"] })} className="h-9">
                <option value="new">เบิกใหม่</option>
                <option value="replace_broken">ทดแทนของเสีย</option>
                <option value="replace_lost">ทดแทนของหาย</option>
              </Select>
            </label>
            {showCategory && (
              <label className="space-y-0.5">
                <span className="block text-2xs text-muted-foreground">หมวดอุปกรณ์</span>
                <Select value={row.categoryId} onChange={(e) => patch(i, { categoryId: e.target.value })} className="h-9">
                  <option value="">— ไม่ระบุ —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
              </label>
            )}
          </div>

          {showOldAsset && row.requestKind !== "new" && (
            <label className="space-y-0.5">
              <span className="block text-2xs text-muted-foreground">อุปกรณ์เดิมที่จะถูกแทน (เว้นว่างได้ — IT เลือกตอนจ่ายได้)</span>
              <OldAssetPicker value={row.oldAsset} onChange={(v) => patch(i, { oldAsset: v })}
                dispositionLabel={row.requestKind === "replace_lost" ? "สูญหาย" : "ชำรุด"} employeeId={employeeId} />
            </label>
          )}
        </div>
      ))}

      {/* ปุ่มนี้ whitespace-normal: ข้อความยาวกว่ากล่องในหน้าต่างบนจอ 360px (ปุ่มดีฟอลต์ nowrap) ทำหน้าต่างเลื่อนซ้ายขวาได้ */}
      {/* ฟอร์มแก้ไขรายการเดียว (maxRows=1) ไม่ต้องมีปุ่มนี้ — ไม่มีทางกดได้อยู่แล้วและทำให้ดูรกเปล่าๆ */}
      {maxRows > 1 && (
        <Button type="button" variant="ghost" onClick={add} disabled={value.length >= maxRows} className="h-auto min-h-11 gap-1.5 whitespace-normal text-left sm:min-h-0">
          <Plus className="h-4 w-4 shrink-0" /> เพิ่มรายการ (ขอหลายอย่างในใบเดียวได้)
        </Button>
      )}
    </div>
  );
}
