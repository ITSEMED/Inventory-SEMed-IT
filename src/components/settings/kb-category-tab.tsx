"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createKbCategory, renameKbCategory, deleteKbCategory } from "@/lib/actions/kb-category";
import { NX_DLG } from "@/styles/nx-fonts";

export type KbCategoryRow = { id: number; name: string; code: string | null; articleCount: number };

const EMPTY = { name: "", code: "" };

/** จัดการหมวดคลังความรู้ — เฉพาะ admin เห็น (เช็ค gate ที่ settings-client.tsx) · ธีม nx (nxset-) วาดใต้ .nasx ของหน้าตั้งค่า */
export function KbCategoryTab({ categories }: { categories: KbCategoryRow[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<KbCategoryRow | null>(null);
  const [del, setDel] = useState<KbCategoryRow | null>(null);

  const filtered = categories.filter((c) =>
    [c.name, c.code].some((f) => (f ?? "").toLowerCase().includes(q.toLowerCase()))
  );

  const openAdd = () => { setForm(EMPTY); setAdding(true); };
  const openEdit = (c: KbCategoryRow) => { setForm({ name: c.name, code: c.code ?? "" }); setEdit(c); };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const formInitial = edit ? { name: edit.name, code: edit.code ?? "" } : EMPTY;
  const isDirty = (adding || !!edit) && (form.name !== formInitial.name || form.code !== formInitial.code);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardCloseForm = useUnsavedChangesGuard(isDirty, confirm);

  function submitForm(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;
    start(async () => {
      const r = edit
        ? await renameKbCategory({ id: edit.id, ...form })
        : await createKbCategory(form);
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มแล้ว"); closeForm(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="nxset-main">
      <div className="nxset-head">
        <div className="nxset-sum">
          <span className="nxset-chip"><b>{categories.length}</b>หมวดทั้งหมด</span>
          <span className="nxset-chip"><b>{categories.filter((c) => c.articleCount === 0).length}</b>ยังไม่มีบทความ</span>
        </div>
        <div className="nxset-acts">
          <button type="button" className="nxr-btn pri" onClick={openAdd}><Plus aria-hidden="true" />เพิ่มหมวด</button>
        </div>
      </div>
      <div className="nxset-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อหมวดหรือรหัส" aria-label="ค้นหาชื่อหมวดหรือรหัส" />
        </label>
      </div>
      <p className="nxset-note">หมวดของคลังความรู้ (KEDB) · ลบไม่ได้ถ้ายังมีบทความผูกอยู่</p>

      {filtered.length > 0 ? (
        <section className="nx-card nx-still nxset-list">
          {filtered.map((c) => (
            <div key={c.id} className="nxset-irow">
              <div className="nxset-who">
                <b>{c.name}</b>
                <small>{[c.code ? `รหัส ${c.code}` : null, c.articleCount > 0 ? `ผูกอยู่ ${c.articleCount} บทความ` : "ยังไม่มีบทความ"].filter(Boolean).join(" · ")}</small>
              </div>
              <div className="nxset-ra">
                <button type="button" className="nxset-ic" aria-label={`แก้ไข ${c.name}`} title="แก้ไข" onClick={() => openEdit(c)}><Pencil aria-hidden="true" /></button>
                <button type="button" className="nxset-ic dng" aria-label={`ลบ ${c.name}`} title="ลบ" onClick={() => setDel(c)}><Trash2 aria-hidden="true" /></button>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section className="nx-card nx-still"><p className="nxset-empty">ไม่พบหมวดที่ตรงกับคำค้น</p></section>
      )}

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseForm(o, (v) => !v && closeForm()); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>{edit ? `แก้ไข "${edit.name}"` : "เพิ่มหมวดคลังความรู้"}</DialogTitle></DialogHeader>
          <form onSubmit={submitForm} className="contents">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">ชื่อหมวด *</label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น วิธีใช้งานทั่วไป" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">รหัส (ไม่บังคับ)</label>
                <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="ใช้ทำลิงก์ QR ต่อหมวด เช่น GEN" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardCloseForm(false, (v) => !v && closeForm())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending || !form.name.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>ลบ &quot;{del?.name}&quot;?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && del.articleCount > 0
              ? `หมวดนี้ยังผูกอยู่กับ ${del.articleCount} บทความ — ลบไม่ได้ ย้ายบทความไปหมวดอื่นก่อน`
              : "การลบนี้ย้อนกลับไม่ได้"}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || (del?.articleCount ?? 0) > 0} onClick={() => start(async () => {
              const r = await deleteKbCategory(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
