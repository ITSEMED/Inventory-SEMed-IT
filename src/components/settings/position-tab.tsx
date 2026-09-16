"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Merge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createPosition, renamePosition, deletePosition, mergePosition } from "@/lib/actions/position";

export type PositionRow = { id: number; name: string; usageCount: number };

/** จัดการรายการตำแหน่งงาน (master list) — จำกัดตัวเลือกใน dropdown ตำแหน่งของฟอร์มพนักงาน/ผู้ใช้ */
export function PositionTab({ positions }: { positions: PositionRow[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<PositionRow | null>(null);
  const [del, setDel] = useState<PositionRow | null>(null);
  const [from, setFrom] = useState<PositionRow | null>(null);
  const [toId, setToId] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();

  const filtered = positions.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  const openAdd = () => { setName(""); setAdding(true); };
  const openEdit = (p: PositionRow) => { setName(p.name); setEdit(p); };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const isFormDirty = (adding || !!edit) && name !== (edit?.name ?? "");
  const guardFormClose = useUnsavedChangesGuard(isFormDirty, confirm);

  const isMergeDirty = !!from && toId !== "";
  const guardMergeClose = useUnsavedChangesGuard(isMergeDirty, confirm);

  function submitForm(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = edit ? await renamePosition({ id: edit.id, name }) : await createPosition({ name });
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มตำแหน่งแล้ว"); closeForm(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function submitMerge(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await mergePosition({ fromId: from!.id, toId: Number(toId) });
      if (r.ok) { toast.success("รวมเรียบร้อย"); setFrom(null); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          จัดการตำแหน่งงาน — เพิ่ม แก้ไข ลบ หรือรวมตำแหน่งที่สะกดต่างกัน ฟอร์มพนักงาน/ผู้ใช้จะเลือกได้เฉพาะรายการที่มีที่นี่
        </p>
        <Button size="sm" className="shrink-0 gap-1" onClick={openAdd}><Plus className="h-4 w-4" /> เพิ่มตำแหน่ง</Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา..." className="max-w-xs" />

      <Card className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {filtered.length === 0 && (
              <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">ไม่พบตำแหน่งที่ตรงกับคำค้น</td></tr>
            )}
            {filtered.map((p) => (
              <tr key={p.id} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                <td className="px-4 py-2 text-xs">
                  {p.name}
                  <span className="ml-2 text-2xs text-muted-foreground">{p.usageCount > 0 ? `ใช้อยู่ ${p.usageCount} คน` : "ยังไม่มีใครใช้"}</span>
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(p)}><Pencil className="h-3 w-3" /> แก้ไข</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => { setFrom(p); setToId(""); }}><Merge className="h-3 w-3" /> รวม</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive" onClick={() => setDel(p)}><Trash2 className="h-3 w-3" /> ลบ</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardFormClose(o, (v) => !v && closeForm()); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit ? `แก้ไขตำแหน่ง "${edit.name}"` : "เพิ่มตำแหน่งใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submitForm} className="contents">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">ชื่อตำแหน่ง</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น เจ้าหน้าที่สารสนเทศ" />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardFormClose(false, (v) => !v && closeForm())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending || !name.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>ลบตำแหน่ง &quot;{del?.name}&quot;?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && del.usageCount > 0
              ? `ตำแหน่งนี้มี ${del.usageCount} คนใช้อยู่ — ต้องรวมเข้ากับตำแหน่งอื่นก่อนจึงจะลบได้`
              : "การลบนี้ย้อนกลับไม่ได้"}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || (del?.usageCount ?? 0) > 0} onClick={() => start(async () => {
              const r = await deletePosition(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รวมตำแหน่งซ้ำ */}
      <Dialog open={!!from} onOpenChange={(o) => { if (!pending) guardMergeClose(o, (v) => !v && setFrom(null)); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>รวม &quot;{from?.name}&quot; เข้ากับ</DialogTitle></DialogHeader>
          <form onSubmit={submitMerge} className="contents">
            <Select value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">— เลือกปลายทาง —</option>
              {positions.filter((p) => p.id !== from?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <p className="text-xs text-muted-foreground">&quot;{from?.name}&quot; จะถูกลบ และทุกคนที่ใช้ตำแหน่งนี้จะย้ายไปใช้ตำแหน่งปลายทาง</p>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardMergeClose(false, (v) => !v && setFrom(null))} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="destructive" disabled={pending || !toId}>ยืนยันรวม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
