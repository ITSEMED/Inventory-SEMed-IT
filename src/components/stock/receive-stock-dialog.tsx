"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { receiveStock } from "@/lib/actions/stock";
import { useRouter } from "next/navigation";
import { notifyWaitingRequests } from "./waiting-requests-toast";

/**
 * Dialog "รับเข้า" — แยกออกมาจาก StockRowActions ให้ควบคุมเปิด/ปิดจากภายนอกได้
 * ใช้ทั้งจากปุ่มต่อแถวในตาราง และจากแถบ "ต้องเติมสต็อก"
 */
export function ReceiveStockDialog({ open, onOpenChange, stockItemId, unit, onHand, vendorNames = [], onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  stockItemId: number; unit: string; onHand: number; vendorNames?: string[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [note, setNote] = useState("");
  const [receiveVendor, setReceiveVendor] = useState("");
  const [receiveUnitPrice, setReceiveUnitPrice] = useState("");
  const [receiveWarrantyEnd, setReceiveWarrantyEnd] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function reset() {
    setQty(""); setDocumentNo(""); setNote(""); setReceiveVendor(""); setReceiveUnitPrice(""); setReceiveWarrantyEnd(""); setErrors({});
  }

  const isDirty = open && (qty !== "" || documentNo !== "" || note !== "" || receiveVendor !== "" || receiveUnitPrice !== "" || receiveWarrantyEnd !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!qty || Number(qty) <= 0) errs.qty = "กรุณาระบุจำนวนที่รับเข้ามากกว่า 0";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const res = await receiveStock({
        stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
        vendorName: receiveVendor || null,
        unitPrice: receiveUnitPrice ? Number(receiveUnitPrice) : null,
        warrantyEnd: receiveWarrantyEnd || null,
      });
      if (res.ok) {
        toast.success("รับของเข้าคลังเรียบร้อย");
        notifyWaitingRequests(res.waitingRequests, (href) => router.push(href));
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
    <Dialog open={open} onOpenChange={(o) => { if (pending) return; guardClose(o, (v) => { if (!v) reset(); onOpenChange(v); }); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>รับของเข้าคลัง</DialogTitle>
          <DialogDescription>คงเหลือปัจจุบัน {onHand} {unit}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <div className="grid grid-cols-2 gap-3">
            <Field label={`จำนวนที่รับเข้า (${unit})`} required error={errors.qty} id="f-qty">
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label="ร้านที่ซื้อ (ประวัติการซื้อ)">
              <Combobox value={receiveVendor} onChange={setReceiveVendor} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
              <VendorNameHint value={receiveVendor} options={vendorNames} onPick={setReceiveVendor} />
            </Field>
          </div>
          <Field label="ราคา/หน่วย (ไม่บังคับ — เว้นว่างถ้าราคาเท่าเดิม)">
            <Input type="number" min={0} value={receiveUnitPrice} onChange={(e) => setReceiveUnitPrice(e.target.value)} placeholder="เช่น 90" />
          </Field>
          <Field label="วันหมดประกัน (ไม่บังคับ)">
            <DatePicker value={receiveWarrantyEnd} onChange={setReceiveWarrantyEnd} placeholder="วันหมดประกันของล็อตนี้" />
          </Field>
          <Field label="เลขที่เอกสาร">
            <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
          </Field>
          <Field label="หมายเหตุ">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { if (!v) reset(); onOpenChange(v); })} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>ยืนยันรับเข้า</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
