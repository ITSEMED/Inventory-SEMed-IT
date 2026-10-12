"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { savePriceComparisonItems } from "@/lib/actions/price-compare";
import { MAX_ITEMS, formatMoney2, validateItemsDraft } from "@/lib/price-compare/price-compare.pure";
import { numberToInput, parseDecimalInput } from "@/lib/price-compare/parse-input";
import type { PcItem } from "@/lib/price-compare-query";
import { ReferencePricePicker } from "./reference-price-picker";

type Row = { key: number; id: number | null; description: string; quantity: string; unit: string; ref: string; refNote: string };

const blankRow = (key: number): Row => ({ key, id: null, description: "", quantity: "1", unit: "", ref: "", refNote: "" });

/**
 * แก้รายการที่จะซื้อทั้งชุด — บันทึกครั้งเดียว (upsert ตาม id ที่ server: ราคาที่ร้านเสนอไว้ของรายการเดิมไม่หาย)
 * ลบแถวรายการเดิม = ลบราคาที่ทุกร้านเสนอไว้ของรายการนั้นด้วย (บอกในคำอธิบายแล้ว) · ผู้เรียก mount เฉพาะตอนเปิด
 */
export function ItemsDialog({ comparisonId, items, onClose }: { comparisonId: number; items: PcItem[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // key ของแถวต้องไม่ซ้ำ: แถวเปล่าตั้งต้นใช้ key 1 เสมอ ตัวนับจึงเริ่มที่ max(จำนวนรายการ, 1) + 1
  // ⚠️ ห้ามเพิ่มค่า nextKey ข้างใน updater ของ setRows — dev (StrictMode) รัน updater สองรอบจึงบังเอิญไม่ซ้ำ
  //    แต่ production รันรอบเดียว แถวที่เพิ่มใหม่ได้ key 1 ซ้ำกับแถวแรก (เจอจริงตอนทดสอบบน production)
  const nextKey = useRef(Math.max(items.length, 1) + 1);
  const newRow = () => blankRow(nextKey.current++);
  const initialRows = (): Row[] =>
    items.length > 0
      ? items.map((it, i) => ({ key: i + 1, id: it.id, description: it.description, quantity: numberToInput(it.quantity), unit: it.unit ?? "", ref: numberToInput(it.refUnitPrice), refNote: it.refNote ?? "" }))
      : [blankRow(1)];
  const [baseline] = useState(() => JSON.stringify(initialRows()));
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = JSON.stringify(rows) !== baseline;
  const guardClose = useUnsavedChangesGuard(dirty, confirm);

  const patch = (i: number, p: Partial<Row>, clear?: string) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
    if (clear) setErrors((e) => ({ ...e, [clear]: "" }));
  };

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = rows.map((r) => ({ qty: parseDecimalInput(r.quantity), ref: parseDecimalInput(r.ref) }));
    const errs = validateItemsDraft(rows.map((r, i) => ({ description: r.description, quantity: parsed[i].qty.value, refUnitPrice: parsed[i].ref.value })));
    rows.forEach((_, i) => {
      if (parsed[i].qty.invalid) errs[`qty-${i}`] = "จำนวนต้องเป็นตัวเลข";
      if (parsed[i].ref.invalid) errs[`ref-${i}`] = "ราคาที่เคยซื้อต้องเป็นตัวเลข";
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await savePriceComparisonItems(comparisonId, rows.map((row, i) => ({
        id: row.id, description: row.description, quantity: parsed[i].qty.value as number, unit: row.unit || null,
        refUnitPrice: parsed[i].ref.value, refNote: parsed[i].ref.value != null ? row.refNote || null : null,
      })));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("บันทึกรายการแล้ว");
      onClose();
      router.refresh();
    });
  }

  async function removeRow(i: number) {
    const row = rows[i];
    if (row.id != null) {
      const ok = await confirm({
        title: "ลบรายการนี้?",
        description: `"${row.description.trim() || `รายการที่ ${i + 1}`}" และราคาที่ทุกร้านเสนอไว้ของรายการนี้จะถูกลบเมื่อกดบันทึก`,
        confirmLabel: "ลบรายการ", tone: "destructive",
      });
      if (!ok) return;
    }
    const fresh = newRow();
    setRows((rs) => (rs.length === 1 ? [fresh] : rs.filter((_, j) => j !== i)));
    setErrors({});
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DIALOG} sm:max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>รายการที่จะซื้อ</DialogTitle>
            <DialogDescription>พิมพ์ชื่อรายการตามที่ขอใบเสนอราคา ลบรายการเดิม = ลบราคาที่ร้านเสนอไว้ของรายการนั้นด้วย</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.items && <p role="alert" className="text-xs text-destructive">{errors.items}</p>}
            <div className="space-y-3">
              {rows.map((r, i) => (
                <div key={r.key} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">รายการที่ {i + 1}</span>
                    <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-destructive" aria-label={`ลบรายการที่ ${i + 1} ${r.description.trim()}`.trim()} onClick={() => removeRow(i)}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                  <Field id={`f-desc-${i}`} label="ชื่อรายการ" required error={errors[`desc-${i}`]}>
                    <Input value={r.description} maxLength={300} placeholder="เช่น Desktop PC i5 / 16GB / 512GB SSD…" onChange={(e) => patch(i, { description: e.target.value }, `desc-${i}`)} />
                  </Field>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
                    <Field id={`f-qty-${i}`} label="จำนวน" required error={errors[`qty-${i}`]}>
                      <Input value={r.quantity} inputMode="decimal" className="text-right tabular-nums" onChange={(e) => patch(i, { quantity: e.target.value }, `qty-${i}`)} />
                    </Field>
                    <Field id={`f-unit-${i}`} label="หน่วย" hint="ไม่บังคับ">
                      <Input value={r.unit} maxLength={30} placeholder="เครื่อง / ชุด / เมตร…" onChange={(e) => patch(i, { unit: e.target.value })} />
                    </Field>
                    <Field id={`f-ref-${i}`} label="ราคาที่เคยซื้อ / หน่วย" hint="ไม่บังคับ" error={errors[`ref-${i}`]}>
                      <Input value={r.ref} inputMode="decimal" className="text-right tabular-nums" placeholder="0.00" onChange={(e) => patch(i, { ref: e.target.value, refNote: e.target.value === r.ref ? r.refNote : "" }, `ref-${i}`)} />
                    </Field>
                  </div>
                  {r.refNote && (
                    <p className="text-2xs text-muted-foreground">
                      อ้างอิง: {r.refNote}
                    </p>
                  )}
                  <ReferencePricePicker
                    idPrefix={`item-${r.key}`}
                    initialQuery={r.description.trim().slice(0, 40)}
                    onPick={(h) => patch(i, {
                      ref: numberToInput(h.unitPrice), refNote: h.refNote,
                      unit: r.unit || h.unit || "",
                      description: r.description || h.label,
                    }, `ref-${i}`)}
                  />
                  {r.ref && !errors[`ref-${i}`] && parseDecimalInput(r.ref).value != null && (
                    <p className="text-2xs text-muted-foreground">ราคาที่เคยซื้อที่บันทึก: {formatMoney2(parseDecimalInput(r.ref).value)} / หน่วย</p>
                  )}
                </div>
              ))}
            </div>
            <Button
              type="button" variant="outline" size="sm" className="w-fit gap-1.5"
              disabled={rows.length >= MAX_ITEMS}
              onClick={() => { const fresh = newRow(); setRows((rs) => [...rs, fresh]); }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มรายการ {rows.length >= MAX_ITEMS ? `(ครบ ${MAX_ITEMS} รายการแล้ว)` : ""}
            </Button>
            <DialogFooter className="mt-1">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึกรายการ</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
