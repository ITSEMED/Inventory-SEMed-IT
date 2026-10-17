"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { EmployeeCombobox, type Emp } from "./employee-combobox";
import { MOVEMENT_TYPE_LABEL } from "@/lib/movement-type";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { correctMovement } from "@/lib/actions/assets";
import type { MovementItem } from "./movement-timeline";
import { NX_DLG } from "@/styles/nx-fonts";

/** ชนิดที่แก้ได้ — ตรงกับที่ correctMovement() รับ (ไม่มี lost เพราะมีหน้า /defects ของตัวเอง) */
const CORRECTABLE = ["assign", "transfer", "return", "receive", "repair_out", "repair_in", "retire"] as const;
type CorrectableType = (typeof CORRECTABLE)[number];

function toISODate(d: string | Date | undefined): string {
  if (!d) return "";
  const v = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
}

/**
 * แก้รายการเคลื่อนย้ายที่คีย์ผิด — **ยกเลิกของเดิมแล้วลงใหม่** ไม่ใช่แก้ทับ
 * ดูเหตุผลใน src/lib/movement-correction.ts (ระบบนี้เป็นหลักฐาน ISO)
 */
export function CorrectMovementDialog({
  movement, departments, locations = [], onOpenChange,
}: {
  movement: MovementItem | null;
  departments: { id: number; name: string }[];
  locations?: string[];
  onOpenChange: (v: boolean) => void;
}) {
  const router = useRouter();
  const [type, setType] = useState<CorrectableType>("assign");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [departmentId, setDepartmentId] = useState<string>("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!movement) return;
    const t = movement.movementType as CorrectableType;
    setType(CORRECTABLE.includes(t) ? t : "assign");
    setEmp(movement.toEmployee ? { id: null, fullName: movement.toEmployee.fullName, department: null, custom: true } : null);
    setDepartmentId("");
    setLocation(movement.toLocation ?? "");
    setDate(toISODate(movement.movementDate));
    setReason("");
    setErrors({});
  }, [movement]);

  const initialEmp = movement?.toEmployee ? { id: null, fullName: movement.toEmployee.fullName, department: null, custom: true } : null;
  const isDirty = movement != null && (
    type !== ((CORRECTABLE.includes(movement.movementType as CorrectableType) ? movement.movementType : "assign") as CorrectableType) ||
    (emp?.fullName ?? null) !== (initialEmp?.fullName ?? null) ||
    departmentId !== "" ||
    location !== (movement.toLocation ?? "") ||
    date !== toISODate(movement.movementDate) ||
    reason !== ""
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // เลือกพนักงานแล้วดึงแผนกมาเติมให้อัตโนมัติ (ผู้ใช้แจ้ง 2569-09-03 ว่าช่องนี้ไม่เคยตามชื่อที่เลือกเลย
  // ทุกจุดในระบบ) — departmentId เว้นว่าง = "ไม่เปลี่ยน" ตามเดิม เติมให้เฉพาะตอนหาแผนกของพนักงานที่เลือกเจอจริง
  function pickEmp(e: Emp | null) {
    setEmp(e);
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    if (dept) setDepartmentId(String(dept.id));
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!reason.trim()) next.reason = "กรุณาระบุเหตุผลที่แก้ไข — จำเป็นสำหรับหลักฐาน ISO";
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!movement) return;
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await correctMovement({
        movementId: movement.id,
        reason,
        movementType: type,
        toEmployeeId: emp?.id ?? null,
        recipientName: emp && emp.id == null ? emp.fullName : null,
        toDepartmentId: departmentId ? Number(departmentId) : null,
        toLocation: location.trim() || null,
        movementDate: date || null,
      });
      if (!res.ok) { toast.error(res.error ?? "แก้ไขไม่สำเร็จ"); return; }
      // warning = แก้ประวัติได้ แต่สถานะปัจจุบันมาจากรายการที่ใหม่กว่า จึงไม่ถูกแตะ
      if (res.warning) toast.warning(res.warning);
      else toast.success("แก้ไขรายการแล้ว");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <>
    <Dialog open={movement != null} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={`${NX_DLG} max-w-lg`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <PencilLine className="h-4 w-4" aria-hidden="true" />
            </span>
            แก้รายการที่คีย์ผิด
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              รายการเดิมจะถูกทำเครื่องหมาย “ยกเลิกแล้ว” และยังอยู่ในประวัติ (ดูได้จากปุ่ม “แสดงรายการที่ยกเลิก”)
              ระบบจะลงรายการใหม่ที่ถูกต้องแทน — <span className="text-foreground">ไม่มีการลบข้อมูลเดิม</span>
            </div>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
          <div className="grid gap-4">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field label="ประเภทรายการ">
              <Select value={type} onChange={(e) => setType(e.target.value as CorrectableType)}>
                {CORRECTABLE.map((t) => <option key={t} value={t}>{MOVEMENT_TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>

            <Field label="ผู้ถือครอง / ผู้เบิก" hint="เว้นว่างได้ถ้ารายการนี้ไม่มีเจ้าของเป็นคน">
              <EmployeeCombobox value={emp} onChange={pickEmp} />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="แผนก">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">— ไม่เปลี่ยน —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <Field label="สถานที่">
                <Combobox value={location} onChange={setLocation} options={locations} placeholder="เลือก/พิมพ์สถานที่ เช่น อาคาร 115 ชั้น 3" />
              </Field>
            </div>

            <Field label="วันที่ของรายการ">
              <DatePicker value={date} onChange={setDate} />
            </Field>

            <Field label="เหตุผลที่แก้" required error={errors.reason} id="f-reason" hint="บันทึกลงประวัติพร้อมชื่อคุณ">
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="เช่น คีย์ชื่อผู้เบิกผิดคน"
              />
            </Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึกรายการที่ถูกต้อง</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
