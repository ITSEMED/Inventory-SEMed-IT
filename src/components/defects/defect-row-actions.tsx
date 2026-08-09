"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { deleteDefectEntry, updateDefectEntry } from "@/lib/actions/defects";

export function DefectRowActions({ id, assetTag, notes, movementDate, movementType }: {
  id: number; assetTag: string; notes: string | null; movementDate: string; movementType: "retire" | "lost";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ notes: notes ?? "", date: movementDate.slice(0, 10), type: movementType });
  const { confirm, dialog: confirmDialog } = useConfirm();

  const save = () => start(async () => {
    const r = await updateDefectEntry({ movementId: id, notes: f.notes || null, movementDate: f.date || null, movementType: f.type });
    if (r.ok) { toast.success("บันทึกแล้ว"); setEdit(false); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ");
  });
  const del = async () => {
    if (!(await confirm({ title: "ลบรายการนี้?", description: `อุปกรณ์ ${assetTag} จะกลับเป็นสถานะ "สำรอง"`, tone: "destructive" }))) return;
    start(async () => { const r = await deleteDefectEntry(id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ"); });
  };

  return (
    <div className="flex items-center gap-1">
      {confirmDialog}
      <Button variant="ghost" size="sm" onClick={() => setEdit(true)} disabled={pending}><Pencil className="h-3.5 w-3.5" /></Button>
      <Button variant="ghost" size="sm" onClick={del} disabled={pending} className="text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>แก้ไขรายการ ({assetTag})</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5"><Label>ประเภท</Label>
              <Select value={f.type} onChange={(e) => setF((s) => ({ ...s, type: e.target.value as "retire" | "lost" }))}>
                <option value="retire">ชำรุด</option><option value="lost">สูญหาย</option>
              </Select></div>
            <div className="grid gap-1.5"><Label>วันที่</Label>
              <Input type="date" value={f.date} onChange={(e) => setF((s) => ({ ...s, date: e.target.value }))} /></div>
            <div className="grid gap-1.5"><Label>สาเหตุ/รายละเอียด</Label>
              <Textarea value={f.notes} onChange={(e) => setF((s) => ({ ...s, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEdit(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={save} loading={pending}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
