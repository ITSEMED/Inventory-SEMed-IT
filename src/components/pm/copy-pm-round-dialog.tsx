"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, ChevronDown, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn, formatDate } from "@/lib/utils";
import { NX_DIALOG } from "@/components/design/design-actions";
import { copyPmRound, previewPmCopy, type PmCopyRef } from "@/lib/actions/pm";
import type { CopySkip } from "@/lib/pm-copy-plan";
import "./nx-pm-dialogs.css";

type Preview = {
  title: string;
  sourceRef: string;
  isBatch: boolean;
  suggestedDate: string;
  sourceDate: string;
  stepLabel: string;
  fiscalYear: number;
  willCreate: string[];
  skipped: CopySkip[];
  templateNote: string;
};

/**
 * "สร้างรอบถัดไป" — คัดลอกงาน/รอบ PM เดิมเป็นรอบใหม่ (ADR 0024) แสดงตัวอย่างก่อนยืนยันเสมอ
 * ขึ้นต้นด้วยสิ่งเดียวที่ต้องตัดสินใจ: วันของรอบใหม่ เทียบกับวันของรอบเดิม · เครื่องที่ข้ามแสดงเสมอพร้อมเหตุผล
 * (ปลดระวาง/มี PM ค้าง) รายชื่องานที่จะสร้างพับไว้ · ใช้ได้กับรอบ (batch) ทั้งรอบ หรือ PM เดี่ยวหนึ่งงาน
 * แบบ: docs/mockups/pm-dialogs-nx-minimal-b.html
 */
export function CopyPmRoundDialog({
  source,
  subject,
  variant = "icon",
}: {
  source: PmCopyRef;
  /** ชื่อที่โชว์ใน aria-label เช่น "PM-0007" หรือชื่อรอบ */
  subject: string;
  variant?: "icon" | "button";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dueDate, setDueDate] = useState("");
  const [fiscalYear, setFiscalYear] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    previewPmCopy(source)
      .then((r) => {
        if (!active) return;
        if (r.success && r.suggestedDate) {
          setPreview({
            title: r.title ?? "",
            sourceRef: r.sourceRef ?? "",
            isBatch: !!r.isBatch,
            suggestedDate: r.suggestedDate,
            sourceDate: r.sourceDate ?? "",
            stepLabel: r.stepLabel ?? "",
            fiscalYear: r.fiscalYear ?? 0,
            willCreate: r.willCreate ?? [],
            skipped: r.skipped ?? [],
            templateNote: r.templateNote ?? "",
          });
          setDueDate(r.suggestedDate);
          setFiscalYear(String(r.fiscalYear ?? ""));
        } else setLoadError(r.error ?? "โหลดตัวอย่างไม่สำเร็จ");
      })
      .catch((e) => active && setLoadError(e instanceof Error ? e.message : "โหลดตัวอย่างไม่สำเร็จ"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // source เป็น object ใหม่ทุกรอบ render — ผูกกับค่าจริงแทน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, source.kind, source.id]);

  const isDirty = open && preview != null && (dueDate !== preview.suggestedDate || fiscalYear !== String(preview.fiscalYear));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => {
    setOpen(v);
    if (!v) {
      setPreview(null);
      setListOpen(false);
      setErrors({});
    }
  };

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!dueDate) errs.dueDate = "กรุณาระบุวันที่กำหนดของรอบใหม่";
    const fy = Number(fiscalYear);
    if (preview?.isBatch && (!Number.isInteger(fy) || fy < 2500 || fy > 2700)) errs.fiscalYear = "ปีงบประมาณเป็น พ.ศ. 4 หลัก เช่น 2570";
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstError(errs, { summaryRef });
      return;
    }
    start(async () => {
      const r = await copyPmRound(source, { dueDate, fiscalYear: preview?.isBatch ? fy : undefined });
      if (r.success) {
        toast.success(`สร้างรอบถัดไปแล้ว ${r.created} งาน${r.skipped?.length ? ` (ข้าม ${r.skipped.length})` : ""}`);
        setOpen(false);
        setPreview(null);
        setListOpen(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างรอบถัดไปไม่สำเร็จ");
      }
    });
  }

  const nCreate = preview?.willCreate.length ?? 0;
  const nSkip = preview?.skipped.length ?? 0;
  const many = nCreate > 1;

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          aria-label={`สร้างรอบถัดไปจาก ${subject}`}
          title="สร้างรอบถัดไป"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          className="tap-target inline-flex rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
        </button>
      ) : (
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <CalendarPlus className="h-4 w-4" aria-hidden /> สร้างรอบถัดไป
        </Button>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!pending) void guardClose(v, applyOpen); }}>
        <DialogContent className={cn(NX_DIALOG, "nxpw max-w-[520px]")}>
          <DialogHeader>
            <DialogTitle>สร้างรอบถัดไป</DialogTitle>
            <DialogDescription>คัดลอกจาก {subject} · เครื่อง ผู้รับผิดชอบ และรายการตรวจเหมือนรอบเดิม</DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="contents">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            {loading && (
              <p className="nxpw-wait">
                <Loader2 className="nxpw-ico animate-spin" aria-hidden /> กำลังตรวจรายการ…
              </p>
            )}
            {loadError && <p role="alert" className="nxpw-err">{loadError}</p>}

            {preview && (
              <>
                <section className="nxpw-sec">
                  <div className="nxpw-ax">
                    <div className="from">
                      <small>รอบเดิม</small>
                      <b>{preview.sourceDate ? formatDate(preview.sourceDate) : "—"}</b>
                    </div>
                    <div className="ln">{preview.stepLabel && <span>{preview.stepLabel}</span>}</div>
                    <Field label="รอบใหม่" required error={errors.dueDate} id="f-dueDate">
                      <DatePicker value={dueDate} onChange={setDueDate} />
                    </Field>
                  </div>
                  {preview.isBatch && (
                    <Field label="ปีงบประมาณของรอบใหม่ (พ.ศ.)" required error={errors.fiscalYear} id="f-fiscalYear">
                      <Input inputMode="numeric" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} />
                    </Field>
                  )}
                </section>

                <section className="nxpw-sec">
                  <div className="nxpw-sh">
                    <h3>
                      สร้าง {nCreate} งาน{nSkip > 0 && ` · ข้าม ${nSkip} เครื่อง`}
                    </h3>
                    {nCreate + nSkip > 1 && <span>1 ช่อง = 1 เครื่อง</span>}
                  </div>
                  {nCreate + nSkip > 1 && (
                    <div className="nxpw-cells" role="img" aria-label={`จะสร้าง ${nCreate} งาน ข้าม ${nSkip} เครื่อง`}>
                      {preview.willCreate.map((_, i) => <i key={`c${i}`} />)}
                      {preview.skipped.map((_, i) => <i key={`s${i}`} className="skip" />)}
                    </div>
                  )}
                  {nSkip > 0 && (
                    <ul className="nxpw-list nxpw-names">
                      {preview.skipped.map((s, i) => (
                        <li key={i}>
                          <span>{s.deviceName}</span>
                          <em>ข้าม: {s.reason}</em>
                        </li>
                      ))}
                    </ul>
                  )}
                  {nCreate > 0 && (
                    <button type="button" className="nxpw-dis slim" aria-expanded={many ? listOpen : undefined} disabled={!many} onClick={() => setListOpen((v) => !v)}>
                      <span className="a">
                        <b>{many ? `ดูงานที่จะสร้างทั้ง ${nCreate} งาน` : preview.willCreate[0]}</b>
                        <small>{preview.templateNote}</small>
                      </span>
                      {many && <ChevronDown className="nxpw-ico" aria-hidden />}
                    </button>
                  )}
                  {many && listOpen && (
                    <ul className="nxpw-list nxpw-names">
                      {preview.willCreate.map((n, i) => (
                        <li key={i}>
                          <span>{n}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}

            <div className="nxpw-foot">
              <div className="nxpw-out">
                {preview ? (
                  <>
                    <span>สร้าง <b className={nCreate ? undefined : "no"}>{nCreate} งาน</b></span>
                    <span>กำหนด <b>{dueDate ? formatDate(dueDate) : "ยังไม่ระบุ"}</b></span>
                  </>
                ) : (
                  <span>{loadError ? "ตรวจรายการไม่สำเร็จ" : "รอตรวจรายการ"}</span>
                )}
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => void guardClose(false, applyOpen)}>
                  ยกเลิก
                </Button>
                <Button type="submit" variant="primary" loading={pending} disabled={!preview}>
                  สร้างรอบถัดไป
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
