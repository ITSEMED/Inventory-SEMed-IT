"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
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

  // หน้าร้านเป็นธีม nx (แบบ A "แฟ้มร้าน") — ส่วนนี้อยู่ในนามบัตรทางซ้าย คลาส nxvp-/nxvd- อยู่ใน nx-vendor-detail.css / nx-vendors.css
  return (
    <section className="nxvd-sec">
      <div className="nxvp-sech">
        <h3>ผู้ติดต่อ{contacts.length ? ` · ${contacts.length} คน` : ""}</h3>
        <button type="button" className="nxvd-btn sm" onClick={openAdd}>เพิ่มผู้ติดต่อ</button>
      </div>

      {contacts.length === 0 && (
        <p className="nxvp-none">ยังไม่มีผู้ติดต่อ เพิ่มคนที่ต้องโทรหาเวลาของเสียหรือต้องเคลม คนแรกจะเป็นผู้ติดต่อหลัก</p>
      )}

      {contacts.map((c) => (
        <div key={c.id} className="nxvp-ct">
          <div className="nxvp-cth">
            <div style={{ minWidth: 0 }}>
              <b>{c.name}{c.isPrimary && <> <span className="nxvd-tag" style={{ "--c": "var(--nx-info)" } as React.CSSProperties}>ผู้ติดต่อหลัก</span></>}</b>
              {c.role && <small>{c.role}</small>}
            </div>
            <ContactMenu label={`จัดการผู้ติดต่อ ${c.name}`}>
              {!c.isPrimary && <button type="button" onClick={() => makePrimary(c)} disabled={pending}>ตั้งเป็นผู้ติดต่อหลัก</button>}
              <button type="button" onClick={() => openEdit(c)} disabled={pending}>แก้ไข</button>
              <button type="button" className="danger" onClick={() => remove(c)} disabled={pending}>ลบผู้ติดต่อ</button>
            </ContactMenu>
          </div>
          {(c.phone || c.email || c.line) && (
            <div className="nxvp-chan">
              {c.phone && (
                <a className={`nxvd-btn sm${c.isPrimary ? " solid" : ""}`} href={`tel:${c.phone}`}>
                  <span className="lbl" style={c.isPrimary ? { color: "inherit" } : undefined}>โทร</span><span>{c.phone}</span>
                </a>
              )}
              {c.email && (
                <a className="nxvd-btn sm" href={`mailto:${c.email}`} aria-label={`ส่งอีเมลถึง ${c.name}`}>
                  <span className="lbl">อีเมล</span><span>{c.email}</span>
                </a>
              )}
              {c.line && (
                <span className="nxvd-btn sm" style={{ cursor: "default" }} title={`LINE: ${c.line}`}>
                  <span className="lbl">LINE</span><span>{c.line}</span>
                </span>
              )}
            </div>
          )}
        </div>
      ))}

      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) setEdit(null); }); }}>
        <DialogContent className={NX_DIALOG}>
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
    </section>
  );
}

/** เมนู "⋯" ของผู้ติดต่อ — <details> ปิดเองเมื่อกดนอกเมนู กดรายการ หรือกด Esc */
function ContactMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function onPointer(e: PointerEvent) { const el = ref.current; if (el?.open && !el.contains(e.target as Node)) el.open = false; }
    function onKey(e: KeyboardEvent) { const el = ref.current; if (e.key === "Escape" && el?.open) { el.open = false; el.querySelector("summary")?.focus(); } }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <details className="nxvd-pop" ref={ref}>
      <summary className="nxvd-more" aria-label={label}>⋯</summary>
      <div className="nxvd-menu" onClick={(e) => { if ((e.target as HTMLElement).closest("button") && ref.current) ref.current.open = false; }}>{children}</div>
    </details>
  );
}
