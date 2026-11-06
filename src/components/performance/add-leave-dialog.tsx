"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { todayISOInThailand } from "@/lib/utils";
import { useId, useState } from "react";
import type { LeaveType } from "@prisma/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { LEAVE_LABELS, LEAVE_TYPES } from "@/lib/performance/constants";
import { NX_DLG } from "@/styles/nx-fonts";

export function AddLeaveDialog({
  open,
  onOpenChange,
  defaultType,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultType: LeaveType;
  onSubmit: (input: { type: LeaveType; date: string; days: number; planned: boolean; note: string }) => Promise<boolean>;
}) {
  const id = useId();
  const initialDate = todayISOInThailand();
  const [type, setType] = useState<LeaveType>(defaultType);
  const [date, setDate] = useState(initialDate);
  const [days, setDays] = useState(1);
  const [planned, setPlanned] = useState(true);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = () => { setType(defaultType); setDate(todayISOInThailand()); setDays(1); setPlanned(true); setNote(""); };

  const isDirty = open && (type !== defaultType || date !== initialDate || days !== 1 || !planned || note !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => { if (saving) return; guardClose(o, (v) => { onOpenChange(v); if (!v) reset(); }); }}>
      <DialogContent className={NX_DLG}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            const ok = await onSubmit({ type, date, days, planned, note: note.trim() });
            setSaving(false);
            if (ok) { onOpenChange(false); reset(); }
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>บันทึกการลา</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-type`}>ประเภท</Label>
              <Select id={`${id}-type`} value={type} onChange={(e) => setType(e.target.value as LeaveType)}>
                {LEAVE_TYPES.map((t) => <option key={t} value={t}>{LEAVE_LABELS[t]}</option>)}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-date`}>วันที่</Label>
              <DatePicker id={`${id}-date`} value={date} onChange={(nv: string) => setDate(nv)} quick="future" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-days`}>จำนวนวัน</Label>
              <Input id={`${id}-days`} type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-planned`}>การแจ้งล่วงหน้า</Label>
              <Select id={`${id}-planned`} value={planned ? "1" : "0"} onChange={(e) => setPlanned(e.target.value === "1")}>
                <option value="1">แจ้งล่วงหน้า</option>
                <option value="0">ไม่แจ้งล่วงหน้า (ลาฉุกเฉิน)</option>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-note`}>หมายเหตุ</Label>
              <Textarea id={`${id}-note`} placeholder="ไม่บังคับ…" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => guardClose(false, (v) => { onOpenChange(v); if (!v) reset(); })}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
