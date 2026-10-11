"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DIALOG } from "@/components/design/design-actions";
import { assignDesk } from "@/lib/actions/floorplan";
import type { DeskEmployeeOption } from "@/app/(main)/network/floorplan/page";

/**
 * หน้าต่างผูกพนักงานกับโต๊ะในผังอาคาร (/network/floorplan) — เปิดได้เฉพาะแผนกไอที (หน้าไม่ส่งรายชื่อพนักงานให้คนอื่น และ action ตรวจซ้ำ)
 * พนักงาน 1 คนมีได้ 1 โต๊ะ: เลือกคนที่มีโต๊ะอยู่แล้ว = ย้ายมาโต๊ะนี้ (บอกไว้ใต้ช่อง) · อุปกรณ์ของโต๊ะมาจากอุปกรณ์ที่คนนั้นถือครอง ไม่ต้องกรอก
 */
export function DeskAssignDialog({ deskId, deskName, currentEmployeeId, employees, onClose, onSaved }: {
  deskId: number; deskName: string; currentEmployeeId: number | null; employees: DeskEmployeeOption[]; onClose: () => void; onSaved: () => void;
}) {
  const [pending, start] = useTransition();
  const label = (e: DeskEmployeeOption) => (e.dept ? `${e.name} · ${e.dept}` : e.name);
  const byLabel = useMemo(() => new Map(employees.map((e) => [label(e), e])), [employees]);
  const initial = employees.find((e) => e.id === currentEmployeeId);
  const [value, setValue] = useState(initial ? label(initial) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(value !== (initial ? label(initial) : ""), confirm);
  const setOpen = (open: boolean) => { if (!open) onClose(); };
  const picked = byLabel.get(value) ?? null;
  const moving = picked && picked.deskId !== null && picked.deskId !== deskId;

  function save(employeeId: number | null) {
    start(async () => {
      const r = await assignDesk(deskId, employeeId);
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(employeeId === null ? "ปลดพนักงานออกจากโต๊ะแล้ว" : "ผูกพนักงานกับโต๊ะแล้ว");
      onClose(); onSaved();
    });
  }
  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!picked) errs.employee = value.trim() ? "ไม่พบพนักงานชื่อนี้ — เลือกจากรายการ" : "กรุณาเลือกพนักงาน";
    setErrors(errs);
    if (!picked) { focusFirstError(errs, { summaryRef }); return; }
    save(picked.id);
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>ผูกพนักงานกับโต๊ะ {deskName}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            {/* เผื่อที่ให้รายการพนักงานที่กางลงมา — หน้าต่างนี้มีช่องเดียว ถ้าไม่เผื่อ รายการถูกขอบหน้าต่างตัดเหลือแถวเดียว (เจอตอนทดสอบบน production) */}
            <div className="grid min-h-[300px] content-start gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field id="f-employee" label="พนักงาน" required error={errors.employee} hint={moving ? "คนนี้มีโต๊ะอยู่แล้ว — บันทึกแล้วจะย้ายมาโต๊ะนี้ โต๊ะเดิมจะว่าง" : "อุปกรณ์ที่คนนี้ถือครองจะแสดงที่โต๊ะให้เอง"}>
                <Combobox value={value} onChange={setValue} options={[...byLabel.keys()]} placeholder="พิมพ์ชื่อเพื่อค้นหา" allowCreate={false} />
              </Field>
            </div>
            <DialogFooter>
              {currentEmployeeId !== null && <Button type="button" variant="ghost" onClick={() => save(null)} disabled={pending}>ปลดพนักงานออก</Button>}
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
