"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription, DialogTrigger,
} from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { updateLoanBorrower } from "@/lib/actions/loans";
import { NX_DLG } from "@/styles/nx-fonts";

type DepartmentOption = { id: number; name: string };

/** แก้ไขข้อมูลผู้ยืม/วัตถุประสงค์/หมายเหตุ — เดิมกรอกผิดตอนสร้างใบยืมแล้วแก้ไม่ได้เลย
 *  ไม่แตะ assetId/วันที่/สถานะ (มีปุ่มเฉพาะของตัวเองอยู่แล้ว) */
export function EditLoanDialog({
  loanId, initial, departments, controlled,
}: {
  loanId: number;
  initial: {
    borrowerName: string; borrowerSurname: string | null; borrowerPhone: string | null;
    departmentId: number | null; purpose: string; note: string | null;
  };
  departments: DepartmentOption[];
  /** ส่งมาเมื่อผู้เรียกเปิด/ปิดหน้าต่างเอง (เช่น เปิดจากรายการในเมนู ซึ่งต้องวาดหน้าต่างนอกเมนู) — ไม่วาดปุ่มเปิดของตัวเอง */
  controlled?: { open: boolean; onOpenChange: (open: boolean) => void };
}) {
  const router = useRouter();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlled?.open ?? innerOpen;
  const setOpen = controlled?.onOpenChange ?? setInnerOpen;
  const [pending, start] = useTransition();

  const [borrowerName, setBorrowerName] = useState(initial.borrowerName);
  const [borrowerSurname, setBorrowerSurname] = useState(initial.borrowerSurname ?? "");
  const [borrowerPhone, setBorrowerPhone] = useState(initial.borrowerPhone ?? "");
  const [departmentId, setDepartmentId] = useState(initial.departmentId != null ? String(initial.departmentId) : "");
  const [purpose, setPurpose] = useState(initial.purpose);
  const [note, setNote] = useState(initial.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty = open && (
    borrowerName !== initial.borrowerName ||
    borrowerSurname !== (initial.borrowerSurname ?? "") ||
    borrowerPhone !== (initial.borrowerPhone ?? "") ||
    departmentId !== (initial.departmentId != null ? String(initial.departmentId) : "") ||
    purpose !== initial.purpose ||
    note !== (initial.note ?? "")
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!borrowerName.trim()) errs.borrowerName = "กรุณากรอกชื่อผู้ยืม";
    if (!purpose.trim()) errs.purpose = "กรุณาระบุงานที่ใช้";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await updateLoanBorrower({
        id: loanId, borrowerName, borrowerSurname: borrowerSurname || null, borrowerPhone: borrowerPhone || null,
        departmentId: departmentId ? Number(departmentId) : null, purpose, note: note || null,
      });
      if (!res.success) { toast.error(res.error ?? "แก้ไขไม่สำเร็จ"); return; }
      toast.success("แก้ไขข้อมูลผู้ยืมแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      {!controlled && (
      <DialogTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไขข้อมูลผู้ยืม
        </button>
      </DialogTrigger>
      )}
      <DialogContent className={`${NX_DLG} max-w-md`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </span>
            แก้ไขข้อมูลผู้ยืม
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              แก้ชื่อ/เบอร์/วัตถุประสงค์ที่คีย์ผิดตอนสร้างใบได้ — ไม่กระทบวันยืม-คืนหรือสถานะใบ
            </div>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ยืม" required error={errors.borrowerName} id="f-borrowerName">
                <Input value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} />
              </Field>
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
            <Field label="ใช้สำหรับงานอะไร" required error={errors.purpose} id="f-purpose">
              <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} />
            </Field>
            <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
