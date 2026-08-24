"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { updateDisposal } from "@/lib/actions/assets";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import type { WipeMethod } from "@prisma/client";

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["clear", "purge", "destroy"];

/** แก้ไขบันทึกการปลดระวาง — เดิมกรอกได้แค่ตอนปลดระวางครั้งแรก แก้ทีหลังไม่ได้เลย */
export function DisposalRowActions({ id, wipeMethod, destination, verifiedByEmail, notes }: {
  id: number; wipeMethod: WipeMethod; destination: string | null; verifiedByEmail: string | null; notes: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    wipeMethod, destination: destination ?? "", verifiedByEmail: verifiedByEmail ?? "", notes: notes ?? "",
  });

  const isDirty = open && (
    f.wipeMethod !== wipeMethod ||
    f.destination !== (destination ?? "") ||
    f.verifiedByEmail !== (verifiedByEmail ?? "") ||
    f.notes !== (notes ?? "")
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  const save = (e: React.FormEvent) => { e.preventDefault(); start(async () => {
    const r = await updateDisposal({
      id, wipeMethod: f.wipeMethod, destination: f.destination || null,
      verifiedByEmail: f.verifiedByEmail || null, notes: f.notes || null,
    });
    if (r.ok) { toast.success("บันทึกแล้ว"); setOpen(false); router.refresh(); } else toast.error(r.error ?? "ไม่สำเร็จ");
  }); };

  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)} aria-label="แก้ไขบันทึกการปลดระวาง"
        className="rounded p-1.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>แก้ไขบันทึกการปลดระวาง</DialogTitle></DialogHeader>
          <form onSubmit={save} className="contents">
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label>วิธีล้างข้อมูล</Label>
                <Select value={f.wipeMethod} onChange={(e) => setF((s) => ({ ...s, wipeMethod: e.target.value as WipeMethod }))}>
                  {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>ปลายทาง</Label>
                <Input value={f.destination} onChange={(e) => setF((s) => ({ ...s, destination: e.target.value }))} placeholder="เช่น บริษัทรับซื้อซาก ABC, เก็บคลัง IT" />
              </div>
              <div className="grid gap-1.5">
                <Label>ผู้ตรวจสอบ</Label>
                <Input value={f.verifiedByEmail} onChange={(e) => setF((s) => ({ ...s, verifiedByEmail: e.target.value }))} placeholder="ชื่อ/อีเมลผู้ยืนยันว่าล้างข้อมูลแล้วจริง" />
              </div>
              <div className="grid gap-1.5">
                <Label>หมายเหตุ</Label>
                <Textarea value={f.notes} onChange={(e) => setF((s) => ({ ...s, notes: e.target.value }))} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
