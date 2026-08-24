"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { returnStock } from "@/lib/actions/stock";

/**
 * Dialog "คืนของ" — พนักงานคืนของที่เบิกไปแล้วแต่ไม่ได้ใช้ กลับเข้าคลัง
 * แยกออกมาจาก StockRowActions ให้ควบคุมเปิด/ปิดจากภายนอกได้ เหมือน ReceiveStockDialog
 */
export function ReturnStockDialog({ open, onOpenChange, stockItemId, unit, onHand, onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  stockItemId: number; unit: string; onHand: number;
  onSuccess?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [note, setNote] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();

  function reset() {
    setQty(""); setEmp(null); setNote("");
  }

  const isDirty = open && (qty !== "" || emp !== null || note !== "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await returnStock({
        stockItemId, quantity: Number(qty), employeeId: emp?.id ?? null, note: note || null,
      });
      if (res.ok) {
        toast.success("บันทึกการคืนของเรียบร้อย");
        reset();
        onOpenChange(false);
        onSuccess?.();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { if (!v) reset(); onOpenChange(v); }); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>คืนของเข้าคลัง</DialogTitle>
          <DialogDescription>คงเหลือปัจจุบัน {onHand} {unit}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label={`จำนวนที่คืน (${unit})`}>
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label="ผู้คืน (ไม่บังคับ)">
              <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} placeholder="เลือกผู้คืน..." />
            </Field>
            <Field label="หมายเหตุ">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { if (!v) reset(); onOpenChange(v); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending} disabled={!qty || Number(qty) <= 0}>ยืนยันคืนของ</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
