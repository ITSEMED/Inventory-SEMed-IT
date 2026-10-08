"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { returnStock } from "@/lib/actions/stock";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import { QtyStepper, StockMath, StockPlate, type StockPlateInfo } from "./stock-dialog-parts";

/**
 * Dialog "คืนของ" — พนักงานคืนของที่เบิกไปแล้วแต่ไม่ได้ใช้ กลับเข้าคลัง
 * แยกออกมาจาก StockRowActions ให้ควบคุมเปิด/ปิดจากภายนอกได้ เหมือน ReceiveStockDialog
 */
export function ReturnStockDialog({ open, onOpenChange, stockItemId, unit, onHand, info, onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  stockItemId: number; unit: string; onHand: number;
  /** ข้อมูลของรายการ — ป้ายหัวหน้าต่าง */
  info?: StockPlateInfo;
  onSuccess?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [note, setNote] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const [noteOpen, setNoteOpen] = useState(false);
  const qtyNum = qty !== "" && Number.isInteger(Number(qty)) && Number(qty) > 0 ? Number(qty) : null;

  function reset() {
    setQty(""); setEmp(null); setNote(""); setErrors({}); setNoteOpen(false);
  }

  const isDirty = open && (qty !== "" || emp !== null || note !== "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!qty || Number(qty) <= 0) errs.qty = "กรุณาระบุจำนวนที่คืนมากกว่า 0";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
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
      <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[520px]")}>
        <DialogHeader>
          <DialogTitle>คืนของเข้าคลัง</DialogTitle>
          <DialogDescription>ของที่เบิกไปแล้วเอากลับมาคืน — ของซื้อใหม่ให้ใช้ “รับเข้า”</DialogDescription>
        </DialogHeader>
        <StockPlate info={info} onHand={onHand} unit={unit} />
        <form onSubmit={submit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <section className="nxpw-sec">
            <Field label="จำนวนที่คืน" required error={errors.qty} id="f-qty">
              <div className="nxqd-qty">
                <QtyStepper value={qty} onChange={setQty} min={1} label="จำนวนที่คืน" />
                <span>{unit}</span>
              </div>
            </Field>
            <Field label="ผู้คืน" hint="เว้นว่างได้">
              <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} placeholder="เลือกผู้คืน..." />
            </Field>
          </section>
          {noteOpen || note ? (
            <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} autoFocus={noteOpen && !note} /></Field>
          ) : (
            <button type="button" className="nxpw-more" onClick={() => setNoteOpen(true)}><Plus className="nxpw-ico" aria-hidden /> เพิ่มหมายเหตุ</button>
          )}
          <StockMath from={onHand} to={qtyNum == null ? null : onHand + qtyNum} />
          <div className="nxpw-foot">
            <div className="nxpw-out">
              <span>คืนเข้าคลัง <b className={qtyNum == null ? "no" : undefined}>{qtyNum == null ? "ยังไม่ได้กรอกจำนวน" : `${qtyNum.toLocaleString()} ${unit}`}</b></span>
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, (v) => { if (!v) reset(); onOpenChange(v); })} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>ยืนยันคืน{qtyNum != null ? ` ${qtyNum.toLocaleString()} ${unit}` : ""}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
