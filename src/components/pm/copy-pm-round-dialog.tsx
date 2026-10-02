"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarPlus, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { copyPmRound, previewPmCopy, type PmCopyRef } from "@/lib/actions/pm";
import type { CopySkip } from "@/lib/pm-copy-plan";

type Preview = {
  title: string;
  sourceRef: string;
  isBatch: boolean;
  suggestedDate: string;
  fiscalYear: number;
  willCreate: string[];
  skipped: CopySkip[];
  templateNote: string;
};

const SHOWN = 6;

/**
 * "สร้างรอบถัดไป" — คัดลอกงาน/รอบ PM เดิมเป็นรอบใหม่ (ADR 0024) แสดงตัวอย่างก่อนยืนยันเสมอ:
 * จะสร้างกี่งาน, ข้ามเครื่องไหนเพราะอะไร (ปลดระวาง/มี PM ค้าง), วันที่แนะนำตามรอบของแม่แบบ
 * ใช้ได้กับรอบ (batch) ทั้งรอบ หรือ PM เดี่ยวหนึ่งงาน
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
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างรอบถัดไปไม่สำเร็จ");
      }
    });
  }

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
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>สร้างรอบถัดไป</DialogTitle>
            <DialogDescription>คัดลอกจาก {subject} — เครื่อง ผู้รับผิดชอบ และรายการตรวจเหมือนรอบเดิม ตั้งวันที่ใหม่</DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="contents">
            <div className="space-y-4">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              {loading && (
                <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังตรวจรายการ…
                </p>
              )}
              {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}

              {preview && (
                <>
                  <div className="space-y-1.5 rounded-xl border border-border p-3 text-sm">
                    <p className="font-medium text-foreground">จะสร้าง {preview.willCreate.length} งาน</p>
                    <ul className="space-y-0.5 text-xs text-muted-foreground">
                      {preview.willCreate.slice(0, SHOWN).map((n, i) => (
                        <li key={i} className="truncate">• {n}</li>
                      ))}
                      {preview.willCreate.length > SHOWN && <li>และอีก {preview.willCreate.length - SHOWN} งาน</li>}
                    </ul>
                    <p className="text-xs text-muted-foreground">{preview.templateNote}</p>
                  </div>

                  {preview.skipped.length > 0 && (
                    <FormPanel tone="warm" title={`ข้าม ${preview.skipped.length} เครื่อง`}>
                      <ul className="space-y-0.5 text-xs text-foreground">
                        {preview.skipped.map((s, i) => (
                          <li key={i}>
                            <span className="font-medium">{s.deviceName}</span> — {s.reason}
                          </li>
                        ))}
                      </ul>
                    </FormPanel>
                  )}

                  <div className={preview.isBatch ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "grid grid-cols-1 gap-3"}>
                    <Field label="วันที่กำหนดของรอบใหม่" required error={errors.dueDate} id="f-dueDate" hint="แนะนำตามรอบของแม่แบบ — แก้ได้">
                      <DatePicker value={dueDate} onChange={setDueDate} />
                    </Field>
                    {preview.isBatch && (
                      <Field label="ปีงบประมาณ (พ.ศ.)" required error={errors.fiscalYear} id="f-fiscalYear">
                        <Input inputMode="numeric" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} />
                      </Field>
                    )}
                  </div>
                </>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => void guardClose(false, applyOpen)}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="primary" disabled={pending || !preview}>
                {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} สร้างรอบถัดไป
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
