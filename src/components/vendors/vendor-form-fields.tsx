"use client";

import { useRef, useState } from "react";
import { ImagePlus, Store } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { VendorNameHint } from "./vendor-name-hint";

/**
 * ช่องกรอกของผู้ให้บริการ — ใช้ร่วมกันทั้งไดอะล็อก "เพิ่ม" (/vendors) และ "แก้ไข" (/vendors/[id])
 *
 * เดิมสองไดอะล็อกเขียนแยกกันแล้วหลุดจากกัน (เพิ่มมี 4 ช่อง ไม่มีกล่องสรุป error ส่วนแก้ไขมี 7 ช่อง
 * + แถบโลโก้) — ตอนนี้ช่องและลำดับมาจากที่นี่ที่เดียว ต่างกันแค่ตอนเพิ่มมีบล็อก "ผู้ติดต่อหลัก"
 * (ตอนแก้ไข ผู้ติดต่อจัดการที่การ์ดผู้ติดต่อในหน้าร้าน — VendorContact เป็นแหล่งเดียว)
 *
 * ไฟล์นี้ไม่มี <Dialog>/<form> — state, validate และการบันทึกอยู่ที่ไดอะล็อกแต่ละตัว
 * id ของทุกช่องเป็น `f-<key>` ให้ตรงกับคีย์ใน errors (focusFirstError/FormErrorSummary หาด้วย prefix นี้)
 */

export const VENDOR_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export type VendorFormState = {
  name: string; serviceType: string; website: string;
  taxId: string; address: string; remark: string;
  // ตั้งชื่อ contactXxx โดยตั้งใจ — ห้ามเก็บเป็น vendor.email ฯลฯ (เทสต์แบน Vendor.contact/phone/email)
  contactName: string; contactPhone: string; contactEmail: string;
};

export const EMPTY_VENDOR_FORM: VendorFormState = {
  name: "", serviceType: "", website: "", taxId: "", address: "", remark: "",
  contactName: "", contactPhone: "", contactEmail: "",
};

/** ตรวจชนิด/ขนาดไฟล์โลโก้ — คืนข้อความ error หรือ null */
export function validateVendorLogo(file: File): string | null {
  if (!VENDOR_LOGO_TYPES.includes(file.type)) return "รองรับเฉพาะ PNG / JPG / WEBP / GIF / SVG";
  if (file.size > LOGO_MAX_BYTES) return "ไฟล์ต้องไม่เกิน 2MB";
  return null;
}

/** validate ฝั่ง client — เรียงคีย์ตามลำดับช่องบนจอ (focusFirstError ใช้ลำดับนี้หาช่องแรก) */
export function validateVendorForm(form: VendorFormState, mode: "create" | "edit"): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!form.name.trim()) errs.name = "ยังไม่ได้กรอกชื่อผู้ให้บริการ — ใช้ชื่อตามใบกำกับภาษีหรือชื่อที่ทีมเรียก";
  if (mode === "create" && form.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) {
    errs.contactEmail = "รูปแบบอีเมลไม่ถูกต้อง — เช่น sales@example.com";
  }
  return errs;
}

export function VendorFormFields({
  mode, form, setForm, errors, logo, serviceTypes, vendors, selfId, originalName,
}: {
  mode: "create" | "edit";
  form: VendorFormState;
  setForm: (next: VendorFormState) => void;
  errors: Record<string, string>;
  logo: {
    /** พรีวิวไฟล์ที่เพิ่งเลือก (object URL) */
    previewUrl: string | null;
    /** โลโก้ที่บันทึกอยู่แล้ว (โหมดแก้ไข) */
    existingUrl?: string | null;
    onAccept: (file: File) => void;
    onRemove: () => void;
    busy?: boolean;
  };
  serviceTypes: string[];
  vendors: { id: number; name: string }[];
  selfId?: number;
  originalName?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const set = <K extends keyof VendorFormState>(k: K, v: VendorFormState[K]) => setForm({ ...form, [k]: v });
  const shownLogo = logo.previewUrl ?? logo.existingUrl ?? null;

  function onPaste(e: React.ClipboardEvent) {
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (img) { e.preventDefault(); logo.onAccept(img); }
  }

  return (
    <div className="grid min-w-0 gap-5">
      {/* ① ข้อมูลร้าน */}
      <section aria-labelledby="vf-sec-shop" className="grid min-w-0 gap-3">
        <h3 id="vf-sec-shop" className="text-xs font-semibold text-foreground">ข้อมูลร้าน</h3>

        <div className="flex min-w-0 items-start gap-3">
          <div className="flex shrink-0 flex-col items-center gap-1 pt-5">
            <input
              ref={inputRef}
              type="file"
              accept={VENDOR_LOGO_TYPES.join(",")}
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) logo.onAccept(f); e.target.value = ""; }}
            />
            <button
              type="button"
              id="f-logo"
              disabled={logo.busy}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) logo.onAccept(f); }}
              onPaste={onPaste}
              aria-label={shownLogo ? "เปลี่ยนโลโก้ร้าน (คลิก ลากรูปมาวาง หรือวางจากคลิปบอร์ด)" : "เพิ่มโลโก้ร้าน (คลิก ลากรูปมาวาง หรือวางจากคลิปบอร์ด)"}
              aria-describedby={errors.logo ? "f-logo-error" : undefined}
              title="PNG/JPG/WEBP/GIF/SVG ไม่เกิน 2MB"
              className={cn(
                "group relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60",
                dragOver ? "border-primary/70 bg-primary/[0.08]" : errors.logo ? "border-destructive" : "border-dashed border-border hover:border-primary/40",
              )}
            >
              {shownLogo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={shownLogo} alt="" className="h-full w-full object-contain" />
                : <Store className="h-5 w-5 text-muted-foreground" aria-hidden />}
              <span className="absolute bottom-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
                <ImagePlus className="h-2.5 w-2.5" />
              </span>
            </button>
            {shownLogo && (
              <button
                type="button"
                disabled={logo.busy}
                onClick={logo.onRemove}
                className="min-h-11 rounded px-2 text-[12.5px] text-destructive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 disabled:opacity-60"
              >
                ลบโลโก้
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <Field id="f-name" label="ชื่อผู้ให้บริการ" required error={errors.name}>
              <Input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น บริษัท ปริ้นเตอร์ แคร์ จำกัด…" />
            </Field>
            <VendorNameHint
              value={form.name}
              variant={mode === "create" ? "create" : "rename"}
              vendors={vendors}
              excludeId={selfId}
              originalName={originalName}
            />
          </div>
        </div>
        {errors.logo && <p id="f-logo-error" role="alert" aria-live="polite" className="text-xs text-destructive">โลโก้: {errors.logo}</p>}

        {/* ประเภทบริการ/เว็บไซต์ แยกคนละบรรทัดเสมอ — ค่าประเภทบริการยาว (เช่น "เช่าและซ่อมเครื่องพิมพ์")
            วางคู่กับเว็บไซต์แล้วโดนตัดจนอ่านไม่ออก เลือกยาก (ผู้ใช้ขอ 2569-09-26) */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <Field id="f-serviceType" label="ประเภทบริการ" hint="ไม่บังคับ" className="grid-cols-[minmax(0,1fr)]">
            {/* Combobox ไม่เรียก useFieldControl — ส่ง id ตรง ๆ ให้ label ของ Field ชี้ถูกตัว · grid-cols-[minmax(0,1fr)] ที่ Field
                กัน placeholder/ค่ายาวดันคอลัมน์ implicit (auto) ของ Field ให้ล้นกรอบ */}
            <Combobox id="f-serviceType" value={form.serviceType} onChange={(v) => set("serviceType", v)} options={serviceTypes} placeholder="เลือก/พิมพ์ เช่น ซ่อมเครื่องพิมพ์…" />
          </Field>
          <Field id="f-website" label="เว็บไซต์" hint="ไม่บังคับ">
            <Input type="url" inputMode="url" spellCheck={false} autoCapitalize="off" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://…" />
          </Field>
        </div>
      </section>

      {/* ② ผู้ติดต่อหลัก — เฉพาะตอนเพิ่ม (ตอนแก้ไขจัดการที่การ์ดผู้ติดต่อในหน้าร้าน) */}
      {mode === "create" && (
        <section aria-labelledby="vf-sec-contact" className="grid min-w-0 gap-3">
          <div>
            <h3 id="vf-sec-contact" className="text-xs font-semibold text-foreground">ผู้ติดต่อหลัก</h3>
            <p className="text-xs text-muted-foreground">ไม่บังคับ — เพิ่มคนอื่น ตำแหน่ง หรือ LINE ได้ทีหลังที่หน้าร้าน</p>
          </div>
          <Field id="f-contactName" label="ชื่อผู้ติดต่อ">
            <Input value={form.contactName} onChange={(e) => set("contactName", e.target.value)} maxLength={100} />
          </Field>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Field id="f-contactPhone" label="เบอร์โทร">
              <Input type="tel" inputMode="tel" autoComplete="off" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} maxLength={50} />
            </Field>
            <Field id="f-contactEmail" label="อีเมล" error={errors.contactEmail}>
              <Input type="email" inputMode="email" autoComplete="off" spellCheck={false} autoCapitalize="off" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} maxLength={150} placeholder="sales@example.com…" />
            </Field>
          </div>
        </section>
      )}

      {/* ③ เอกสาร/ภาษี */}
      <section aria-labelledby="vf-sec-doc" className="grid min-w-0 gap-3">
        <h3 id="vf-sec-doc" className="text-xs font-semibold text-foreground">เอกสาร/ภาษี</h3>
        <Field id="f-taxId" label="เลขผู้เสียภาษี" hint="ไม่บังคับ">
          <Input inputMode="numeric" spellCheck={false} autoCapitalize="off" value={form.taxId} onChange={(e) => set("taxId", e.target.value)} />
        </Field>
        <Field id="f-address" label="ที่อยู่" hint="ไม่บังคับ">
          <Textarea value={form.address} onChange={(e) => set("address", e.target.value)} rows={2} />
        </Field>
        <Field id="f-remark" label="หมายเหตุ" hint="ไม่บังคับ">
          <Textarea value={form.remark} onChange={(e) => set("remark", e.target.value)} rows={2} />
        </Field>
      </section>
    </div>
  );
}
