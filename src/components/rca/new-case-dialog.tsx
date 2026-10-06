"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { createRcaCase } from "@/lib/actions/rca";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn } from "@/lib/utils";

export type RcaPrefill = {
  title?: string;
  problem?: string;
  assetId?: number | null;
  assetLabel?: string | null;
  repairTicketId?: number | null;
  repairRequestId?: number | null;
  incidentId?: number | null;
  problemNoteId?: number | null;
  parentCaseId?: number | null;
};

/**
 * เปิดเรื่อง RCA ใหม่ — ใช้ร่วมหลายทางเข้า (หน้า /rca, การ์ด "ควรทำ RCA", หน้าอุปกรณ์/ใบซ่อม/เหตุขัดข้อง)
 * ข้อมูลที่ต้องกรอกมีแค่ ชื่อเรื่อง + ปัญหา + ผู้รับผิดชอบ (5 Why/ก้างปลา กรอกต่อในหน้าเรื่อง ไม่บังคับก่อนเริ่ม)
 * ลิงก์ต้นเรื่องมากับ prefill (ผู้ใช้เห็นแต่แก้ไม่ได้ในฟอร์มนี้) · ปุ่มเปิดเสมอ + guard ฝั่ง server (DESIGN.md §7)
 */
export function NewRcaCaseDialog({
  owners, meEmail, prefill, label = "เปิดเรื่อง RCA", variant = "primary", size = "sm", className, nx,
}: {
  owners: { email: string; name: string }[];
  meEmail: string | null;
  prefill?: RcaPrefill;
  label?: string;
  variant?: "primary" | "outline" | "ghost";
  size?: "sm" | "default";
  className?: string;
  /** หน้าในธีม nx: ปุ่มเปิดเป็น .nxr-btn และหน้าต่างใช้ฟอนต์ของธีม (variant/size ไม่มีผล) */
  nx?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const initialOwner = owners.find((o) => o.email.toLowerCase() === meEmail?.toLowerCase())?.email ?? owners[0]?.email ?? "";
  const [title, setTitle] = useState(prefill?.title ?? "");
  const [problem, setProblem] = useState(prefill?.problem ?? "");
  const [ownerEmail, setOwnerEmail] = useState(initialOwner);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty = open && (title !== (prefill?.title ?? "") || problem !== (prefill?.problem ?? "") || ownerEmail !== initialOwner);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรอกชื่อเรื่อง";
    if (!problem.trim()) errs.problem = "อธิบายปัญหาที่เกิดขึ้น";
    if (!ownerEmail) errs.owner = "เลือกผู้รับผิดชอบ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await createRcaCase({
        title, problem, ownerEmail,
        assetId: prefill?.assetId ?? null, repairTicketId: prefill?.repairTicketId ?? null, repairRequestId: prefill?.repairRequestId ?? null,
        incidentId: prefill?.incidentId ?? null, problemNoteId: prefill?.problemNoteId ?? null, parentCaseId: prefill?.parentCaseId ?? null,
      });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`เปิดเรื่อง ${r.caseNo} แล้ว`);
      setOpen(false);
      router.push(`/rca/${r.caseNo}`);
    });
  }

  const linked = [
    prefill?.assetLabel && `เครื่อง: ${prefill.assetLabel}`,
    prefill?.repairTicketId && "ผูกกับใบซ่อม",
    prefill?.repairRequestId && "ผูกกับคำร้อง",
    prefill?.incidentId && "ผูกกับเหตุขัดข้อง",
    prefill?.problemNoteId && "ผูกกับโน้ตสาเหตุที่แท้จริง",
    prefill?.parentCaseId && "เกิดซ้ำหลังปิดเรื่องเดิม",
  ].filter(Boolean) as string[];

  return (
    <>
      {nx ? (
        <button type="button" className={cn("nxr-btn", className)} onClick={() => setOpen(true)}><Plus aria-hidden="true" />{label}</button>
      ) : (
        <Button variant={variant} size={size} className={className ?? "gap-1.5 text-xs"} onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {label}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={nx ? NX_DIALOG : undefined}>
          <DialogHeader>
            <DialogTitle>เปิดเรื่อง RCA ใหม่</DialogTitle>
            <DialogDescription>กรอกแค่ชื่อเรื่อง ปัญหา และผู้รับผิดชอบก่อน — 5 Why / ก้างปลา / สาเหตุราก กรอกต่อในหน้าเรื่อง</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              {linked.length > 0 && (
                <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">{linked.join(" · ")}</p>
              )}
              <Field id="f-title" label="ชื่อเรื่อง" required error={errors.title}>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="เช่น UPS ห้องเซิร์ฟเวอร์เสียซ้ำ" />
              </Field>
              <Field id="f-problem" label="ปัญหาที่เกิดขึ้น" required error={errors.problem} hint="เกิดอะไร ที่ไหน เมื่อไร กระทบใคร">
                <Textarea value={problem} onChange={(e) => setProblem(e.target.value)} rows={4} />
              </Field>
              <Field id="f-owner" label="ผู้รับผิดชอบเรื่องนี้" required error={errors.owner}>
                <Select value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)}>
                  {owners.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
                </Select>
              </Field>
            </div>
            <DialogFooter className="mt-4">
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เปิดเรื่อง</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
