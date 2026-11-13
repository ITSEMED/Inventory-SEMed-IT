"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { StockIdentityFields, StockImagePicker } from "./stock-identity-fields";
import { Select } from "@/components/ui/select";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { updateStockItem, uploadStockItemImage } from "@/lib/actions/stock";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/procurement/nx-procurement-dialogs.css";

// html5-qrcode (~250KB) อยู่หลัง BarcodeCaptureField — ตารางคลังทั้งหน้า /stock render EditStockItem
// ต่อแถว ทำให้ static import เดิมดึงไลบรารีนี้เข้า initial JS ของหน้าเสมอ ทั้งที่ไดอะล็อกกล้องเปิด
// จริงน้อยมาก — dynamic import ให้โหลดเฉพาะตอนเปิดฟอร์มแก้ไขจริง (เดียวกับ new-stock-item.tsx)
const BarcodeCaptureField = dynamic(() => import("./barcode-capture-field").then((m) => m.BarcodeCaptureField), { ssr: false });

export type EditableStock = {
  id: number; name: string; brand: string | null; model: string | null; variantLabel: string | null;
  sku: string | null; barcode: string | null; categoryId: number | null; groupId: number | null;
  unit: string; reorderLevel: number; location: string | null; unitPrice: number | null; canConvertToAsset: boolean;
  /** signed URL ของรูปปัจจุบัน — แสดงในกล่องรูปของฟอร์ม (ไม่ส่ง = กล่องว่าง ยังใส่รูปใหม่ได้) */
  imageSrc?: string | null;
};

type Category = { id: number; code: string; nameTh: string };
type StockGroupOpt = { id: number; name: string };

const NUMERIC_ONLY = /^\d+$/;

/**
 * ปุ่มแก้ไขรายการสต๊อก — ใช้ทั้งในตาราง (ไอคอนล้วน) และหน้ารายละเอียด (มีข้อความ)
 * ส่ง `label` มาเมื่ออยู่ในที่ที่มีเนื้อที่พอ ไม่งั้นผู้ใช้ต้องเดาว่าไอคอนดินสอคืออะไร
 */
export type EditStockItemData = {
  item: EditableStock;
  categories?: Category[]; groups?: StockGroupOpt[]; brands?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[];
  /** ชื่อรายการ/รุ่นที่มีอยู่แล้ว — ตัวเลือกของช่องชื่อและรุ่น */
  names?: string[]; models?: string[];
};

export function EditStockItem({ item, label, asMenuItem, open: openProp, onOpenChange, focusId, categories = [], groups = [], brands = [], units = [], locations = [], variantLabels = [], names = [], models = [] }: {
  item: EditableStock; label?: string;
  /** ส่งคู่กับ onOpenChange = ควบคุมจากข้างนอกและไม่วาดปุ่มเปิดเอง — ใช้เมื่อปุ่มเปิดอยู่ในเมนูของ <StockRowActions variant="nx">
   *  (หน้าต่างต้องอยู่นอกเมนู: ถ้าวางไว้ใต้ DropdownMenuContent มันจะถูกถอดออกพร้อมเมนูตอนเมนูปิด เปิดไม่ขึ้นหรือขึ้นแล้วหาย — เจอบน production 2569-10-08) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** id ของช่องที่ต้องการโฟกัสตอนเปิด (ป้าย "ยังขาด" บนหน้าคลัง → f-unitPrice / f-location / f-reorderLevel) */
  focusId?: string;
  /** true = render trigger เป็น <DropdownMenuItem> แทนปุ่มในตัว — ใช้รวม "แก้ไข" เข้าเมนู "⋮ เพิ่มเติม"
   *  ของ <StockRowActions> แทนที่จะเป็นไอคอนดินสอแยกท้ายแถว (เดิมเป็นไอคอนที่ 6 ต่อจากปุ่มจัดการอื่นๆ
   *  ในตาราง /stock ทำให้แถวปุ่มยาวและแยกไอคอนยากขึ้นไปอีก) ไดอะล็อกแก้ไขยังเปิด/ปิดด้วย state ภายใน
   *  คอมโพเนนต์นี้เหมือนเดิม แค่เปลี่ยนหน้าตา trigger */
  asMenuItem?: boolean;
  categories?: Category[]; groups?: StockGroupOpt[]; brands?: string[]; units?: string[]; locations?: string[]; variantLabels?: string[];
  names?: string[]; models?: string[];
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
    groupId: item.groupId != null ? String(item.groupId) : "",
    unit: item.unit, reorderLevel: String(item.reorderLevel), location: item.location ?? "",
    unitPrice: item.unitPrice != null ? String(item.unitPrice) : "", canConvertToAsset: item.canConvertToAsset,
  };
  const [f, setF] = useState(initialF);
  const [image, setImage] = useState<File | null>(null);
  // ค่าในฟอร์มต้องตามข้อมูลล่าสุดของรายการเมื่อหน้าต่างปิดอยู่ — เดิมจำค่าตอน mount ไว้ตลอด รับเข้าด้วยราคาใหม่แล้วเปิดแก้ไข ฟอร์มยังเป็นราคาเก่า กดบันทึกแล้วราคาถูกเขียนทับกลับ
  const itemKey = JSON.stringify(initialF);
  const [syncedKey, setSyncedKey] = useState(itemKey);
  if (!open && syncedKey !== itemKey) { setSyncedKey(itemKey); setF(initialF); }
  if (!open && image) setImage(null);
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const unitIsNumeric = NUMERIC_ONLY.test(f.unit.trim());
  const missingCategoryForAsset = f.canConvertToAsset && !f.categoryId;
  const isDirty = open && (JSON.stringify(f) !== JSON.stringify(initialF) || image != null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.name.trim()) errs.name = "กรุณาระบุชื่อรายการ";
    if (unitIsNumeric) errs.unit = "หน่วยนับต้องไม่ใช่ตัวเลขล้วน";
    if (missingCategoryForAsset) errs.categoryId = 'จำเป็นต้องระบุ เพราะเปิด "ออกเลขครุภัณฑ์" ไว้';
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await updateStockItem({
        id: item.id,
        data: {
          name: f.name.trim(), brand: f.brand || null, model: f.model || null, variantLabel: f.variantLabel || null,
          sku: f.sku || null, barcode: f.barcode || null, categoryId: f.categoryId ? Number(f.categoryId) : null,
          groupId: f.groupId ? Number(f.groupId) : null,
          unit: f.unit || "ชิ้น", reorderLevel: f.reorderLevel ? Number(f.reorderLevel) : 0,
          location: f.location || null, unitPrice: f.unitPrice ? Number(f.unitPrice) : null,
          canConvertToAsset: f.canConvertToAsset,
        },
      });
      if (!res.ok) { toast.error(res.error ?? "ผิดพลาด"); return; }
      if (image) {
        const fd = new FormData();
        fd.append("file", image);
        const up = await uploadStockItemImage(item.id, fd);
        if (!up.ok) toast.error(`บันทึกข้อมูลแล้ว แต่อัปโหลดรูปไม่สำเร็จ: ${up.error ?? "ผิดพลาด"}`);
        else toast.success("บันทึกแล้ว");
      } else toast.success("บันทึกแล้ว");
      setImage(null); setOpen(false); router.refresh();
    });
  }

  const field = (label: string, k: keyof typeof f, type = "text") => (
    <Field label={label} id={`f-${k}`}>
      <Input type={type} value={f[k] as string} onChange={(e) => set(k, e.target.value)} />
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
        <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[760px]")} onClick={(e) => e.stopPropagation()}
          onOpenAutoFocus={focusId ? (e) => {
            const el = document.getElementById(focusId);
            if (el) { e.preventDefault(); el.focus(); el.scrollIntoView({ block: "center" }); }
          } : undefined}>
          <DialogHeader>
            <DialogTitle>แก้ไขรายการ</DialogTitle>
            <DialogDescription>{item.name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>ของชิ้นนี้คืออะไร</h3></div>
              <StockIdentityFields
                value={{ brand: f.brand, name: f.name, model: f.model, variantLabel: f.variantLabel }}
                onChange={(k, v) => { set(k, v); if (k === "name" && errors.name) setErrors((p) => ({ ...p, name: "" })); }}
                nameError={errors.name} brands={brands} names={names} models={models} variantLabels={variantLabels}
                categoryName={groups.find((g) => String(g.id) === f.groupId)?.name ?? null}
              />
              <StockImagePicker file={image} onChange={setImage} currentSrc={item.imageSrc ?? null} pendingNote="จะอัปโหลดเมื่อกดบันทึก" />
            </section>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>นับและเก็บ</h3></div>
              <div className="nxqd-g3">
                <Field label="หน่วย" required error={errors.unit} id="f-unit">
                  <Combobox value={f.unit} onChange={(v) => { set("unit", v); if (errors.unit) setErrors((p) => ({ ...p, unit: "" })); }} options={units} placeholder="เลือก/พิมพ์หน่วยนับ" />
                </Field>
                {field("จุดสั่งซื้อ", "reorderLevel", "number")}
                {field("ราคา/หน่วย", "unitPrice", "number")}
              </div>
              <div className="nxpw-g2">
                <Field label="ที่จัดเก็บ" id="f-location">
                  <Combobox value={f.location} onChange={(v) => set("location", v)} options={locations} placeholder="เลือก/พิมพ์ที่จัดเก็บ" />
                </Field>
                <Field label="กลุ่มในคลัง" id="f-groupId" hint="ใช้จัดของในหน้าคลังและรอบนับสต็อก · เพิ่มกลุ่มใหม่ได้ที่ ตั้งค่า › กลุ่มคลังสต็อก">
                  <Select value={f.groupId} onChange={(e) => set("groupId", e.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </Select>
                </Field>
              </div>
            </section>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>รหัสสำหรับค้นหาและสแกน</h3></div>
              <div className="nxpw-g2">
                <Field label="รหัส (SKU)" hint="รหัสภายใน ใช้อ้างอิงในคลัง">
                  <Input value={f.sku} onChange={(e) => set("sku", e.target.value)} />
                </Field>
                <Field label="บาร์โค้ด" hint="รหัสบนกล่องจากผู้ผลิต ใช้สแกนตอนรับของ">
                  <BarcodeCaptureField value={f.barcode} onChange={(v) => set("barcode", v)} />
                </Field>
              </div>
            </section>
            <label className="nxqd-check att">
              <input type="checkbox" checked={f.canConvertToAsset} onChange={(e) => set("canConvertToAsset", e.target.checked)} />
              <b>ออกเลขครุภัณฑ์เมื่อเบิกใช้ในองค์กร</b>
              <small>เหมาะกับของที่ใช้ซ้ำได้ เช่น แฟลชไดรฟ์ เมาส์ — พนักงานเบิกไปใช้ ระบบสร้างอุปกรณ์ในทะเบียนและผูกกับผู้เบิกให้ · ของสิ้นเปลืองทั่วไป (สายไฟ หมึก) ไม่ต้องติ๊ก</small>
            </label>
            {/* หมวดในทะเบียนอุปกรณ์ (17 หมวด แก้ไม่ได้) — ผูกกับเลขครุภัณฑ์และรายการอะไหล่ของใบซ่อม (หมวด 16) จึงอยู่ใต้ตัวเลือกนี้ */}
            <div className="nxqd-checkx">
              <Field
                label="หมวดในทะเบียนอุปกรณ์"
                required={f.canConvertToAsset}
                error={errors.categoryId}
                id="f-categoryId"
                hint={f.canConvertToAsset ? "กำหนดรูปแบบเลขครุภัณฑ์ที่จะสร้าง" : "ไม่บังคับ — เลือก 16 · อะไหล่ ถ้าต้องการให้โผล่ในรายการอะไหล่ของใบซ่อม"}
              >
                <Select value={f.categoryId} onChange={(e) => { set("categoryId", e.target.value); if (errors.categoryId) setErrors((p) => ({ ...p, categoryId: "" })); }}>
                  <option value="">— ไม่ระบุ —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </Field>
            </div>
            <div className="nxpw-foot">
              <div className="nxpw-out">
                <span>ยอดคงเหลือไม่เปลี่ยน</span>
                <span>แก้ยอดให้ใช้ “ปรับยอด”</span>
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
