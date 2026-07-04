"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox } from "@/components/assets/employee-combobox";
import { receiveStock, issueStock, adjustStock } from "@/lib/actions/stock";

type Dept = { id: number; name: string };
type Emp = { id: number; fullName: string; department: string | null };

export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
}) {
  const [open, setOpen] = useState<null | "receive" | "issue" | "adjust">(null);
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [newOnHand, setNewOnHand] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [note, setNote] = useState("");

  function reset() { setQty(""); setNewOnHand(""); setEmp(null); setDeptId(""); setDocumentNo(""); setNote(""); }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { toast.success(msg); setOpen(null); reset(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen("issue")}>
        <ArrowUpFromLine className="h-3.5 w-3.5" /> เบิก
      </Button>
      <Button variant="outline" size="icon" className="h-8 w-8" title="รับเข้า" onClick={() => setOpen("receive")}>
        <ArrowDownToLine className="h-3.5 w-3.5" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" title="ปรับยอด" onClick={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </Button>

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เบิกของออกจากคลัง</DialogTitle>
            <DialogDescription>คงเหลือ {onHand} {unit}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>จำนวน ({unit})</Label>
                <Input type="number" min={1} max={onHand} value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>เลขที่เอกสาร</Label>
                <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>ผู้เบิก</Label>
              <EmployeeCombobox value={emp} onChange={setEmp} />
            </div>
            <div className="grid gap-1.5">
              <Label>แผนก</Label>
              <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>หมายเหตุ</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => run(() => issueStock({
                stockItemId, quantity: Number(qty),
                employeeId: emp?.id ?? null, departmentId: deptId ? Number(deptId) : null,
                documentNo: documentNo || null, note: note || null,
              }), "เบิกของเรียบร้อย")}>
              {pending ? "กำลังบันทึก..." : "ยืนยันเบิก"}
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
            <div className="grid gap-1.5">
              <Label>จำนวนที่รับเข้า ({unit})</Label>
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>เลขที่เอกสาร</Label>
              <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>หมายเหตุ</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => run(() => receiveStock({
                stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
              }), "รับของเข้าคลังเรียบร้อย")}>
              {pending ? "กำลังบันทึก..." : "ยืนยันรับเข้า"}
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
            <div className="grid gap-1.5">
              <Label>ยอดคงเหลือใหม่ ({unit})</Label>
              <Input type="number" min={0} value={newOnHand} onChange={(e) => setNewOnHand(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>เหตุผล</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => run(() => adjustStock({
                stockItemId, newOnHand: Number(newOnHand), note: note || null,
              }), "ปรับยอดเรียบร้อย")}>
              {pending ? "กำลังบันทึก..." : "ยืนยันปรับยอด"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
