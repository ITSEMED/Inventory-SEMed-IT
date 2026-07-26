"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { buildIssuePayload } from "@/components/procurement/issue-asset-extras";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "./issue-stock-form";
import { receiveStock, adjustStock, issueStockToCustomer, issueStockToInternal } from "@/lib/actions/stock";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
  canConvertToAsset = false,
  employees = [],
  sites = [],
  vendorNames = [],
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
  canConvertToAsset?: boolean;
  employees?: { id: number; fullName: string; department: string | null }[];
  sites?: SiteOpt[];
  vendorNames?: string[];
}) {
  const [open, setOpen] = useState<null | "receive" | "issue" | "adjust">(null);
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [newOnHand, setNewOnHand] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [note, setNote] = useState("");
  // ฟอร์มเบิก (ใช้ร่วมกับ procurement)
  const [issueForm, setIssueForm] = useState<IssueFormValue>(EMPTY_ISSUE_FORM);
  // ร้านตอนรับเข้า (ประวัติการซื้อ)
  const [receiveVendor, setReceiveVendor] = useState("");
  // ราคา/หน่วยตอนรับเข้า — ผูกกับครั้งที่ซื้อนี้ (ไม่ใช่ราคาคงที่ของสินค้า) และอัปเดตราคาปัจจุบันให้อัตโนมัติ
  const [receiveUnitPrice, setReceiveUnitPrice] = useState("");

  function reset() {
    setQty(""); setNewOnHand(""); setDocumentNo(""); setNote("");
    setIssueForm(EMPTY_ISSUE_FORM);
    setReceiveVendor(""); setReceiveUnitPrice("");
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string; createdAssetId?: string }>, msg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.createdAssetId ? `${msg} — Asset ID: ${res.createdAssetId}` : msg);
        setOpen(null); reset();
      }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen("issue")}>
        <ArrowUpFromLine className="h-3.5 w-3.5" /> เบิก
      </Button>
      <Button variant="outline" size="icon" aria-label="รับเข้า" className="h-8 w-8" title="รับเข้า" onClick={() => setOpen("receive")}>
        <ArrowDownToLine className="h-3.5 w-3.5" />
      </Button>
      <Button variant="ghost" size="icon" aria-label="ปรับยอด" className="h-8 w-8" title="ปรับยอด" onClick={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </Button>

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เบิกของออกจากคลัง</DialogTitle>
            <DialogDescription>คงเหลือ {onHand} {unit}</DialogDescription>
          </DialogHeader>

          <IssueStockForm value={issueForm} onChange={setIssueForm} departments={departments} sites={sites}
            vendorNames={vendorNames} onHand={onHand} unit={unit} />

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending}
              onClick={() => {
                const bad = validateIssueForm(issueForm);
                if (bad) { toast.error(bad); return; }
                if (issueForm.mode === "customer") {
                  run(() => issueStockToCustomer({
                    stockItemId, quantity: Number(issueForm.qty) || 1, recipientOrg: issueForm.recipientOrg,
                    dataCategory: issueForm.dataCategory || null,
                    employeeId: issueForm.emp?.id ?? null,
                    departmentId: issueForm.deptId ? Number(issueForm.deptId) : null,
                    approverName: issueForm.approverName || null,
                    documentNo: issueForm.documentNo || null, note: issueForm.note || null,
                  }), "บันทึกการส่งมอบให้ลูกค้าเรียบร้อย");
                } else {
                  const p = buildIssuePayload(issueForm.extras);
                  run(() => issueStockToInternal({
                    stockItemId, employeeId: issueForm.emp!.id!,
                    departmentId: issueForm.deptId ? Number(issueForm.deptId) : null,
                    siteId: issueForm.siteId ? Number(issueForm.siteId) : null,
                    approverName: issueForm.approverName || null,
                    documentNo: issueForm.documentNo || null, note: issueForm.note || null,
                    vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
                    returnedOldAssetId: p.returnedOldAssetId,
                    returnedOldDisposition: p.returnedOldDisposition,
                  }), issueForm.extras.mode !== "new" && issueForm.extras.oldAsset
                    ? `สร้าง Asset ใหม่ + ตั้งของเก่า ${issueForm.extras.oldAsset.assetId} เป็น${issueForm.extras.mode === "lost" ? "สูญหาย" : "ชำรุด"}`
                    : "สร้าง Asset จากสต๊อกเรียบร้อย");
                }
              }}>
              {issueForm.mode === "customer" ? "ยืนยันส่งมอบ" : "ยืนยันเบิก + สร้าง Asset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รับเข้า */}
      <Dialog open={open === "receive"} onOpenChange={(o) => !o && setOpen(null)}>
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
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending}
              onClick={() => run(() => receiveStock({
                stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
                vendorName: receiveVendor || null,
                unitPrice: receiveUnitPrice ? Number(receiveUnitPrice) : null,
              }), "รับของเข้าคลังเรียบร้อย")}>
              ยืนยันรับเข้า
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ปรับยอด */}
      <Dialog open={open === "adjust"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ปรับยอดคงเหลือ</DialogTitle>
            <DialogDescription>ตั้งค่ายอดคงเหลือใหม่ (เช่น หลังตรวจนับสต๊อก)</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label={`ยอดคงเหลือใหม่ (${unit})`}>
              <Input type="number" min={0} value={newOnHand} onChange={(e) => setNewOnHand(e.target.value)} />
            </Field>
            <Field label="เหตุผล">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending}
              onClick={() => run(() => adjustStock({
                stockItemId, newOnHand: Number(newOnHand), note: note || null,
              }), "ปรับยอดเรียบร้อย")}>
              ยืนยันปรับยอด
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
