"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { receiveStock } from "@/lib/actions/stock";

/**
 * Dialog "รับเข้า" — แยกออกมาจาก StockRowActions ให้ควบคุมเปิด/ปิดจากภายนอกได้
 * ใช้ทั้งจากปุ่มต่อแถวในตาราง และจากแถบ "ต้องเติมสต็อก"
 */
export function ReceiveStockDialog({ open, onOpenChange, stockItemId, unit, onHand, vendorNames = [], onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  stockItemId: number; unit: string; onHand: number; vendorNames?: string[];
  onSuccess?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [note, setNote] = useState("");
  const [receiveVendor, setReceiveVendor] = useState("");
  const [receiveUnitPrice, setReceiveUnitPrice] = useState("");

  function reset() {
    setQty(""); setDocumentNo(""); setNote(""); setReceiveVendor(""); setReceiveUnitPrice("");
  }

  function submit() {
    startTransition(async () => {
      const res = await receiveStock({
        stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
        vendorName: receiveVendor || null,
        unitPrice: receiveUnitPrice ? Number(receiveUnitPrice) : null,
      });
      if (res.ok) {
        toast.success("รับของเข้าคลังเรียบร้อย");
        reset();
        onOpenChange(false);
        onSuccess?.();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>รับของเข้าคลัง</DialogTitle>
          <DialogDescription>คงเหลือปัจจุบัน {onHand} {unit}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={`จำนวนที่รับเข้า (${unit})`}>
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label="ร้านที่ซื้อ (ประวัติการซื้อ)">
              <Combobox value={receiveVendor} onChange={setReceiveVendor} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
            </Field>
          </div>
          <Field label="ราคา/หน่วย (ไม่บังคับ — เว้นว่างถ้าราคาเท่าเดิม)">
            <Input type="number" min={0} value={receiveUnitPrice} onChange={(e) => setReceiveUnitPrice(e.target.value)} placeholder="เช่น 90" />
          </Field>
          <Field label="เลขที่เอกสาร">
            <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
          </Field>
          <Field label="หมายเหตุ">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>ยกเลิก</Button>
          <Button variant="primary" loading={pending} disabled={!qty || Number(qty) <= 0} onClick={submit}>ยืนยันรับเข้า</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
