"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { updateStockItem } from "@/lib/actions/stock";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";

// html5-qrcode (~250KB) อยู่หลัง BarcodeCaptureField — ตารางคลังทั้งหน้า /stock render EditStockItem
// ต่อแถว ทำให้ static import เดิมดึงไลบรารีนี้เข้า initial JS ของหน้าเสมอ ทั้งที่ไดอะล็อกกล้องเปิด
// จริงน้อยมาก — dynamic import ให้โหลดเฉพาะตอนเปิดฟอร์มแก้ไขจริง (เดียวกับ new-stock-item.tsx)
const BarcodeCaptureField = dynamic(() => import("./barcode-capture-field").then((m) => m.BarcodeCaptureField), { ssr: false });

export type EditableStock = {
  id: number; name: string; brand: string | null; model: string | null; variantLabel: string | null;
  sku: string | null; barcode: string | null; categoryId: number | null;
  unit: string; reorderLevel: number; location: string | null; unitPrice: number | null; canConvertToAsset: boolean;
};

type Category = { id: number; code: string; nameTh: string };

const NUMERIC_ONLY = /^\d+$/;

/**
 * ปุ่มแก้ไขรายการสต๊อก — ใช้ทั้งในตาราง (ไอคอนล้วน) และหน้ารายละเอียด (มีข้อความ)
 * ส่ง `label` มาเมื่ออยู่ในที่ที่มีเนื้อที่พอ ไม่งั้นผู้ใช้ต้องเดาว่าไอคอนดินสอคืออะไร
 */
export type EditStockItemData = {
  item: EditableStock;
  categories?: Category[]; brands?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[];
};

export function EditStockItem({ item, label, asMenuItem, open: openProp, onOpenChange, categories = [], brands = [], units = [], locations = [], variantLabels = [] }: {
  item: EditableStock; label?: string;
  /** ส่งคู่กับ onOpenChange = ควบคุมจากข้างนอกและไม่วาดปุ่มเปิดเอง — ใช้เมื่อปุ่มเปิดอยู่ในเมนูของ <StockRowActions variant="nx">
   *  (หน้าต่างต้องอยู่นอกเมนู: ถ้าวางไว้ใต้ DropdownMenuContent มันจะถูกถอดออกพร้อมเมนูตอนเมนูปิด เปิดไม่ขึ้นหรือขึ้นแล้วหาย — เจอบน production 2569-10-08) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** true = render trigger เป็น <DropdownMenuItem> แทนปุ่มในตัว — ใช้รวม "แก้ไข" เข้าเมนู "⋮ เพิ่มเติม"
   *  ของ <StockRowActions> แทนที่จะเป็นไอคอนดินสอแยกท้ายแถว (เดิมเป็นไอคอนที่ 6 ต่อจากปุ่มจัดการอื่นๆ
   *  ในตาราง /stock ทำให้แถวปุ่มยาวและแยกไอคอนยากขึ้นไปอีก) ไดอะล็อกแก้ไขยังเปิด/ปิดด้วย state ภายใน
   *  คอมโพเนนต์นี้เหมือนเดิม แค่เปลี่ยนหน้าตา trigger */
  asMenuItem?: boolean;
  categories?: Category[]; brands?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[];
}) {
  const router = useRouter();
  const [innerOpen, setInnerOpen] = useState(false);
  const controlled = onOpenChange !== undefined;
  const open = controlled ? !!openProp : innerOpen;
  const setOpen = (v: boolean) => { if (controlled) onOpenChange(v); else setInnerOpen(v); };
  const [pending, start] = useTransition();
  const initialF = {
    name: item.name, brand: item.brand ?? "", model: item.model ?? "", variantLabel: item.variantLabel ?? "",
    sku: item.sku ?? "", barcode: item.barcode ?? "", categoryId: item.categoryId != null ? String(item.categoryId) : "",
    unit: item.unit, reorderLevel: String(item.reorderLevel), location: item.location ?? "",
    unitPrice: item.unitPrice != null ? String(item.unitPrice) : "", canConvertToAsset: item.canConvertToAsset,
  };
  const [f, setF] = useState(initialF);
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const unitIsNumeric = NUMERIC_ONLY.test(f.unit.trim());
  const missingCategoryForAsset = f.canConvertToAsset && !f.categoryId;
  const isDirty = open && JSON.stringify(f) !== JSON.stringify(initialF);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.name.trim()) errs.name = "กรุณาระบุชื่อรายการ";
    if (unitIsNumeric) errs.unit = "หน่วยนับต้องไม่ใช่ตัวเลขล้วน";
    if (missingCategoryForAsset) errs.categoryId = 'จำเป็นต้องระบุ เพราะเปิด "แปลงเป็น Asset" ไว้';
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await updateStockItem({
        id: item.id,
        data: {
          name: f.name.trim(), brand: f.brand || null, model: f.model || null, variantLabel: f.variantLabel || null,
          sku: f.sku || null, barcode: f.barcode || null, categoryId: f.categoryId ? Number(f.categoryId) : null,
          unit: f.unit || "ชิ้น", reorderLevel: f.reorderLevel ? Number(f.reorderLevel) : 0,
          location: f.location || null, unitPrice: f.unitPrice ? Number(f.unitPrice) : null,
          canConvertToAsset: f.canConvertToAsset,
        },
      });
      if (res.ok) { toast.success("บันทึกแล้ว"); setOpen(false); router.refresh(); }
      else toast.error(res.error ?? "ผิดพลาด");
    });
  }

  const field = (label: string, k: keyof typeof f, type = "text") => (
    <Field label={label}>
      <Input type={type} value={f[k] as string} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );
  const nameField = () => (
    <Field label="ชื่อรายการ" required error={errors.name} id="f-name">
      <Input value={f.name} onChange={(e) => { set("name", e.target.value); if (errors.name) setErrors((p) => ({ ...p, name: "" })); }} />
    </Field>
  );

  return (
    <>
      {controlled ? null : asMenuItem ? (
        <DropdownMenuItem onSelect={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> แก้ไข
        </DropdownMenuItem>
      ) : label ? (
        <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> {label}
        </Button>
      ) : (
        <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" title="แก้ไข" aria-label={`แก้ไข ${item.name}`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent onClick={(e) => e.stopPropagation()}>
          <DialogHeader><DialogTitle>แก้ไขรายการสต๊อก</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {nameField()}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="ยี่ห้อ">
                <Combobox value={f.brand} onChange={(v) => set("brand", v)} options={brands} placeholder="เลือก/พิมพ์ยี่ห้อ" />
              </Field>
              {field("รุ่น", "model")}
              <Field label="สี/ตัวเลือก">
                <Combobox value={f.variantLabel} onChange={(v) => set("variantLabel", v)} options={variantLabels} placeholder="เลือก/พิมพ์ เช่น ดำ, ขาว" />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="รหัส (SKU)" hint="รหัสภายในระบบ ใช้อ้างอิงในคลัง">
                <Input value={f.sku} onChange={(e) => set("sku", e.target.value)} />
              </Field>
              <Field label="บาร์โค้ด" hint="รหัส UPC/EAN บนกล่องจากผู้ผลิต ใช้สแกนตอนรับของ" className="sm:col-span-2">
                <BarcodeCaptureField value={f.barcode} onChange={(v) => set("barcode", v)} />
              </Field>
            </div>
            <Field label="หน่วย" error={errors.unit} id="f-unit">
              <Combobox value={f.unit} onChange={(v) => { set("unit", v); if (errors.unit) setErrors((p) => ({ ...p, unit: "" })); }} options={units} placeholder="เลือก/พิมพ์หน่วยนับ" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {field("จุดสั่งซื้อ", "reorderLevel", "number")}
              {field("ราคา/หน่วย", "unitPrice", "number")}
              <Field label="ที่จัดเก็บ">
                <Combobox value={f.location} onChange={(v) => set("location", v)} options={locations} placeholder="เลือก/พิมพ์ที่จัดเก็บ" />
              </Field>
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3">
              <input type="checkbox" checked={f.canConvertToAsset} onChange={(e) => set("canConvertToAsset", e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
              <span className="text-xs text-muted-foreground">แปลงเป็นทรัพย์สินได้ (เบิกใช้ในองค์กรแล้วกลายเป็น Asset เช่น แฟลชไดร์ฟ)</span>
            </label>
            <Field
              label="หมวดหมู่"
              required={f.canConvertToAsset}
              error={errors.categoryId}
              id="f-categoryId"
              hint={f.canConvertToAsset ? "ใช้กำหนดรูปแบบเลข Asset ID ที่จะสร้าง" : "ไม่บังคับ — ใช้จัดกลุ่ม/รายงานเท่านั้น"}
            >
              <Select value={f.categoryId} onChange={(e) => { set("categoryId", e.target.value); if (errors.categoryId) setErrors((p) => ({ ...p, categoryId: "" })); }}>
                <option value="">— ไม่ระบุ —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
