"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { focusFieldByKey } from "@/lib/focus-first-error";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createVendor } from "@/lib/actions/vendor";

const EMPTY = { name: "", contact: "", phone: "", website: "" };

/** สร้างผู้ให้บริการใหม่แบบสั้น — ฟิลด์ที่เหลือ (คะแนน/อีเมล/เลขผู้เสียภาษี/ที่อยู่/ประเภทบริการ) เติมทีหลังผ่านหน้ารายละเอียด */
export function VendorQuickAddDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [form, setForm] = useState(EMPTY);
  const [nameError, setNameError] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = open && (form.name !== EMPTY.name || form.contact !== EMPTY.contact || form.phone !== EMPTY.phone || form.website !== EMPTY.website);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setNameError("กรุณากรอกชื่อผู้ให้บริการ"); focusFieldByKey("name"); return; }
    setNameError(null);
    start(async () => {
      const r = await createVendor(form);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("เพิ่มผู้ให้บริการแล้ว");
      setOpen(false);
      setForm(EMPTY);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มผู้ให้บริการ
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) setForm(EMPTY); }); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มผู้ให้บริการ</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <Field id="f-name" label="ชื่อผู้ให้บริการ" required error={nameError ?? undefined}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น บริษัท ปริ้นเตอร์ แคร์ จำกัด" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="ผู้ติดต่อ" hint="ไม่บังคับ"><Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
                <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              </div>
              <Field label="เว็บไซต์" hint="ไม่บังคับ"><Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" /></Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) setForm(EMPTY); })} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เพิ่ม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
