"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription, DialogTrigger,
} from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { formatDate } from "@/lib/utils";
import { MAX_EXTENSION_DAYS } from "@/lib/loan-extension";
import { extendLoan } from "@/lib/actions/loans";
import { NX_DLG } from "@/styles/nx-fonts";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);

/** ปุ่มลัด — คนขอต่อมักคิดเป็น "อีกกี่วัน" ไม่ใช่ "วันที่เท่าไหร่" */
const QUICK = [3, 7, 14] as const;

export function ExtendLoanDialog({ loanId, currentEnd, controlled }: {
  loanId: number; currentEnd: string | Date;
  /** ส่งมาเมื่อผู้เรียกเปิด/ปิดหน้าต่างเอง (เช่น เปิดจากรายการในเมนู ซึ่งต้องวาดหน้าต่างนอกเมนู) — ไม่วาดปุ่มเปิดของตัวเอง */
  controlled?: { open: boolean; onOpenChange: (open: boolean) => void };
}) {
  const router = useRouter();
  const end = typeof currentEnd === "string" ? new Date(currentEnd) : currentEnd;
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlled?.open ?? innerOpen;
  const setOpen = controlled?.onOpenChange ?? setInnerOpen;
  const initialDate = iso(addDays(end, 7));
  const [date, setDate] = useState(initialDate);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty = open && (date !== initialDate || reason !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!date) errs.date = "กรุณาเลือกกำหนดคืนใหม่";
    if (!reason.trim()) errs.reason = "ต้องระบุเหตุผลที่ขอต่ออายุ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const res = await extendLoan({ id: loanId, newEndDate: date, reason });
      if (!res.success) { toast.error(res.error ?? "ต่ออายุไม่สำเร็จ"); return; }
      toast.success(`เลื่อนกำหนดคืนเป็น ${formatDate(date)} แล้ว`);
      setOpen(false);
      setReason("");
      router.refresh();
    });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      {!controlled && (
      <DialogTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" /> ต่ออายุการยืม
        </button>
      </DialogTrigger>
      )}
      <DialogContent className={`${NX_DLG} max-w-md`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            ต่ออายุการยืม
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              กำหนดคืนปัจจุบัน <span className="font-semibold text-foreground">{formatDate(end)}</span> —
              เลื่อนออกไปได้โดยไม่ต้องปิดใบแล้วเปิดใหม่ ประวัติการต่อทุกครั้งถูกบันทึกไว้ในใบนี้
            </div>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
        <div className="grid gap-4">
          <FormErrorSummary ref={summaryRef} errors={errors} />

          <Field label="กำหนดคืนใหม่" required error={errors.date} id="f-date" hint={`ต่อได้ครั้งละไม่เกิน ${MAX_EXTENSION_DAYS} วันจากกำหนดเดิม`}>
            <div className="grid gap-2">
              <DatePicker value={date} onChange={setDate} min={iso(addDays(end, 1))} max={iso(addDays(end, MAX_EXTENSION_DAYS))} clearable={false} />
              <div className="flex flex-wrap gap-2">
                {QUICK.map((n) => {
                  const v = iso(addDays(end, n));
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setDate(v)}
                      aria-pressed={date === v}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                        date === v ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      +{n} วัน
                    </button>
                  );
                })}
              </div>
            </div>
          </Field>

          <Field label="เหตุผล" required error={errors.reason} id="f-reason" hint="บันทึกในประวัติของใบยืมพร้อมชื่อคุณ">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="เช่น งานยังไม่เสร็จตามกำหนด"
            />
          </Field>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>เลื่อนกำหนดคืน</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
