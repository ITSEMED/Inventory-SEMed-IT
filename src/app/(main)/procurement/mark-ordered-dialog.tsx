"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { markOrdered } from "@/lib/actions/procurement-requests";
import { sessionErrorToast } from "@/lib/session-error";

/**
 * บันทึกเลข PO (สั่งซื้อแล้ว) — เรียก markOrdered() (เดิมไม่มี UI เรียกเลย)
 * ต่างจาก dropdown "อัปเดตสถานะ" ที่มีอยู่แล้ว (ตั้ง status="ordered" เฉยๆ ไม่เก็บอะไรเพิ่ม):
 * ตัวนี้เก็บเลข PO/ผู้ขาย/วันที่สั่งไปด้วย — PO ตัวจริงอยู่นอกระบบ ที่นี่เก็บแค่เลขอ้างอิง
 */
export function MarkOrderedDialog({ requestId, requestNo, vendorNames, onClose, onDone }: {
  requestId: number;
  requestNo: string;
  vendorNames: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [poNumber, setPoNumber] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [orderedAt, setOrderedAt] = useState("");
  const [err, setErr] = useState<string | undefined>();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = poNumber !== "" || vendorName !== "" || orderedAt !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!poNumber.trim()) {
      const errs = { poNumber: "กรุณาระบุเลข PO" };
      setErr(errs.poNumber);
      focusFirstError(errs);
      return;
    }
    setErr(undefined);
    start(async () => {
      try {
        const r = await markOrdered(requestId, {
          poNumber: poNumber.trim(),
          vendorName: vendorName.trim() || null,
          orderedAt: orderedAt || null,
        });
        if (!r.success) { toast.error(r.error ?? "บันทึก PO ไม่สำเร็จ"); return; }
        toast.success("บันทึกเลข PO แล้ว");
        onDone();
      } catch { sessionErrorToast(); }
    });
  };

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>บันทึกเลข PO — {requestNo}</DialogTitle>
          <DialogDescription>สั่งของจากร้านแล้ว — บันทึกเลขอ้างอิง PO ไว้ (ตัวใบ PO เก็บนอกระบบ)</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label="เลข PO" required error={err} id="f-poNumber">
              <Input value={poNumber} onChange={(e) => { setPoNumber(e.target.value); if (err) setErr(undefined); }} placeholder="เช่น PO-2569-0123" spellCheck={false} autoCapitalize="off" />
            </Field>
            <Field label="ผู้ขาย/ร้าน">
              <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} />
              <VendorNameHint value={vendorName} options={vendorNames} onPick={setVendorName} />
            </Field>
            <Field label="วันที่สั่งซื้อ" hint="เว้นว่าง = วันนี้">
              <DatePicker value={orderedAt} onChange={setOrderedAt} placeholder="วันที่" />
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
