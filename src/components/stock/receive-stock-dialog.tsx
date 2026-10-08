"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { getWaitingRequests, receiveStock } from "@/lib/actions/stock";
import { useRouter } from "next/navigation";
import { notifyWaitingRequests } from "./waiting-requests-toast";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import { QtyStepper, StockMath, StockPlate, type StockPlateInfo } from "./stock-dialog-parts";

/**
 * Dialog "รับเข้า" — แยกออกมาจาก StockRowActions ให้ควบคุมเปิด/ปิดจากภายนอกได้
 * ใช้ทั้งจากปุ่มต่อแถวในตาราง และจากแถบ "ต้องเติมสต็อก"
 */
export function ReceiveStockDialog({ open, onOpenChange, stockItemId, unit, onHand, vendorNames = [], info, onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  stockItemId: number; unit: string; onHand: number; vendorNames?: string[];
  /** ข้อมูลของรายการ — ป้ายหัวหน้าต่าง และราคาล่าสุดใต้ช่องราคา */
  info?: StockPlateInfo;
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
  const [moreOpen, setMoreOpen] = useState(false);
  // คำขอเบิกที่รอของชิ้นนี้ — ถามตอนเปิดหน้าต่าง ถามไม่ได้ก็ไม่แสดง (หลังรับเข้ายังมีข้อความเตือนตามเดิม)
  const [waiting, setWaiting] = useState<{ requests: number; qty: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    let active = true;
    getWaitingRequests(stockItemId)
      .then((rows) => { if (active) setWaiting(rows.length ? { requests: new Set(rows.map((r) => r.requestNo)).size, qty: rows.reduce((n, r) => n + r.qty, 0) } : null); })
      .catch(() => { if (active) setWaiting(null); });
    return () => { active = false; };
  }, [open, stockItemId]);
  const qtyNum = qty !== "" && Number.isInteger(Number(qty)) && Number(qty) > 0 ? Number(qty) : null;
  const priceNum = receiveUnitPrice !== "" && Number(receiveUnitPrice) >= 0 ? Number(receiveUnitPrice) : null;

  function reset() {
    setQty(""); setDocumentNo(""); setNote(""); setReceiveVendor(""); setReceiveUnitPrice(""); setReceiveWarrantyEnd(""); setErrors({}); setMoreOpen(false);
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
      <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[560px]")}>
        <DialogHeader>
          <DialogTitle>รับของเข้าคลัง</DialogTitle>
          <DialogDescription>ของที่ซื้อมาใหม่ — เก็บร้าน ราคา และวันหมดประกันของล็อตนี้ไว้เป็นประวัติ</DialogDescription>
        </DialogHeader>
        <StockPlate info={info} onHand={onHand} unit={unit} />
        <form onSubmit={submit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <section className="nxpw-sec">
            <Field label="จำนวนที่รับเข้า" required error={errors.qty} id="f-qty">
              <div className="nxqd-qty">
                <QtyStepper value={qty} onChange={setQty} min={1} label="จำนวนที่รับเข้า" />
                <span>{unit}</span>
              </div>
            </Field>
            <Field label="ร้านที่ซื้อ" hint="ใช้ดูประวัติการซื้อและเทียบราคาแต่ละร้าน">
              <Combobox value={receiveVendor} onChange={setReceiveVendor} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
              <VendorNameHint value={receiveVendor} options={vendorNames} onPick={setReceiveVendor} />
            </Field>
            <div className="nxpw-g2">
              <Field label="ราคาต่อหน่วย" hint={info?.unitPrice != null ? `ราคาล่าสุด ฿${info.unitPrice.toLocaleString()} — เว้นว่างถ้าเท่าเดิม` : "เว้นว่างถ้าราคาเท่าเดิม"}>
                <Input type="number" min={0} value={receiveUnitPrice} onChange={(e) => setReceiveUnitPrice(e.target.value)} placeholder="เช่น 90" />
              </Field>
              <Field label="วันหมดประกันของล็อตนี้">
                <DatePicker value={receiveWarrantyEnd} onChange={setReceiveWarrantyEnd} placeholder="เว้นว่างได้" />
              </Field>
            </div>
          </section>
          {moreOpen || documentNo || note ? (
            <section className="nxpw-sec">
              <Field label="เลขที่เอกสาร">
                <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} placeholder="เช่น เลขใบส่งของ" />
              </Field>
              <Field label="หมายเหตุ">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
              </Field>
            </section>
          ) : (
            <button type="button" className="nxpw-dis slim" aria-expanded={false} onClick={() => setMoreOpen(true)}>
              <span className="a"><b>รายละเอียดเพิ่มเติม</b><small>เลขที่เอกสาร · หมายเหตุ — เว้นว่างได้</small></span>
              <ChevronDown className="nxpw-ico" aria-hidden />
            </button>
          )}
          <StockMath from={onHand} to={qtyNum == null ? null : onHand + qtyNum}
            note={waiting ? `มีคำขอเบิกที่รอของชิ้นนี้อยู่ ${waiting.requests.toLocaleString()} ใบ (${waiting.qty.toLocaleString()} ${unit}) — รับเข้าแล้วระบบจะแจ้งให้ไปจ่าย` : undefined} />
          <div className="nxpw-foot">
            <div className="nxpw-out">
              <span>รับเข้า <b className={qtyNum == null ? "no" : undefined}>{qtyNum == null ? "ยังไม่ได้กรอกจำนวน" : `${qtyNum.toLocaleString()} ${unit}`}</b></span>
              {qtyNum != null && (priceNum ?? info?.unitPrice) != null && <span>มูลค่า <b>฿{(qtyNum * (priceNum ?? info!.unitPrice!)).toLocaleString()}</b></span>}
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, (v) => { if (!v) reset(); onOpenChange(v); })} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>ยืนยันรับเข้า{qtyNum != null ? ` ${qtyNum.toLocaleString()} ${unit}` : ""}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
