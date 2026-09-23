"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { RequestPriority } from "@prisma/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { updateRequestHeader } from "@/lib/actions/procurement-requests";
import { sessionErrorToast } from "@/lib/session-error";
import type { ProcRow } from "@/lib/queries/procurement-request-row";

type Dept = { id: number; name: string };

/**
 * แก้ข้อมูลหัวคำขอ (ผู้ขอ/แผนก/เบอร์/วันที่ต้องการ/ความเร่งด่วน/เหตุผล) — เดิมแก้ไม่ได้เลยหลังสร้าง
 * ใบที่ปิดแล้วไม่เปิดให้แก้ (server ปฏิเสธด้วย) · ผู้ขอพิมพ์เองได้ถ้าไม่มีในทะเบียน (คำขอจากฟอร์มสาธารณะ)
 */
export function RequestHeaderEditDialog({ row, departments, onClose, onDone }: {
  row: ProcRow; departments: Dept[]; onClose: () => void; onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const initial = {
    emp: { id: row.requesterEmployeeId, fullName: row.reporterName, department: row.departmentName, custom: row.requesterEmployeeId == null } as Emp,
    dept: row.departmentId != null ? String(row.departmentId) : "",
    phone: row.reporterPhone ?? "",
    neededBy: row.neededByDate ? row.neededByDate.slice(0, 10) : "",
    priority: row.priority,
    reason: row.reason ?? "",
  };
  const [emp, setEmp] = useState<Emp | null>(initial.emp);
  const [dept, setDept] = useState(initial.dept);
  const [phone, setPhone] = useState(initial.phone);
  const [neededBy, setNeededBy] = useState(initial.neededBy);
  const [priority, setPriority] = useState<RequestPriority>(initial.priority);
  const [reason, setReason] = useState(initial.reason);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = emp?.fullName !== initial.emp.fullName || emp?.id !== initial.emp.id || dept !== initial.dept ||
    phone !== initial.phone || neededBy !== initial.neededBy || priority !== initial.priority || reason !== initial.reason;
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!emp?.fullName?.trim()) errs.emp = "กรุณาระบุชื่อผู้ขอ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      try {
        const r = await updateRequestHeader(row.id, {
          reporterName: emp!.fullName, requesterEmployeeId: emp!.id ?? null,
          departmentId: dept ? Number(dept) : null, reporterPhone: phone || null,
          neededByDate: neededBy || null, priority, reason: reason || null,
        });
        if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
        toast.success("แก้ข้อมูลคำขอแล้ว");
        onDone();
      } catch { sessionErrorToast(); }
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>แก้ข้อมูลคำขอ {row.requestNo}</DialogTitle>
            <DialogDescription>เลขที่ใบและลิงก์ติดตามของผู้ขอยังเหมือนเดิม — ทุกการแก้บันทึกในประวัติการแก้ไข</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field label="ชื่อผู้ขอ" required error={errors.emp} id="f-emp">
                <EmployeeCombobox value={emp} onChange={(e) => {
                  setEmp(e);
                  if (errors.emp) setErrors((p) => ({ ...p, emp: "" }));
                  if (e?.department) { const d = departments.find((x) => x.name === e.department); if (d) setDept(String(d.id)); }
                }} />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="แผนก">
                  <Select value={dept} onChange={(e) => setDept(e.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </Field>
                <Field label="เบอร์ติดต่อ">
                  <Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
                <Field label="ต้องการภายใน">
                  <DatePicker value={neededBy} onChange={setNeededBy} placeholder="วันที่" />
                </Field>
                <Field label="ความเร่งด่วน">
                  <Select value={priority} onChange={(e) => setPriority(e.target.value as RequestPriority)}>
                    <option value="low">ไม่เร่ง</option>
                    <option value="medium">ปกติ</option>
                    <option value="high">เร่งด่วน</option>
                  </Select>
                </Field>
              </div>
              <Field label="เหตุผล / รายละเอียด">
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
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
