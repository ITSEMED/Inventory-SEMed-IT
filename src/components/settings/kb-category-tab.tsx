"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createKbCategory, renameKbCategory, deleteKbCategory } from "@/lib/actions/kb-category";

export type KbCategoryRow = { id: number; name: string; code: string | null; articleCount: number };

const EMPTY = { name: "", code: "" };

/** จัดการหมวดคลังความรู้ — เฉพาะ admin เห็น (เช็ค gate ที่ settings-client.tsx) */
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
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">จัดการหมวดคลังความรู้ (KEDB) — เพิ่ม แก้ไข หรือลบ (ลบไม่ได้ถ้ายังมีบทความผูกอยู่)</p>
        <Button size="sm" className="shrink-0 gap-1" onClick={openAdd}><Plus className="h-4 w-4" /> เพิ่มหมวด</Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อหมวด / รหัส…" className="max-w-xs" />

      <Card className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {filtered.length === 0 && (
              <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">ไม่พบหมวดที่ตรงกับคำค้น</td></tr>
            )}
            {filtered.map((c) => (
              <tr key={c.id} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                <td className="px-4 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-foreground">{c.name}</span>
                    {c.code && <span className="rounded-md border border-border px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">{c.code}</span>}
                    <span className="text-2xs text-muted-foreground">{c.articleCount > 0 ? `ผูกอยู่ ${c.articleCount} บทความ` : "ยังไม่มีบทความ"}</span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(c)}><Pencil className="h-3 w-3" /> แก้ไข</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive" onClick={() => setDel(c)}><Trash2 className="h-3 w-3" /> ลบ</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseForm(o, (v) => !v && closeForm()); }}>
        <DialogContent>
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
        <DialogContent>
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
