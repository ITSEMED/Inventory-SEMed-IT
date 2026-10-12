"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { createVendor, uploadVendorLogo } from "@/lib/actions/vendor";
import { listVendorServiceTypes } from "@/lib/actions/lookups";
import {
  VendorFormFields, EMPTY_VENDOR_FORM, validateVendorForm, validateVendorLogo, type VendorFormState,
} from "./vendor-form-fields";

/**
 * เพิ่มผู้ให้บริการ — ใช้ช่องชุดเดียวกับไดอะล็อกแก้ไข (VendorFormFields) + บล็อกผู้ติดต่อหลัก
 * เดิมคือ contracts/vendor-quick-add-dialog.tsx (4 ช่อง ไม่มีโลโก้/กล่องสรุป error) — ยุบรวม 2569-09-23
 * บันทึกเสร็จพาไปหน้าร้านใหม่ทันที (สิ่งที่มักทำต่อคือเพิ่มสัญญา/ผู้ติดต่อคนอื่น ซึ่งทำได้ที่หน้านั้น)
 */
export function VendorCreateDialog({ vendors, trigger }: {
  vendors: { id: number; name: string }[];
  /** ปุ่มเปิดของหน้า (หน้าธีม nx วาดปุ่มเอง) — ไม่ส่ง = ปุ่มมาตรฐาน */
  trigger?: (open: () => void) => React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [form, setForm] = useState<VendorFormState>(EMPTY_VENDOR_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [serviceTypes, setServiceTypes] = useState<string[]>([]);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (open) listVendorServiceTypes().then(setServiceTypes).catch(() => {});
  }, [open]);

  const isDirty = open && (JSON.stringify(form) !== JSON.stringify(EMPTY_VENDOR_FORM) || logoFile !== null);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setForm(EMPTY_VENDOR_FORM);
    setErrors({});
    setLogoFile(null);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  }
  function setOpenAndReset(v: boolean) { setOpen(v); if (!v) reset(); }

  function acceptLogo(file: File) {
    const err = validateVendorLogo(file);
    if (err) { setErrors((e) => ({ ...e, logo: err })); return; }
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "logo")));
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }
  function removeLogo() {
    // ยังไม่มีร้าน = ยังไม่มีอะไรบน server ให้ลบ ล้างแค่ไฟล์ที่เลือกไว้
    setLogoFile(null);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateVendorForm(form, "create");
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await createVendor(form);
      if (!r.ok || !r.id) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (logoFile) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadVendorLogo(r.id, fd);
        if (!up.ok) toast.warning(`เพิ่มร้านแล้ว แต่อัปโหลดโลโก้ไม่สำเร็จ: ${up.error ?? ""}`);
      }
      toast.success(`เพิ่ม “${form.name.trim()}” แล้ว`);
      // ปิด+ล้างฟอร์มก่อนนำทาง ไม่งั้น unsaved-guard จะเด้งถามระหว่างเปลี่ยนหน้า
      setOpenAndReset(false);
      router.push(`/vendors/${r.id}`);
    });
  }

  return (
    <>
      {trigger ? trigger(() => setOpen(true)) : (
        <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> เพิ่มผู้ให้บริการ
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpenAndReset); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>เพิ่มผู้ให้บริการ</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <VendorFormFields
              mode="create"
              form={form}
              setForm={setForm}
              errors={errors}
              logo={{ previewUrl: logoPreview, onAccept: acceptLogo, onRemove: removeLogo, busy: pending }}
              serviceTypes={serviceTypes}
              vendors={vendors}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpenAndReset)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เพิ่ม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
