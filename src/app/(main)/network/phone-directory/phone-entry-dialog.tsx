"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import type { DepartmentOption, SiteOption, PhoneEntry } from "./types";

export type PhoneEntryDraft = {
  number: string;
  kind: "โทรตั้งโต๊ะ" | "มือถือ" | "ซิมเราเตอร์" | "อื่นๆ";
  label: string;
  departmentId: number | null;
  siteId: number | null;
  note: string;
};

// "มือถือ"/"ซิมเราเตอร์" ย้ายไปจัดการที่ Sim model แล้ว (ดู sim-section.tsx/sim-dialog.tsx) —
// เบอร์ลอยที่ยังพิมพ์เองได้ที่นี่เหลือแค่เบอร์ตั้งโต๊ะ/อื่นๆ ที่ไม่ใช่ซิมจริงๆ
const KINDS: PhoneEntryDraft["kind"][] = ["โทรตั้งโต๊ะ", "อื่นๆ"];

const BLANK: PhoneEntryDraft = { number: "", kind: "โทรตั้งโต๊ะ", label: "", departmentId: null, siteId: null, note: "" };

function draftFromInitial(initial: PhoneEntry | null): PhoneEntryDraft {
  return initial
    ? { number: initial.number, kind: initial.kind, label: initial.deviceName ?? "", departmentId: initial.departmentId ?? null, siteId: initial.siteId ?? null, note: initial.note ?? "" }
    : BLANK;
}

/** ฟอร์มเพิ่ม/แก้ "เบอร์ลอย" (PhoneDirectoryEntry) — เบอร์ที่ผูก asset แก้ที่หน้าอุปกรณ์เต็มแทน (ผู้ใช้แจ้ง 2569-08-20) */
export function PhoneEntryDialog({
  open, onOpenChange, initial, departments, sites, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: PhoneEntry | null;
  departments: DepartmentOption[];
  sites: SiteOption[];
  onSubmit: (draft: PhoneEntryDraft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<PhoneEntryDraft>(BLANK);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (!open) return;
    setDraft(draftFromInitial(initial));
    setErrors({});
  }, [open, initial]);

  const isDirty = open && JSON.stringify(draft) !== JSON.stringify(draftFromInitial(initial));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!draft.number.trim()) errs.number = "กรุณากรอกเบอร์";
    if (!draft.label.trim()) errs.label = "กรุณาระบุชื่อ/คำอธิบายเบอร์";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => { await onSubmit(draft); });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DIALOG}>
        <DialogHeader><DialogTitle>{initial ? "แก้ไขเบอร์" : "เพิ่มเบอร์ลอย (ไม่ผูกอุปกรณ์)"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="f-number" label="เบอร์" required error={errors.number}><Input value={draft.number} onChange={(e) => setDraft((d) => ({ ...d, number: e.target.value }))} placeholder="เช่น 02-123-4567 ต่อ 101" /></Field>
            <Field label="ประเภท">
              <Select value={draft.kind} onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as PhoneEntryDraft["kind"] }))}>
                {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
            </Field>
          </div>
          <Field id="f-label" label="ชื่อ/คำอธิบายเบอร์" required error={errors.label} hint='เช่น "เบอร์กลางแผนกต้อนรับ"'>
            <Input value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="แผนก" hint="ไม่บังคับ">
              <Select value={draft.departmentId ?? ""} onChange={(e) => setDraft((d) => ({ ...d, departmentId: e.target.value ? Number(e.target.value) : null }))}>
                <option value="">— ไม่ระบุแผนก —</option>
                {departments.map((dp) => <option key={dp.id} value={dp.id}>{dp.code} — {dp.name}</option>)}
              </Select>
            </Field>
            <Field label="สาขา" hint="ไม่บังคับ">
              <Select value={draft.siteId ?? ""} onChange={(e) => setDraft((d) => ({ ...d, siteId: e.target.value ? Number(e.target.value) : null }))}>
                <option value="">— ไม่ระบุสาขา —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} rows={2} /></Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>{initial ? "บันทึก" : "เพิ่ม"}</Button>
        </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
