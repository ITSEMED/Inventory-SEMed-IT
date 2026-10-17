"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { renameVendor, uploadVendorLogo, removeVendorLogo } from "@/lib/actions/vendor";
import { listVendorServiceTypes } from "@/lib/actions/lookups";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import {
  VendorFormFields, EMPTY_VENDOR_FORM, validateVendorForm, validateVendorLogo, type VendorFormState,
} from "./vendor-form-fields";
import type { VendorProfile } from "./vendor-detail-view";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * แก้ไขข้อมูลผู้ให้บริการ — ช่องมาจาก VendorFormFields ชุดเดียวกับไดอะล็อกเพิ่ม (2569-09-23)
 * ไม่มีบล็อกผู้ติดต่อ: VendorContact เป็นแหล่งเดียวของผู้ติดต่อร้าน แก้ที่การ์ด "ผู้ติดต่อ" ในแท็บภาพรวม
 */
export function VendorEditDialog({ vendor, vendors, trigger }: {
  vendor: VendorProfile;
  vendors: { id: number; name: string }[];
  /** ปุ่มเปิดของหน้า (หน้าธีม nx วาดปุ่มเอง) — ไม่ส่ง = ปุ่มมาตรฐาน */
  trigger?: (open: () => void) => React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const initialForm: VendorFormState = {
    ...EMPTY_VENDOR_FORM,
    name: vendor.name, website: vendor.website ?? "",
    taxId: vendor.taxId ?? "", address: vendor.address ?? "", serviceType: vendor.serviceType ?? "",
    remark: vendor.remark ?? "",
  };
  const [form, setForm] = useState(initialForm);
  const [serviceTypes, setServiceTypes] = useState<string[]>([]);
  useEffect(() => {
    if (open) listVendorServiceTypes().then(setServiceTypes).catch(() => {});
  }, [open]);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // ลบโลโก้เดิมสำเร็จแล้ว — ซ่อนทันทีไม่ต้องรอ router.refresh() ส่ง vendor.logoUrl ใหม่ลงมา
  const [existingRemoved, setExistingRemoved] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const isDirty = open && (JSON.stringify(form) !== JSON.stringify(initialForm) || logoFile !== null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function clearLocalLogo() {
    setLogoFile(null);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  }
  function setOpenAndReset(v: boolean) {
    setOpen(v);
    if (v) { setForm(initialForm); setErrors({}); setExistingRemoved(false); }
    else clearLocalLogo();
  }

  function acceptLogo(file: File) {
    const err = validateVendorLogo(file);
    if (err) { setErrors((e) => ({ ...e, logo: err })); return; }
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "logo")));
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }
  function removeLogo() {
    // เพิ่งเลือกไฟล์ใหม่ = แค่ยกเลิกไฟล์นั้น · โลโก้ที่บันทึกอยู่แล้ว = ลบจาก server ทันที (พฤติกรรมเดิม)
    if (logoPreview) { clearLocalLogo(); return; }
    start(async () => { const r = await removeVendorLogo(vendor.id); if (r.ok) { setExistingRemoved(true); router.refresh(); } else toast.error(r.error ?? "ลบโลโก้ไม่สำเร็จ"); });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateVendorForm(form, "edit");
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await renameVendor({
        id: vendor.id, name: form.name, website: form.website, taxId: form.taxId,
        address: form.address, serviceType: form.serviceType, remark: form.remark,
      });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (logoFile) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadVendorLogo(vendor.id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success("บันทึกแล้ว");
      setOpenAndReset(false);
      router.refresh();
    });
  }

  return (
    <>
      {trigger ? trigger(() => setOpenAndReset(true)) : (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpenAndReset(true)}>
          <Pencil className="h-3 w-3" /> แก้ไขข้อมูลผู้ให้บริการ
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpenAndReset); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>แก้ไขข้อมูลผู้ให้บริการ</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <VendorFormFields
              mode="edit"
              form={form}
              setForm={setForm}
              errors={errors}
              logo={{ previewUrl: logoPreview, existingUrl: existingRemoved ? null : vendor.logoUrl, onAccept: acceptLogo, onRemove: removeLogo, busy: pending }}
              serviceTypes={serviceTypes}
              vendors={vendors}
              selfId={vendor.id}
              originalName={vendor.name}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpenAndReset)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
