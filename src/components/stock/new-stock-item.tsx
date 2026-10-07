"use client";

import { useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Plus, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createStockItem } from "@/lib/actions/stock";

// html5-qrcode (~250KB) อยู่หลัง BarcodeCaptureField — ทุกแถวในตาราง /stock render EditStockItem
// เดียวกันนี้ ทำให้ static import เดิมดึงไลบรารีนี้เข้า initial JS ของหน้า /stock ทั้งที่ไดอะล็อกกล้อง
// เปิดจริงน้อยมาก — dynamic import ให้โหลดเฉพาะตอนเปิดฟอร์มนี้จริง
const BarcodeCaptureField = dynamic(() => import("./barcode-capture-field").then((m) => m.BarcodeCaptureField), { ssr: false });

type Category = { id: number; code: string; nameTh: string };

const NUMERIC_ONLY = /^\d+$/;

export function NewStockItem({ categories, brands = [], units = [], locations = [], variantLabels = [], triggerClassName }: { /** หน้าในธีม nx ส่งคลาสปุ่มของธีมมาแทน (ปุ่มกลางถูก reset ของ .nasx ล้างกรอบ) */ triggerClassName?: string; categories: Category[]; brands?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[] }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [variantLabel, setVariantLabel] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [unit, setUnit] = useState("ชิ้น");
  const [reorderLevel, setReorderLevel] = useState("");
  const [location, setLocation] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [initialQty, setInitialQty] = useState("");
  const [canConvertToAsset, setCanConvertToAsset] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const unitIsNumeric = NUMERIC_ONLY.test(unit.trim());
  const missingCategoryForAsset = canConvertToAsset && !categoryId;

  const isDirty = open && (
    name !== "" || brand !== "" || model !== "" || variantLabel !== "" || sku !== "" ||
    barcode !== "" || categoryId !== "" || unit !== "ชิ้น" || reorderLevel !== "" ||
    location !== "" || unitPrice !== "" || initialQty !== "" || canConvertToAsset
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "กรุณาระบุชื่อรายการ";
    if (unitIsNumeric) errs.unit = "หน่วยนับต้องไม่ใช่ตัวเลขล้วน";
    if (missingCategoryForAsset) errs.categoryId = 'จำเป็นต้องระบุ เพราะเปิด "แปลงเป็น Asset" ไว้';
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const res = await createStockItem({
        name,
        brand: brand || null,
        model: model || null,
        variantLabel: variantLabel || null,
        barcode: barcode || null,
        sku: sku || null,
        categoryId: categoryId ? Number(categoryId) : null,
        unit: unit || "ชิ้น",
        reorderLevel: reorderLevel ? Number(reorderLevel) : 0,
        location: location || null,
        unitPrice: unitPrice ? Number(unitPrice) : null,
        initialQty: initialQty ? Number(initialQty) : 0,
        canConvertToAsset,
      });
      if (res.ok) {
        toast.success("เพิ่มรายการสต๊อกเรียบร้อย");
        setOpen(false);
        setName(""); setBrand(""); setModel(""); setVariantLabel(""); setSku(""); setBarcode(""); setCategoryId(""); setUnit("ชิ้น"); setReorderLevel(""); setLocation(""); setUnitPrice(""); setInitialQty(""); setCanConvertToAsset(false);
      } else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}><Plus aria-hidden="true" />เพิ่มรายการ</button>
      ) : (
        <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> เพิ่มรายการ
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เพิ่มรายการสต๊อกสิ้นเปลือง</DialogTitle>
            <DialogDescription>ของที่นับเป็นจำนวน (เช่น สายไฟ, USB, หัวชาร์จ)</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field label="ชื่อรายการ" required error={errors.name} id="f-name">
              <Input value={name} onChange={(e) => { setName(e.target.value); if (errors.name) setErrors((p) => ({ ...p, name: "" })); }} placeholder="เช่น สาย HDMI 1.5m" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="ยี่ห้อ">
                <Combobox value={brand} onChange={setBrand} options={brands} placeholder="เลือก/พิมพ์ยี่ห้อ" />
              </Field>
              <Field label="รุ่น">
                <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="เช่น Cat6" />
              </Field>
              <Field
                label={
                  <span className="inline-flex items-end gap-1">
                    <span>สี/ตัวเลือก</span>
                    <span className="inline-flex shrink-0" title="สินค้ารุ่นเดียวกันแต่คนละสี/ขนาด ให้เพิ่มเป็นรายการแยก ใส่ช่องนี้ต่างกัน — ระบบจะไม่ตีว่าซ้ำ และจะลิงก์หากันในหน้ารายละเอียด">
                      <Info className="h-3.5 w-3.5 text-muted-foreground" />
                    </span>
                  </span>
                }
              >
                <Combobox value={variantLabel} onChange={setVariantLabel} options={variantLabels} placeholder="เลือก/พิมพ์ เช่น สีดำ" />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="รหัส (SKU)">
                <Input value={sku} onChange={(e) => setSku(e.target.value)} />
              </Field>
              <Field label="บาร์โค้ด" className="sm:col-span-2">
                <BarcodeCaptureField value={barcode} onChange={setBarcode} />
              </Field>
            </div>
            <Field label="หน่วย" error={errors.unit} id="f-unit">
              <Combobox value={unit} onChange={(v) => { setUnit(v); if (errors.unit) setErrors((p) => ({ ...p, unit: "" })); }} options={units} placeholder="เลือก/พิมพ์หน่วยนับ" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field
                label={
                  <span className="inline-flex items-end gap-1">
                    <span>ยอดยกมา (ถ้ามีของเดิมอยู่แล้วก่อนเข้าระบบ)</span>
                    <span
                      className="inline-flex shrink-0"
                      title='เพิ่งซื้อของนี้มาใหม่? เว้นว่างไว้ (=0) แล้วกด "รับเข้า" หลังบันทึกรายการ เพื่อบันทึกร้านค้า/ราคา/เลขที่เอกสารให้ครบ'
                    >
                      <Info className="h-3.5 w-3.5 text-muted-foreground" />
                    </span>
                  </span>
                }
              >
                <Input type="number" min={0} value={initialQty} onChange={(e) => setInitialQty(e.target.value)} />
              </Field>
              <Field label="จุดสั่งซื้อ">
                <Input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
              </Field>
              <Field label="ราคา/หน่วย">
                <Input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              </Field>
            </div>
            <Field label="ที่จัดเก็บ">
              <Combobox value={location} onChange={setLocation} options={locations} placeholder="เลือก/พิมพ์ที่จัดเก็บ เช่น ห้องไอที" />
            </Field>
            <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3">
              <input
                type="checkbox"
                checked={canConvertToAsset}
                onChange={(e) => setCanConvertToAsset(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">แปลงเป็น Asset ได้เมื่อเบิกใช้ในองค์กร</span>
                <br />
                เหมาะกับของที่ใช้ซ้ำได้ เช่น แฟลชไดร์ฟ — เมื่อพนักงานเบิกไปใช้เอง (ไม่ใช่ให้ลูกค้า) ระบบจะสร้าง Asset ID ให้อัตโนมัติ
              </span>
            </label>
            <Field
              label="หมวดหมู่"
              required={canConvertToAsset}
              error={errors.categoryId}
              id="f-categoryId"
              hint={canConvertToAsset ? "ใช้กำหนดรูปแบบเลข Asset ID ที่จะสร้าง" : "ไม่บังคับ — ใช้จัดกลุ่ม/รายงานเท่านั้น"}
            >
              <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); if (errors.categoryId) setErrors((p) => ({ ...p, categoryId: "" })); }}>
                <option value="">— ไม่ระบุ —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              เพิ่มรายการ
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
