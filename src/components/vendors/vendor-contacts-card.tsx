"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Contact, Phone, Mail, Plus, Pencil, Trash2, Star } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { addVendorContact, updateVendorContact, deleteVendorContact, setPrimaryContact } from "@/lib/actions/vendor";

export type VendorContactRow = {
  id: number; name: string; role: string | null; phone: string | null; email: string | null; line: string | null; isPrimary: boolean;
};

const EMPTY = { name: "", role: "", phone: "", email: "", line: "" };

export function VendorContactsCard({ vendorId, contacts }: { vendorId: number; contacts: VendorContactRow[] }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<VendorContactRow | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [nameError, setNameError] = useState("");

  function openAdd() { setForm(EMPTY); setEdit(null); setNameError(""); setOpen(true); }
  function openEdit(c: VendorContactRow) {
    setForm({ name: c.name, role: c.role ?? "", phone: c.phone ?? "", email: c.email ?? "", line: c.line ?? "" });
    setEdit(c);
    setNameError("");
    setOpen(true);
  }

  const isDirty = open && (
    form.name !== (edit?.name ?? EMPTY.name) ||
    form.role !== (edit?.role ?? EMPTY.role) ||
    form.phone !== (edit?.phone ?? EMPTY.phone) ||
    form.email !== (edit?.email ?? EMPTY.email) ||
    form.line !== (edit?.line ?? EMPTY.line)
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) { setNameError("กรุณาระบุชื่อผู้ติดต่อ"); return; }
    setNameError("");
    start(async () => {
      const r = edit
        ? await updateVendorContact({ id: edit.id, ...form })
        : await addVendorContact({ vendorId, ...form, isPrimary: contacts.length === 0 });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(edit ? "บันทึกแล้ว" : "เพิ่มผู้ติดต่อแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  async function remove(c: VendorContactRow) {
    const ok = await confirm({
      title: "ลบผู้ติดต่อ?",
      description: `ลบ “${c.name}” ออกจากรายชื่อผู้ติดต่อของร้านนี้ — ย้อนกลับไม่ได้`,
      confirmLabel: "ลบผู้ติดต่อ",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteVendorContact(c.id);
      if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบแล้ว");
      router.refresh();
    });
  }

  function makePrimary(c: VendorContactRow) {
    start(async () => {
      const r = await setPrimaryContact(c.id);
      if (!r.ok) { toast.error(r.error ?? "ตั้งไม่สำเร็จ"); return; }
      toast.success(`ตั้ง “${c.name}” เป็นผู้ติดต่อหลักแล้ว`);
      router.refresh();
    });
  }

  return (
    <SectionCard
      title="ผู้ติดต่อ"
      icon={<Contact className="h-4 w-4 text-muted-foreground" />}
      actions={
        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={openAdd}>
          <Plus className="h-3 w-3" /> เพิ่ม
        </Button>
      }
      contentClassName="space-y-2"
    >
      {contacts.length === 0 && (
        <EmptyState
          icon={<Contact className="h-8 w-8" />}
          title="ยังไม่มีผู้ติดต่อ"
          description="เพิ่มคนที่ต้องโทรหาเวลาของเสีย/ต้องเคลม — คนแรกจะเป็นผู้ติดต่อหลักอัตโนมัติ"
        />
      )}

      {contacts.map((c) => (
        <div key={c.id} className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-foreground">{c.name}</span>
                {c.isPrimary && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-2xs font-semibold text-primary">
                    <Star className="h-2.5 w-2.5" /> ผู้ติดต่อหลัก
                  </span>
                )}
              </div>
              {c.role && <p className="mt-0.5 truncate text-xs text-muted-foreground">{c.role}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {!c.isPrimary && (
                <button
                  type="button" onClick={() => makePrimary(c)} disabled={pending}
                  aria-label={`ตั้ง ${c.name} เป็นผู้ติดต่อหลัก`} title="ตั้งเป็นผู้ติดต่อหลัก"
                  className="flex h-11 w-11 items-center md:h-8 md:w-8 justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40"
                >
                  <Star className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button" onClick={() => openEdit(c)} disabled={pending}
                aria-label={`แก้ไขผู้ติดต่อ ${c.name}`} title="แก้ไข"
                className="flex h-11 w-11 items-center md:h-8 md:w-8 justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button" onClick={() => remove(c)} disabled={pending}
                aria-label={`ลบผู้ติดต่อ ${c.name}`} title="ลบ"
                className="flex h-11 w-11 items-center md:h-8 md:w-8 justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {(c.phone || c.email || c.line) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {c.phone && (
                <a
                  href={`tel:${c.phone}`}
                  className="inline-flex min-h-11 md:min-h-[32px] items-center gap-1.5 rounded-lg border border-border bg-background/50 px-2.5 text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Phone className="h-3 w-3" /> {c.phone}
                </a>
              )}
              {c.email && (
                <a
                  href={`mailto:${c.email}`}
                  aria-label={`ส่งอีเมลถึง ${c.name}`}
                  className="inline-flex min-h-11 md:min-h-[32px] max-w-full items-center gap-1.5 rounded-lg border border-border bg-background/50 px-2.5 text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Mail className="h-3 w-3 shrink-0" /> <span className="min-w-0 truncate">{c.email}</span>
                </a>
              )}
              {c.line && (
                // LINE ไม่มีไอคอนใน lucide — ใช้ตัวอักษรแทน (ห้ามดึงฟอนต์ไอคอนชุดที่สองเข้ามาเพื่อโลโก้เดียว)
                <span
                  title={`LINE: ${c.line}`}
                  className="inline-flex min-h-11 md:min-h-[32px] max-w-full items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-2.5 text-xs font-semibold text-primary"
                >
                  LINE <span className="min-w-0 truncate font-normal text-foreground">{c.line}</span>
                </span>
              )}
            </div>
          )}
        </div>
      ))}

      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) setEdit(null); }); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit ? `แก้ไข “${edit.name}”` : "เพิ่มผู้ติดต่อ"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <Field label="ชื่อผู้ติดต่อ" required error={nameError}>
                <Input value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); if (nameError) setNameError(""); }} placeholder="เช่น คุณสมชาย" />
              </Field>
              <Field label="ฝ่าย/หน้าที่" hint="ไม่บังคับ — เช่น ฝ่ายขาย, ช่างเทคนิค, เคลมประกัน">
                <Input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="เบอร์โทร" hint="ไม่บังคับ">
                  <Input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </Field>
                <Field label="LINE" hint="ไม่บังคับ">
                  <Input value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} placeholder="LINE ID / ชื่อ OA" />
                </Field>
              </div>
              <Field label="อีเมล" hint="ไม่บังคับ">
                <Input type="email" autoComplete="email" spellCheck={false} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) setEdit(null); })} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </SectionCard>
  );
}
