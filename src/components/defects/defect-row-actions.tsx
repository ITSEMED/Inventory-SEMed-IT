"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { deleteDefectEntry, updateDefectEntry } from "@/lib/actions/defects";
import { NX_DLG } from "@/styles/nx-fonts";

export function DefectRowActions({ id, assetTag, notes, movementDate, movementType }: {
  id: number; assetTag: string; notes: string | null; movementDate: string; movementType: "retire" | "lost";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ notes: notes ?? "", date: movementDate.slice(0, 10), type: movementType });
  const { confirm, dialog: confirmDialog } = useConfirm();
  const initial = { notes: notes ?? "", date: movementDate.slice(0, 10), type: movementType };
  const isDirty = edit && (f.notes !== initial.notes || f.date !== initial.date || f.type !== initial.type);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await updateDefectEntry({ movementId: id, notes: f.notes || null, movementDate: f.date || null, movementType: f.type });
      if (r.ok) { toast.success("บันทึกแล้ว"); setEdit(false); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ");
    });
  };
  const del = async () => {
    if (!(await confirm({ title: "ลบรายการนี้?", description: `อุปกรณ์ ${assetTag} จะกลับเป็นสถานะ "สำรอง"`, tone: "destructive" }))) return;
    start(async () => { const r = await deleteDefectEntry(id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ"); });
  };

  return (
    <>
      {confirmDialog}
      {/* ปุ่มธีม nx (.nxr-btn) — วางในแถวปุ่มของรายการที่กางออก (.nxdf-more-act ใน defects-view.tsx) */}
      <button type="button" className="nxr-btn" onClick={() => setEdit(true)} disabled={pending}><Pencil aria-hidden="true" />แก้ไขรายการ</button>
      <button type="button" className="nxr-btn del" onClick={del} disabled={pending}><Trash2 aria-hidden="true" />ลบรายการ</button>
      <Dialog open={edit} onOpenChange={(o) => { if (!pending) guardClose(o, setEdit); }}>
        <DialogContent className={`${NX_DLG} max-w-md`}>
          <DialogHeader><DialogTitle>แก้ไขรายการ ({assetTag})</DialogTitle></DialogHeader>
          <form onSubmit={save} className="contents">
            <div className="grid gap-3">
              <Field label="ประเภท">
                <Select value={f.type} onChange={(e) => setF((s) => ({ ...s, type: e.target.value as "retire" | "lost" }))}>
                  <option value="retire">ชำรุด</option><option value="lost">สูญหาย</option>
                </Select>
              </Field>
              <Field label="วันที่">
                <DatePicker value={f.date} onChange={(nv: string) => setF((s) => ({ ...s, date: nv }))} quick="past" />
              </Field>
              <Field label="สาเหตุ/รายละเอียด">
                <Textarea value={f.notes} onChange={(e) => setF((s) => ({ ...s, notes: e.target.value }))} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setEdit)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
