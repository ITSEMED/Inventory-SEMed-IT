"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { createVendor } from "@/lib/actions/masterdata";

const EMPTY = { name: "", contact: "", phone: "", website: "" };

/** สร้างผู้ให้บริการใหม่แบบสั้น — ฟิลด์ที่เหลือ (คะแนน/อีเมล/เลขผู้เสียภาษี/ที่อยู่/ประเภทบริการ) เติมทีหลังผ่านหน้ารายละเอียด */
export function VendorQuickAddDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [form, setForm] = useState(EMPTY);

  function submit() {
    if (!form.name.trim()) { toast.error("กรุณากรอกชื่อผู้ให้บริการ"); return; }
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
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setForm(EMPTY); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มผู้ให้บริการ</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Field label="ชื่อผู้ให้บริการ"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น บริษัท ปริ้นเตอร์ แคร์ จำกัด" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ผู้ติดต่อ" hint="ไม่บังคับ"><Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
              <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            </div>
            <Field label="เว็บไซต์" hint="ไม่บังคับ"><Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending}>เพิ่ม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
