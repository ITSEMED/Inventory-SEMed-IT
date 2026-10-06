"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { transitionRcaCase } from "@/lib/actions/rca";
import type { RcaStatus } from "@prisma/client";
import { NX_DIALOG } from "@/components/design/design-actions";

export type CaseTransitionKind = "back" | "close" | "cancel" | "reopen" | "restore";

const COPY: Record<CaseTransitionKind, { title: string; desc: string; to: RcaStatus; field: "reason" | "summary"; label: string; confirm: string; destructive?: boolean; success: string }> = {
  back: { title: "ย้อนกลับไปวิเคราะห์ใหม่", desc: "ใช้เมื่อพบว่าสาเหตุรากที่ยืนยันไว้ไม่ถูก — มาตรการที่ทำไปแล้วยังอยู่ แก้ไขสาเหตุแล้วยืนยันใหม่ได้", to: "analyzing", field: "reason", label: "เหตุผลที่ย้อนกลับ", confirm: "ย้อนกลับ", success: "ย้อนกลับไปขั้นวิเคราะห์แล้ว" },
  close: { title: "ปิดเรื่อง RCA", desc: "ปิดได้เมื่อมาตรการทุกข้อตรวจผลแล้วหรือยกเลิกพร้อมเหตุผล (ต้องมีอย่างน้อย 1 ข้อที่ตรวจผลผ่าน) และปิดได้เฉพาะแอดมิน", to: "closed", field: "summary", label: "สรุปผลการปิดเรื่อง", confirm: "ปิดเรื่อง", success: "ปิดเรื่องแล้ว" },
  cancel: { title: "ยกเลิกเรื่อง RCA", desc: "มาตรการที่ยังไม่จบทุกข้อจะถูกยกเลิกตามไปด้วย (ที่ตรวจผลแล้วคงไว้) — กู้เรื่องกลับมาได้ภายหลัง", to: "cancelled", field: "reason", label: "เหตุผลที่ยกเลิก", confirm: "ยกเลิกเรื่อง", destructive: true, success: "ยกเลิกเรื่องแล้ว" },
  reopen: { title: "เปิดเรื่องซ้ำ", desc: "ใช้เมื่อติดตามผลแล้วปัญหายังเกิดอยู่ — เรื่องกลับไปขั้นดำเนินมาตรการ เพิ่ม/ทบทวนมาตรการได้อีก", to: "actioning", field: "reason", label: "เหตุผลที่เปิดซ้ำ", confirm: "เปิดเรื่องซ้ำ", success: "เปิดเรื่องซ้ำแล้ว" },
  restore: { title: "กู้เรื่องที่ยกเลิก", desc: "เรื่องกลับไปขั้นวิเคราะห์ มาตรการที่ถูกยกเลิกตามเรื่องยังเป็นยกเลิกอยู่ (เปิดทบทวนทีละข้อได้)", to: "analyzing", field: "reason", label: "เหตุผลที่กู้คืน", confirm: "กู้เรื่อง", success: "กู้เรื่องแล้ว" },
};

/** เปลี่ยนสถานะเรื่องที่ต้องกรอกเหตุผล/สรุป — กติกาจริงอยู่ที่ assessCaseTransition ฝั่ง server (ปุ่มเปิดเสมอ ข้อความ error อ่านรู้เรื่อง) */
export function CaseTransitionDialog({ caseId, kind, onClose }: { caseId: number; kind: CaseTransitionKind | null; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(kind !== null && text.trim() !== "", confirm);
  const c = kind ? COPY[kind] : null;

  function close() { setText(""); setErrors({}); onClose(); }

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!kind || !c) return;
    const errs: Record<string, string> = {};
    if (!text.trim()) errs.text = c.field === "summary" ? "กรอกสรุปผลการปิดเรื่อง (สาเหตุรากถูกแก้แล้วจริงหรือไม่)" : "กรอกเหตุผลของการเปลี่ยนสถานะนี้";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await transitionRcaCase(caseId, c.to, c.field === "summary" ? { closeSummary: text, reason: null } : { reason: text });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(c.success);
      close();
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open={kind !== null} onOpenChange={(v) => { if (!pending) guardClose(v, (o) => { if (!o) close(); }); }}>
        <DialogContent className={NX_DIALOG}>
          {c && (
            <>
              <DialogHeader>
                <DialogTitle>{c.title}</DialogTitle>
                <DialogDescription>{c.desc}</DialogDescription>
              </DialogHeader>
              <form onSubmit={submit} className="contents">
                <div className="grid gap-3">
                  <FormErrorSummary ref={summaryRef} errors={errors} />
                  <Field id="f-text" label={c.label} required error={errors.text}>
                    <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} />
                  </Field>
                </div>
                <DialogFooter className="mt-4">
                  <Button type="button" variant="ghost" onClick={() => guardClose(false, (o) => { if (!o) close(); })} disabled={pending}>ยกเลิก</Button>
                  <Button type="submit" variant={c.destructive ? "destructive" : "primary"} loading={pending}>{c.confirm}</Button>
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
