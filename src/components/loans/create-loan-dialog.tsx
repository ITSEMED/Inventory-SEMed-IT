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
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createLoanDirect } from "@/lib/actions/loans";
import { LoanDevicePicker, type LoanableAsset } from "@/app/loan-request/loan-device-picker";

type DepartmentOption = { id: number; name: string };

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * ให้ IT คีย์รายการยืมเองได้ (อนุมัติทันที) — คู่กับฟอร์มสาธารณะ /loan-request ที่ผู้ยืมกรอกเอง (สถานะ requested รอตรวจ)
 * ใช้ตัวเลือกอุปกรณ์ (LoanDevicePicker) แบบเดียวกับฟอร์มสาธารณะ — เลือกได้หลายชิ้นในคราวเดียว
 * ต่างจากฟอร์มสาธารณะตรงที่ตัดลายเซ็นผู้ยืมกับ honeypot กันบอทออก เพราะเป็น flow ภายในที่ IT กรอกเอง
 * ไม่มีผู้ยืมมานั่งเซ็นตรงหน้า และผู้ใช้เป็นพนักงานที่ login แล้วอยู่แล้ว
 */
export function CreateLoanDialog({ assets, departments }: { assets: LoanableAsset[]; departments: DepartmentOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [assetIds, setAssetIds] = useState<Set<number>>(new Set());
  function toggleAsset(id: number) {
    setAssetIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerSurname, setBorrowerSurname] = useState("");
  const [borrowerPhone, setBorrowerPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");

  function reset() {
    setAssetIds(new Set()); setBorrowerName(""); setBorrowerSurname(""); setBorrowerPhone("");
    setDepartmentId(""); setPurpose(""); setStartDate(todayISO()); setEndDate(""); setNote("");
  }

  const isDirty = open && (
    assetIds.size > 0 ||
    borrowerName !== "" || borrowerSurname !== "" || borrowerPhone !== "" ||
    departmentId !== "" || purpose !== "" || startDate !== todayISO() || endDate !== "" || note !== ""
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (assetIds.size === 0) { toast.error("กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น"); return; }
    if (!borrowerName.trim()) { toast.error("กรุณากรอกชื่อผู้ยืม"); return; }
    if (!purpose.trim()) { toast.error("กรุณาระบุงานที่ใช้"); return; }
    if (!endDate) { toast.error("กรุณาเลือกวันที่คืน"); return; }
    start(async () => {
      // แต่ละเครื่องเป็นใบยืมแยกกัน (คนละ loanNo/trackToken) — ยิงทีละใบเหมือน /api/loan-request
      // ทำฝั่งสาธารณะ กันเครื่องหนึ่งจองไม่ผ่านแล้วดึงเครื่องอื่นที่จองผ่านแล้วให้พังไปด้วย
      const results = await Promise.all(
        Array.from(assetIds).map((id) =>
          createLoanDirect({
            assetId: id, borrowerName, borrowerSurname: borrowerSurname || null, borrowerPhone: borrowerPhone || null,
            departmentId: departmentId ? Number(departmentId) : null, purpose, startDate, endDate, note: note || null,
          }).then((r) => ({ id, r })),
        ),
      );
      const failed = results.filter((x) => !x.r.success);
      const okCount = results.length - failed.length;
      if (okCount > 0) toast.success(`สร้างรายการยืมแล้ว ${okCount} เครื่อง`);
      if (failed.length > 0) {
        const names = failed.map((f) => assets.find((a) => a.id === f.id)?.label ?? f.id).join(", ");
        toast.error(`ไม่สำเร็จ ${failed.length} เครื่อง (${names}) — ${failed[0].r.error ?? "ผิดพลาด"}`);
      }
      if (okCount > 0) { setOpen(false); reset(); router.refresh(); }
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> สร้างรายการยืม
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>สร้างรายการยืม</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">อุปกรณ์ที่จะให้ยืม (เลือกได้มากกว่า 1 ชิ้น)</p>
              <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} />
              {assetIds.size > 0 && (
                <p className="mt-2 text-xs text-primary">
                  เลือกแล้ว {assetIds.size} เครื่อง: {assets.filter((a) => assetIds.has(a.id)).map((a) => a.label).join(", ")}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ยืม"><Input value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} /></Field>
              <Field label="นามสกุล" hint="ไม่บังคับ"><Input value={borrowerSurname} onChange={(e) => setBorrowerSurname(e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} type="tel" autoComplete="tel" /></Field>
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
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
