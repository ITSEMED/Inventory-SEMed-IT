"use client";

import { useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { StockIdentityFields, StockImagePicker } from "./stock-identity-fields";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createStockItem, uploadStockItemImage } from "@/lib/actions/stock";
import { cn } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

// html5-qrcode (~250KB) อยู่หลัง BarcodeCaptureField — ทุกแถวในตาราง /stock render EditStockItem
// เดียวกันนี้ ทำให้ static import เดิมดึงไลบรารีนี้เข้า initial JS ของหน้า /stock ทั้งที่ไดอะล็อกกล้อง
// เปิดจริงน้อยมาก — dynamic import ให้โหลดเฉพาะตอนเปิดฟอร์มนี้จริง
const BarcodeCaptureField = dynamic(() => import("./barcode-capture-field").then((m) => m.BarcodeCaptureField), { ssr: false });

type Category = { id: number; code: string; nameTh: string };
type StockGroupOpt = { id: number; name: string };

const NUMERIC_ONLY = /^\d+$/;

export function NewStockItem({ categories, groups = [], brands = [], names = [], models = [], units = [], locations = [], variantLabels = [], triggerClassName }: { /** หน้าในธีม nx ส่งคลาสปุ่มของธีมมาแทน (ปุ่มกลางถูก reset ของ .nasx ล้างกรอบ) */ triggerClassName?: string; categories: Category[]; /** กลุ่มคลังสต็อก (ตั้งค่า › กลุ่มคลังสต็อก) */ groups?: StockGroupOpt[]; brands?: string[]; /** ชื่อรายการที่มีอยู่แล้ว — เลือกชื่อเดิมเพื่อให้รวมกลุ่มเดียวกัน */ names?: string[]; models?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[] }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [variantLabel, setVariantLabel] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [unit, setUnit] = useState("ชิ้น");
  const [reorderLevel, setReorderLevel] = useState("");
  const [location, setLocation] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [initialQty, setInitialQty] = useState("");
  const [canConvertToAsset, setCanConvertToAsset] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const unitIsNumeric = NUMERIC_ONLY.test(unit.trim());
  const missingCategoryForAsset = canConvertToAsset && !categoryId;

  const isDirty = open && (
    name !== "" || brand !== "" || model !== "" || variantLabel !== "" || sku !== "" ||
    barcode !== "" || categoryId !== "" || groupId !== "" || unit !== "ชิ้น" || reorderLevel !== "" ||
    location !== "" || unitPrice !== "" || initialQty !== "" || canConvertToAsset || image !== null
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "กรุณาระบุชื่อรายการ";
    if (unitIsNumeric) errs.unit = "หน่วยนับต้องไม่ใช่ตัวเลขล้วน";
    if (missingCategoryForAsset) errs.categoryId = 'จำเป็นต้องระบุ เพราะเปิด "ออกเลขครุภัณฑ์" ไว้';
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
        groupId: groupId ? Number(groupId) : null,
        unit: unit || "ชิ้น",
        reorderLevel: reorderLevel ? Number(reorderLevel) : 0,
        location: location || null,
        unitPrice: unitPrice ? Number(unitPrice) : null,
        initialQty: initialQty ? Number(initialQty) : 0,
        canConvertToAsset,
      });
      if (res.ok) {
        // รูปอัปโหลดหลังสร้างรายการ (ต้องมี id ก่อน) · อัปโหลดไม่ผ่าน = รายการยังอยู่ ให้เพิ่มรูปที่หน้ารายละเอียดได้
        if (image && res.id) {
          const fd = new FormData();
          fd.append("file", image);
          const up = await uploadStockItemImage(res.id, fd);
          if (!up.ok) toast.error(`เพิ่มรายการแล้ว แต่อัปโหลดรูปไม่สำเร็จ: ${up.error ?? "ไม่ทราบสาเหตุ"} — เพิ่มรูปได้ที่หน้ารายละเอียด`);
        }
        toast.success("เพิ่มรายการสต๊อกเรียบร้อย");
        setOpen(false);
        setName(""); setBrand(""); setModel(""); setVariantLabel(""); setSku(""); setBarcode(""); setCategoryId(""); setGroupId(""); setUnit("ชิ้น"); setReorderLevel(""); setLocation(""); setUnitPrice(""); setInitialQty(""); setCanConvertToAsset(false); setImage(null);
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
        <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[760px]")}>
          <DialogHeader>
            <DialogTitle>เพิ่มรายการเข้าคลัง</DialogTitle>
            <DialogDescription>ของที่นับเป็นจำนวน เช่น สายไฟ แฟลชไดรฟ์ หัวชาร์จ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>ของชิ้นนี้คืออะไร</h3></div>
              <StockIdentityFields
                value={{ brand, name, model, variantLabel }}
                onChange={(k, v) => {
                  if (k === "brand") setBrand(v); else if (k === "model") setModel(v); else if (k === "variantLabel") setVariantLabel(v);
                  else { setName(v); if (errors.name) setErrors((p) => ({ ...p, name: "" })); }
                }}
                nameError={errors.name} brands={brands} names={names} models={models} variantLabels={variantLabels}
                categoryName={groups.find((g) => String(g.id) === groupId)?.name ?? null}
              />
              <StockImagePicker file={image} onChange={setImage} />
            </section>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>นับและเก็บ</h3></div>
              <div className="nxqd-g3">
                <Field label="หน่วย" required error={errors.unit} id="f-unit">
                  <Combobox value={unit} onChange={(v) => { setUnit(v); if (errors.unit) setErrors((p) => ({ ...p, unit: "" })); }} options={units} placeholder="เลือก/พิมพ์หน่วยนับ" />
                </Field>
                <Field label="จุดสั่งซื้อ" hint="เหลือเท่านี้ระบบเตือนให้สั่ง">
                  <Input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
                </Field>
                <Field label="ราคาต่อหน่วย">
                  <Input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
                </Field>
              </div>
              <div className="nxpw-g2">
                <Field label="ที่จัดเก็บ">
                  <Combobox value={location} onChange={setLocation} options={locations} placeholder="เลือก/พิมพ์ที่จัดเก็บ เช่น ห้องไอที" />
                </Field>
                <Field label="ยอดยกมา" hint="ของเดิมที่มีอยู่ก่อนเข้าระบบ · ของซื้อใหม่ให้เว้นว่างแล้วกด “รับเข้า” หลังบันทึก เพื่อเก็บร้านและราคาไว้เป็นประวัติ">
                  <Input type="number" min={0} value={initialQty} onChange={(e) => setInitialQty(e.target.value)} />
                </Field>
              </div>
              <Field label="กลุ่มในคลัง" id="f-groupId" hint="ใช้จัดของในหน้าคลังและรอบนับสต็อก · เพิ่มกลุ่มใหม่ได้ที่ ตั้งค่า › กลุ่มคลังสต็อก">
                <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  <option value="">— ไม่ระบุ —</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </Select>
              </Field>
            </section>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>รหัสสำหรับค้นหาและสแกน</h3></div>
              <div className="nxpw-g2">
                <Field label="รหัส (SKU)" hint="รหัสภายใน ใช้อ้างอิงในคลัง">
                  <Input value={sku} onChange={(e) => setSku(e.target.value)} />
                </Field>
                <Field label="บาร์โค้ด" hint="รหัสบนกล่องจากผู้ผลิต ใช้สแกนตอนรับของ">
                  <BarcodeCaptureField value={barcode} onChange={setBarcode} />
                </Field>
              </div>
            </section>
            <label className="nxqd-check att">
              <input type="checkbox" checked={canConvertToAsset} onChange={(e) => setCanConvertToAsset(e.target.checked)} />
              <b>ออกเลขครุภัณฑ์เมื่อเบิกใช้ในองค์กร</b>
              <small>เหมาะกับของที่ใช้ซ้ำได้ เช่น แฟลชไดรฟ์ เมาส์ — พนักงานเบิกไปใช้ ระบบสร้างอุปกรณ์ในทะเบียนและผูกกับผู้เบิกให้ · ของสิ้นเปลืองทั่วไป (สายไฟ หมึก) ไม่ต้องติ๊ก</small>
            </label>
            {/* หมวดในทะเบียนอุปกรณ์ (17 หมวด แก้ไม่ได้) — ผูกกับเลขครุภัณฑ์และรายการอะไหล่ของใบซ่อม (หมวด 16) จึงอยู่ใต้ตัวเลือกนี้ */}
            <div className="nxqd-checkx">
              <Field
                label="หมวดในทะเบียนอุปกรณ์"
                required={canConvertToAsset}
                error={errors.categoryId}
                id="f-categoryId"
                hint={canConvertToAsset ? "กำหนดรูปแบบเลขครุภัณฑ์ที่จะสร้าง" : "ไม่บังคับ — เลือก 16 · อะไหล่ ถ้าต้องการให้โผล่ในรายการอะไหล่ของใบซ่อม"}
              >
                <Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); if (errors.categoryId) setErrors((p) => ({ ...p, categoryId: "" })); }}>
                  <option value="">— ไม่ระบุ —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </Field>
            </div>
            <div className="nxpw-foot">
              <div className="nxpw-out">
                <span>ยอดเริ่มต้น <b>{(Number(initialQty) || 0).toLocaleString()}{unit ? ` ${unit}` : ""}</b></span>
                <span>{canConvertToAsset ? "ออกเลขครุภัณฑ์ได้" : "ของสิ้นเปลือง"}</span>
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>เพิ่มรายการ</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
