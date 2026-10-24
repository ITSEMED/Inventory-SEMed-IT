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
import { DatePicker } from "@/components/ui/date-picker";
import { bookingGuard, formatRangeTH, type BookingRange } from "@/lib/loans/booking-ranges.pure";
import { todayISOInThailand } from "@/lib/utils";
import { NX_DLG } from "@/styles/nx-fonts";

type DepartmentOption = { id: number; name: string };

/** แก้ไขข้อมูลผู้ยืม/วัตถุประสงค์/หมายเหตุ และวันยืม-คืน — เดิมกรอกผิดตอนสร้างใบยืมแล้วแก้ไม่ได้เลย
 *  dates ส่งมาเฉพาะใบที่ยังไม่รับเครื่อง (requested/approved) — รับเครื่องแล้วใช้ "ต่ออายุ" · ไม่แตะ assetId/สถานะ
 *  วันชนคิว: bookingGuard() ชุดเดียวกับฟอร์มยืม (otherBookings = คิวอื่นของเครื่องเดียวกัน ไม่รวมใบนี้) */
export function EditLoanDialog({
  loanId, initial, departments, dates, controlled,
}: {
  loanId: number;
  initial: {
    borrowerName: string; borrowerSurname: string | null; borrowerPhone: string | null;
    departmentId: number | null; purpose: string; note: string | null;
  };
  departments: DepartmentOption[];
  dates?: { start: string; end: string; otherBookings: BookingRange[] };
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
  const [startDate, setStartDate] = useState(dates?.start ?? "");
  const [endDate, setEndDate] = useState(dates?.end ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const others = dates?.otherBookings ?? [];
  const guard = bookingGuard([{ bookings: others }], startDate, endDate);
  const clash = guard.clashes[0]?.ranges ?? [];
  const currentYear = Number(todayISOInThailand().slice(0, 4));
  if (clash.length === 0 && errors.dates) setErrors(({ dates: _dates, ...rest }) => rest);

  const isDirty = open && (
    (!!dates && (startDate !== dates.start || endDate !== dates.end)) ||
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
    if (dates) {
      if (!startDate) errs.startDate = "กรุณาเลือกวันที่จะใช้";
      if (!endDate) errs.endDate = "กรุณาเลือกวันที่คืน";
      else if (startDate && endDate < startDate) errs.endDate = "วันที่คืนต้องไม่ก่อนวันที่จะใช้";
      if (clash.length > 0) errs.dates = "ช่วงวันที่ชนกับคิวจองอื่นของเครื่องนี้";
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    const datesChanged = !!dates && (startDate !== dates.start || endDate !== dates.end);
    start(async () => {
      const res = await updateLoanBorrower({
        id: loanId, borrowerName, borrowerSurname: borrowerSurname || null, borrowerPhone: borrowerPhone || null,
        departmentId: departmentId ? Number(departmentId) : null, purpose, note: note || null,
        ...(datesChanged ? { startDate, endDate } : {}),
      });
      if (!res.success) { toast.error(res.error ?? "แก้ไขไม่สำเร็จ"); return; }
      toast.success(datesChanged ? `แก้ไขใบยืมแล้ว · วันใหม่ ${formatRangeTH({ from: startDate, to: endDate }, currentYear)}` : "แก้ไขข้อมูลผู้ยืมแล้ว");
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
            {dates ? "แก้ไขใบยืม" : "แก้ไขข้อมูลผู้ยืม"}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              {dates
                ? "แก้ชื่อ เบอร์ งานที่ใช้ หรือวันยืม-คืนที่กรอกผิดได้โดยไม่ต้องยกเลิกใบ — ไม่กระทบสถานะใบ"
                : "แก้ชื่อ/เบอร์/วัตถุประสงค์ที่คีย์ผิดตอนสร้างใบได้ — รับเครื่องแล้ว เลื่อนกำหนดคืนด้วย \"ต่ออายุการยืม\""}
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
            {dates && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="วันที่จะใช้" required error={errors.startDate} id="f-startDate">
                    <DatePicker value={startDate} onChange={setStartDate} clearable={false}
                      unavailable={others} unavailableNote={others.length ? "มีคนจองเครื่องนี้แล้ว เลือกไม่ได้" : undefined} />
                  </Field>
                  <Field label="วันที่คืน" required error={errors.endDate} id="f-endDate">
                    <DatePicker value={endDate} onChange={setEndDate} min={startDate || undefined} max={guard.endMax ?? undefined}
                      unavailable={others} unavailableNote={others.length ? "มีคนจองเครื่องนี้แล้ว เลือกไม่ได้" : undefined} />
                  </Field>
                </div>
                {clash.length > 0 && (
                  <div id="f-dates" role={errors.dates ? "alert" : "status"} className={errors.dates ? "nxsf-clash err" : "nxsf-clash"}>
                    <p className="hd">
                      ช่วงวันที่ชนกับคิวจองอื่นของเครื่องนี้ {clash.map((r) => formatRangeTH(r, currentYear)).join(", ")}
                      {errors.dates && " — เปลี่ยนวันที่ก่อนบันทึก"}
                    </p>
                    {guard.suggestion && (
                      <button type="button" onClick={() => { setStartDate(guard.suggestion!.from); setEndDate(guard.suggestion!.to); }}>
                        ใช้วันที่ {formatRangeTH(guard.suggestion, currentYear)} แทน (ว่าง)
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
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
