"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, ImagePlus, Trash2, Loader2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { renameVendor, uploadVendorLogo, removeVendorLogo } from "@/lib/actions/vendor";
import { listVendorServiceTypes } from "@/lib/actions/lookups";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import type { VendorProfile } from "./vendor-detail-view";

/**
 * แยกออกมาจาก vendor-detail-view.tsx (เดิมฝัง 126 บรรทัดอยู่ในไฟล์ page shell) — ยกเครื่องโมดูล
 * vendor/contract 2569-09-23 ตัด 3 ช่อง "ผู้ติดต่อ/เบอร์โทร/อีเมล" ออก (VendorContact เป็นแหล่งเดียว
 * ของผู้ติดต่อร้านแล้ว — แก้ที่การ์ด "ผู้ติดต่อ" ในแท็บภาพรวมแทน) และเพิ่มช่อง "หมายเหตุ" ที่เดิมอ่านได้
 * แต่แก้ไม่ได้ (renameVendor รับ remark อยู่แล้วตั้งแต่แรก ไม่มีใครเดินสายฟอร์มไปให้)
 */

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

export function VendorEditDialog({ vendor }: { vendor: VendorProfile }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const initialForm = {
    name: vendor.name, website: vendor.website ?? "",
    taxId: vendor.taxId ?? "", address: vendor.address ?? "", serviceType: vendor.serviceType ?? "",
    remark: vendor.remark ?? "",
  };
  const [form, setForm] = useState(initialForm);
  const [serviceTypes, setServiceTypes] = useState<string[]>([]);
  useEffect(() => { listVendorServiceTypes().then(setServiceTypes).catch(() => {}); }, []);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isDirty = open && (JSON.stringify(form) !== JSON.stringify(initialForm) || logoFile !== null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function acceptLogo(file: File | null | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { setErrors((e) => ({ ...e, logo: "รองรับเฉพาะ PNG / JPG / WEBP / GIF / SVG" })); return; }
    if (file.size > 2 * 1024 * 1024) { setErrors((e) => ({ ...e, logo: "ไฟล์ต้องไม่เกิน 2MB" })); return; }
    setErrors((e) => { const { logo: _logo, ...rest } = e; return rest; });
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }
  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) { acceptLogo(e.target.files?.[0]); }
  function onDropLogo(e: React.DragEvent) { e.preventDefault(); setDragOver(false); acceptLogo(e.dataTransfer.files?.[0]); }
  function onPasteLogo(e: React.ClipboardEvent) {
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (img) { e.preventDefault(); acceptLogo(img); }
  }
  // แถบลากวางเป็น role="group" tabIndex={0} มาแต่เดิม แต่กด Enter/Space ไม่เกิดอะไรเลย (โฟกัสได้
  // แต่ไม่มีทางเปิด file picker ด้วยคีย์บอร์ด) — เติมให้เท่ากับคลิกปุ่ม "เลือกไฟล์"
  function onDropZoneKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); }
  }
  function removeLogo() {
    if (logoPreview) { URL.revokeObjectURL(logoPreview); setLogoFile(null); setLogoPreview(null); if (inputRef.current) inputRef.current.value = ""; return; }
    start(async () => { const r = await removeVendorLogo(vendor.id); if (r.ok) router.refresh(); else toast.error(r.error ?? "ลบโลโก้ไม่สำเร็จ"); });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "กรุณากรอกชื่อผู้ให้บริการ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await renameVendor({ id: vendor.id, ...form });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (logoFile) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadVendorLogo(vendor.id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success("บันทึกแล้ว");
      setOpen(false);
      setLogoFile(null); setLogoPreview(null);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Pencil className="h-3 w-3" /> แก้ไขข้อมูลผู้ให้บริการ
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>แก้ไขข้อมูลผู้ให้บริการ</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDropLogo}
            onPaste={onPasteLogo}
            onKeyDown={onDropZoneKeyDown}
            tabIndex={0}
            role="group"
            aria-label="โลโก้ร้านค้า — ลากรูปมาวาง วางจากคลิปบอร์ด หรือกด Enter เพื่อเลือกไฟล์"
            className={`flex w-full items-center gap-4 rounded-xl border border-dashed p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${dragOver ? "border-primary/70 bg-primary/[0.08]" : "border-border hover:border-primary/35"}`}
          >
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {logoPreview || vendor.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={logoPreview ?? vendor.logoUrl ?? ""} alt="โลโก้ร้านค้า" className="h-full w-full object-contain" />
                : <Store className="h-6 w-6 text-muted-foreground" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <input ref={inputRef} type="file" accept={LOGO_TYPES.join(",")} className="hidden" onChange={onPickLogo} />
              <p className="text-sm font-medium text-foreground">{logoPreview || vendor.logoUrl ? "เปลี่ยนโลโก้" : "ลากรูปโลโก้มาวางที่นี่"}</p>
              {errors.logo ? (
                <p role="alert" className="text-xs text-destructive">{errors.logo}</p>
              ) : (
                <p className="text-xs text-muted-foreground">PNG/JPG/WEBP/GIF/SVG ไม่เกิน 2MB</p>
              )}
              <div className="flex gap-1.5 pt-0.5">
                <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
                  {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />} เลือกไฟล์
                </Button>
                {(logoPreview || vendor.logoUrl) && (
                  <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending} onClick={removeLogo}>
                    <Trash2 className="h-3 w-3" /> ลบ
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="grid min-w-0 gap-3">
            <Field id="f-name" label="ชื่อผู้ให้บริการ" required error={errors.name}>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field id="f-serviceType" label="ประเภทบริการ" hint="ไม่บังคับ">
              <Combobox value={form.serviceType} onChange={(v) => setForm({ ...form, serviceType: v })} options={serviceTypes} placeholder="เลือก/พิมพ์ เช่น เช่าและซ่อมเครื่องพิมพ์" />
            </Field>
            <Field id="f-website" label="เว็บไซต์" hint="ไม่บังคับ">
              <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </Field>
            <Field id="f-taxId" label="เลขผู้เสียภาษี" hint="ไม่บังคับ">
              <Input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
            </Field>
            <Field id="f-address" label="ที่อยู่" hint="ไม่บังคับ">
              <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} rows={2} />
            </Field>
            <Field id="f-remark" label="หมายเหตุ" hint="ไม่บังคับ">
              <Textarea value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} rows={2} />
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
