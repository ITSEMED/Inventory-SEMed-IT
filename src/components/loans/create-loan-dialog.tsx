"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { createLoanDirect } from "@/lib/actions/loans";
import { formatDate } from "@/lib/utils";
import { loanDeviceLabel } from "@/lib/utils/loan-device-label";

type AssetOption = {
  id: number;
  assetId: string;
  categoryCode: string;
  categoryNameTh: string;
  itemType: string | null;
  sublabel: string;
  bookedUntil: string | null;
  bookedPurpose: string | null;
};
type DepartmentOption = { id: number; name: string };

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** ให้ IT คีย์รายการยืมเองได้ (อนุมัติทันที) — คู่กับฟอร์มสาธารณะ /loan-request ที่ผู้ยืมกรอกเอง (สถานะ requested รอตรวจ) */
export function CreateLoanDialog({ assets, departments }: { assets: AssetOption[]; departments: DepartmentOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [assetId, setAssetId] = useState("");
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerSurname, setBorrowerSurname] = useState("");
  const [borrowerPhone, setBorrowerPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");

  function reset() {
    setAssetId(""); setBorrowerName(""); setBorrowerSurname(""); setBorrowerPhone("");
    setDepartmentId(""); setPurpose(""); setStartDate(todayISO()); setEndDate(""); setNote("");
  }

  function submit() {
    if (!assetId) { toast.error("กรุณาเลือกอุปกรณ์"); return; }
    if (!borrowerName.trim()) { toast.error("กรุณากรอกชื่อผู้ยืม"); return; }
    if (!purpose.trim()) { toast.error("กรุณาระบุงานที่ใช้"); return; }
    if (!endDate) { toast.error("กรุณาเลือกวันที่คืน"); return; }
    start(async () => {
      const r = await createLoanDirect({
        assetId: Number(assetId), borrowerName, borrowerSurname: borrowerSurname || null, borrowerPhone: borrowerPhone || null,
        departmentId: departmentId ? Number(departmentId) : null, purpose, startDate, endDate, note: note || null,
      });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("สร้างรายการยืมแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  const picked = assets.find((a) => String(a.id) === assetId);

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> สร้างรายการยืม
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>สร้างรายการยืม</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Field label="อุปกรณ์">
              <Select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">เลือกอุปกรณ์</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.assetId} · {loanDeviceLabel(a)}{a.sublabel ? ` (${a.sublabel})` : ""}{a.bookedUntil ? ` — ติดจองถึง ${formatDate(a.bookedUntil)}` : ""}
                  </option>
                ))}
              </Select>
              {picked?.bookedUntil && (
                <p className="mt-1 text-xs text-amber-500">เครื่องนี้ติดจองถึง {formatDate(picked.bookedUntil)}{picked.bookedPurpose ? ` (${picked.bookedPurpose})` : ""}</p>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ยืม"><Input value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} /></Field>
              <Field label="นามสกุล" hint="ไม่บังคับ"><Input value={borrowerSurname} onChange={(e) => setBorrowerSurname(e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} type="tel" /></Field>
              <Field label="แผนก" hint="ไม่บังคับ">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">ไม่ระบุ</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="ใช้สำหรับงานอะไร"><Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} /></Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="วันที่จะใช้"><DatePicker value={startDate} onChange={setStartDate} /></Field>
              <Field label="วันที่คืน"><DatePicker value={endDate} onChange={setEndDate} /></Field>
            </div>
            <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
