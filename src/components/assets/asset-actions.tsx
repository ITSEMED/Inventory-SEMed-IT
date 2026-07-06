"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Undo2, Wrench, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmployeeCombobox, type Emp } from "./employee-combobox";
import { issueAsset, returnAsset, returnFromRepair } from "@/lib/actions/assets";
import { openRepair } from "@/lib/actions/repairs";

type Dept = { id: number; name: string };

export function AssetActions({
  assetId,
  status,
  departments,
  revalidatePaths,
  compact = false,
}: {
  assetId: number;
  status: string;
  departments: Dept[];
  revalidatePaths: string[];
  compact?: boolean;
}) {
  const [open, setOpen] = useState<null | "issue" | "return" | "repair">(null);
  const [pending, startTransition] = useTransition();

  // issue form state
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [location, setLocation] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  // repair form state
  const [repairType, setRepairType] = useState<"repair" | "claim">("repair");
  const [vendorName, setVendorName] = useState("");
  const [cost, setCost] = useState("");

  function reset() {
    setEmp(null); setDeptId(""); setLocation(""); setDocumentNo(""); setDate(""); setNote("");
    setRepairType("repair"); setVendorName(""); setCost("");
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, successMsg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) { toast.success(successMsg); setOpen(null); reset(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  const btnSize = compact ? "sm" : "sm";

  return (
    <>
      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {status === "spare" && (
          <Button variant="primary" size={btnSize} className="gap-1 text-xs" onClick={() => setOpen("issue")}>
            <ArrowRightLeft className="h-3.5 w-3.5" /> เบิก
          </Button>
        )}
        {status === "active" && (
          <>
            <Button variant="outline" size={btnSize} className="gap-1 text-xs" onClick={() => setOpen("return")}>
              <Undo2 className="h-3.5 w-3.5" /> คืน
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setOpen("repair")}>
              <Wrench className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
        {status === "repair" && (
          <Button variant="outline" size={btnSize} className="gap-1 text-xs"
            onClick={() => run(() => returnFromRepair({ assetId, revalidatePaths }), "รับกลับจากซ่อมแล้ว")}>
            <PackageCheck className="h-3.5 w-3.5" /> รับกลับ
          </Button>
        )}
        {!["spare", "active", "repair"].includes(status) && (
          <span className="text-[11px] text-muted-foreground">—</span>
        )}
      </div>

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เบิกอุปกรณ์</DialogTitle>
            <DialogDescription>จ่ายอุปกรณ์ให้พนักงาน/แผนก และบันทึกประวัติการเบิก</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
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
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>สถานที่</Label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น 115/3" />
              </div>
              <div className="grid gap-1.5">
                <Label>วันที่เบิก</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>เลขที่เอกสาร</Label>
              <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} placeholder="เช่น IT-2568-001" />
            </div>
            <div className="grid gap-1.5">
              <Label>หมายเหตุ</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() => run(() => issueAsset({
                assetId,
                toEmployeeId: emp?.id ?? null,
                recipientName: emp && emp.id == null ? emp.fullName : null,
                toDepartmentId: deptId ? Number(deptId) : null,
                toLocation: location || null,
                documentNo: documentNo || null,
                movementDate: date || null,
                note: note || null,
                revalidatePaths,
              }), "เบิกอุปกรณ์เรียบร้อย")}
            >
              {pending ? "กำลังบันทึก..." : "ยืนยันเบิก"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* คืน */}
      <Dialog open={open === "return"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>คืนอุปกรณ์เข้าคลัง</DialogTitle>
            <DialogDescription>คืนอุปกรณ์กลับเข้าคลัง สถานะจะเปลี่ยนเป็น “สำรอง”</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>คืนไปที่</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="คลัง IT" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>วันที่คืน</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>เลขที่เอกสาร</Label>
                <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>หมายเหตุ</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() => run(() => returnAsset({
                assetId,
                toLocation: location || null,
                documentNo: documentNo || null,
                movementDate: date || null,
                note: note || null,
                revalidatePaths,
              }), "คืนอุปกรณ์เรียบร้อย")}
            >
              {pending ? "กำลังบันทึก..." : "ยืนยันคืน"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ส่งซ่อม / เคลม — เปิดใบงานซ่อม */}
      <Dialog open={open === "repair"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เปิดใบงานซ่อม / เคลม</DialogTitle>
            <DialogDescription>อุปกรณ์จะเปลี่ยนเป็นสถานะ “ส่งซ่อม” และไปแสดงในหน้าซ่อม</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>ประเภท</Label>
                <Select value={repairType} onChange={(e) => setRepairType(e.target.value as "repair" | "claim")}>
                  <option value="repair">ซ่อม</option>
                  <option value="claim">เคลมประกัน</option>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>ร้าน / ศูนย์ซ่อม</Label>
                <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>ค่าซ่อม (ประมาณ)</Label>
                <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>คาดว่าจะได้คืน</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>อาการ / รายละเอียด</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() => run(() => openRepair({
                assetId, type: repairType, vendorName: vendorName || null,
                symptom: note || null, cost: cost ? Number(cost) : null,
                expectedReturn: date || null,
              }), "เปิดใบงานซ่อมเรียบร้อย")}
            >
              {pending ? "กำลังบันทึก..." : "เปิดใบงาน"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
