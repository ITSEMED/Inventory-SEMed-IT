"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Play, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { transitionCapaAction } from "@/lib/actions/rca";
import { uploadCapaAttachment } from "@/lib/actions/media";
import type { CapaKind, CapaStatus } from "@prisma/client";
import { NX_DIALOG } from "@/components/design/design-actions";

export type CapaStepAction = {
  id: number;
  title: string;
  kind: CapaKind;
  status: CapaStatus;
  ownerEmail: string;
  successCriteria: string | null;
  verifyAfterDateKey: string | null;
  evidenceNote: string | null;
  attachmentCount: number;
};

export type CapaStepMode = "done" | "verify" | "cancel" | "reopen";

/**
 * ปุ่มเดียวตามสถานะถัดไปของมาตรการ (เริ่มทำ → ทำเสร็จ → ตรวจผล) — ใช้ทั้งในแท็บมาตรการของ /rca (ไม่ต้องเปิดเรื่องก่อน)
 * และในหน้าเรื่อง · ขั้น "ทำเสร็จ" ต้องมีหลักฐาน (หมายเหตุหรือไฟล์) · ขั้น "ตรวจผล" บอกผ่าน/ไม่ผ่านพร้อมหมายเหตุ
 * กติกาจริงอยู่ที่ assessActionTransition ฝั่ง server — ที่นี่แค่ถามข้อมูลที่ต้องใช้และแสดงคำเตือน
 */
export function CapaStepButton({ action, meEmail, todayKey }: {
  action: CapaStepAction; meEmail: string | null; todayKey: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<CapaStepMode | null>(null);

  if (action.status === "pending") {
    return (
      <button type="button" className="nxr-btn" disabled={pending} aria-label={`เริ่มทำมาตรการ ${action.title}`} onClick={() => start(async () => {
        const r = await transitionCapaAction(action.id, "in_progress");
        if (!r.ok) { toast.error(r.error); return; }
        toast.success("เริ่มทำมาตรการแล้ว");
        router.refresh();
      })}>
        <Play aria-hidden="true" />เริ่มทำ
      </button>
    );
  }
  if (action.status === "in_progress") {
    return (
      <>
        <button type="button" className="nxr-btn" aria-label={`บันทึกว่าทำมาตรการ ${action.title} เสร็จ`} onClick={() => setMode("done")}>
          <CheckCircle2 aria-hidden="true" />ทำเสร็จ
        </button>
        <CapaStepDialog action={action} mode={mode} onClose={() => setMode(null)} meEmail={meEmail} todayKey={todayKey} />
      </>
    );
  }
  if (action.status === "done_pending_verify") {
    return (
      <>
        <button type="button" className="nxr-btn" aria-label={`ตรวจผลมาตรการ ${action.title}`} onClick={() => setMode("verify")}>
          <ShieldCheck aria-hidden="true" />ตรวจผล
        </button>
        <CapaStepDialog action={action} mode={mode} onClose={() => setMode(null)} meEmail={meEmail} todayKey={todayKey} />
      </>
    );
  }
  return null;
}

const TITLES: Record<CapaStepMode, string> = {
  done: "ทำมาตรการเสร็จแล้ว",
  verify: "ตรวจประสิทธิผลมาตรการ",
  cancel: "ยกเลิกมาตรการ",
  reopen: "เปิดมาตรการทบทวนใหม่",
};

export function CapaStepDialog({ action, mode, onClose, meEmail, todayKey }: {
  action: CapaStepAction; mode: CapaStepMode | null; onClose: () => void; meEmail: string | null; todayKey: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [evidence, setEvidence] = useState(action.evidenceNote ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [result, setResult] = useState<"pass" | "fail">("pass");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const selfVerify = mode === "verify" && result === "pass" && !!meEmail && meEmail.toLowerCase() === action.ownerEmail.toLowerCase();
  const earlyVerify = mode === "verify" && result === "pass" && !!action.verifyAfterDateKey && todayKey < action.verifyAfterDateKey;

  const dirty = mode !== null && (note.trim() !== "" || files.length > 0 || evidence !== (action.evidenceNote ?? ""));
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(dirty, confirm);

  function close() { if (!pending) { setErrors({}); setNote(""); setFiles([]); onClose(); } }

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!mode) return;
    const errs: Record<string, string> = {};
    if (mode === "done" && !evidence.trim() && files.length === 0 && action.attachmentCount === 0) errs.evidence = "ใส่หลักฐานว่าทำจริง — เขียนหมายเหตุหรือแนบไฟล์/รูปอย่างน้อย 1 อย่าง";
    if (mode === "verify" && !note.trim()) errs.note = result === "fail" ? "กรอกเหตุผลที่ตรวจผลไม่ผ่าน" : "กรอกหมายเหตุผลการตรวจประสิทธิผล";
    if ((mode === "cancel" || mode === "reopen") && !note.trim()) errs.note = mode === "cancel" ? "กรอกเหตุผลที่ยกเลิกมาตรการนี้" : "กรอกเหตุผลที่เปิดทบทวนใหม่";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

    start(async () => {
      if (mode === "done") {
        for (const f of files) {
          const fd = new FormData();
          fd.set("file", f);
          const up = await uploadCapaAttachment(action.id, fd);
          if (!up.ok) { toast.error(`แนบไฟล์ ${f.name} ไม่สำเร็จ: ${up.error ?? ""}`); return; }
        }
      }
      const r = mode === "done"
        ? await transitionCapaAction(action.id, "done_pending_verify", { evidenceNote: evidence })
        : mode === "verify"
          ? await transitionCapaAction(action.id, result === "pass" ? "verified" : "in_progress", { note })
          : mode === "cancel"
            ? await transitionCapaAction(action.id, "cancelled", { note })
            : await transitionCapaAction(action.id, "in_progress", { note });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(mode === "done" ? "บันทึกว่าทำเสร็จแล้ว — รอตรวจผล" : mode === "verify" ? (result === "pass" ? "ตรวจผลแล้ว" : "ส่งกลับไปทำต่อแล้ว") : mode === "cancel" ? "ยกเลิกมาตรการแล้ว" : "เปิดทบทวนแล้ว");
      setNote(""); setFiles([]); setErrors({});
      onClose();
      router.refresh();
    });
  }

  return (
    <>
    <Dialog open={mode !== null} onOpenChange={(v) => { if (!pending) guardClose(v, (o) => { if (!o) close(); }); }}>
      <DialogContent className={NX_DIALOG}>
        {mode && (
          <>
            <DialogHeader>
              <DialogTitle>{TITLES[mode]}</DialogTitle>
              <DialogDescription>{action.title}</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="contents">
              <div className="grid gap-3">
                <FormErrorSummary ref={summaryRef} errors={errors} />

                {mode === "done" && (
                  <>
                    <Field id="f-evidence" label="หลักฐานว่าทำจริง" required error={errors.evidence} hint="เช่น เปลี่ยนแบตเตอรี่แล้ว Serial …, ใบเสร็จเลขที่ … หรือแนบรูป/ไฟล์ด้านล่าง">
                      <Textarea value={evidence} onChange={(e) => setEvidence(e.target.value)} rows={3} />
                    </Field>
                    <Field id="f-files" label="แนบไฟล์/รูปหลักฐาน" hint={`รูปหรือ PDF ไม่เกิน 10MB ต่อไฟล์${action.attachmentCount > 0 ? ` · แนบไว้แล้ว ${action.attachmentCount} ไฟล์` : ""}`}>
                      <input
                        type="file" multiple accept="image/*,application/pdf"
                        onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                        className="block w-full text-xs file:mr-3 file:min-h-9 file:rounded-lg file:border file:border-border file:bg-card file:px-3 file:text-xs"
                      />
                    </Field>
                  </>
                )}

                {mode === "verify" && (
                  <>
                    <FormPanel tone="violet">
                      <p className="text-xs font-semibold text-foreground">เกณฑ์ที่ถือว่า &ldquo;ได้ผล&rdquo;</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{action.successCriteria?.trim() || "ไม่ได้กำหนดเกณฑ์ไว้"}</p>
                      {action.evidenceNote && <p className="mt-2 text-xs text-muted-foreground"><b className="text-foreground">หลักฐานที่ผู้ทำบันทึก:</b> {action.evidenceNote}</p>}
                    </FormPanel>
                    <Field id="f-result" group label="ผลการตรวจ" required>
                      <div className="flex flex-wrap gap-2">
                        {([["pass", "ได้ผล — ผ่าน"], ["fail", "ไม่ได้ผล — ส่งกลับไปทำต่อ"]] as const).map(([v, label]) => (
                          <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs ${result === v ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
                            <input type="radio" name="verify-result" className="sr-only" checked={result === v} onChange={() => setResult(v)} />
                            {label}
                          </label>
                        ))}
                      </div>
                    </Field>
                    {earlyVerify && (
                      <FormPanel tone="warm">
                        <p className="flex items-start gap-1.5 text-xs"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ยังไม่ถึงวันตรวจผลที่กำหนด ({action.verifyAfterDateKey}) — ตรวจก่อนได้แต่ต้องอธิบายในหมายเหตุว่าทำไมไม่รอ</p>
                      </FormPanel>
                    )}
                    {selfVerify && (
                      <FormPanel tone="warm">
                        <p className="flex items-start gap-1.5 text-xs"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> คุณเป็นเจ้าของมาตรการนี้ — การตรวจผลของตัวเองจะถูกบันทึกและแสดงเป็น &ldquo;ตรวจโดยผู้ดำเนินการเอง&rdquo; ในรายงาน</p>
                      </FormPanel>
                    )}
                  </>
                )}

                {mode !== "done" && (
                  <Field
                    id="f-note" required error={errors.note}
                    label={mode === "verify" ? (result === "fail" ? "เหตุผลที่ไม่ผ่าน" : "หมายเหตุผลการตรวจ") : mode === "cancel" ? "เหตุผลที่ยกเลิก" : "เหตุผลที่เปิดทบทวนใหม่"}
                  >
                    <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
                  </Field>
                )}
              </div>
              <DialogFooter className="mt-4">
                <Button type="button" variant="ghost" onClick={() => guardClose(false, (o) => { if (!o) close(); })} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant={mode === "cancel" ? "destructive" : "primary"} loading={pending}>
                  {mode === "done" ? "บันทึกว่าทำเสร็จ" : mode === "verify" ? "บันทึกผลตรวจ" : mode === "cancel" ? "ยกเลิกมาตรการ" : "เปิดทบทวน"}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
