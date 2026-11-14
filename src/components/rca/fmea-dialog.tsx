"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Plus, Trash2, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { deleteFmeaItem, openRcaFromFmea, reassessFmeaItem, saveFmeaItem, unlinkFmeaRca } from "@/lib/actions/fmea";
import { DETECTION_HINT, FMEA_SCALE, OCCURRENCE_HINT, SEVERITY_HINT, rpnOf, validateFmeaDraft } from "@/lib/rca/fmea.pure";
import type { FmeaRow } from "@/lib/fmea-query";
import { NX_DIALOG } from "@/components/design/design-actions";

const SCORES = Array.from({ length: FMEA_SCALE.max }, (_, i) => String(i + 1));

type Form = {
  system: string; failureMode: string; effect: string; cause: string; currentControls: string;
  severity: string; occurrence: string; detection: string; ownerEmail: string;
};

const blank = (owner: string): Form => ({ system: "", failureMode: "", effect: "", cause: "", currentControls: "", severity: "5", occurrence: "5", detection: "5", ownerEmail: owner });
const fromRow = (r: FmeaRow): Form => ({
  system: r.system, failureMode: r.failureMode, effect: r.effect, cause: r.cause ?? "", currentControls: r.currentControls ?? "",
  severity: String(r.severity), occurrence: String(r.occurrence), detection: String(r.detection), ownerEmail: r.ownerEmail,
});

/** เพิ่ม/แก้รายการ FMEA — ไม่ส่ง `row` = เพิ่มใหม่ · เปิดจากปุ่ม (trigger) หรือควบคุมจากภายนอกผ่าน open/onOpenChange (คลิกแถวตาราง) */
export function FmeaDialog({ owners, meEmail, row, open: openProp, onOpenChange, canEdit, canDelete, canCreateRca }: {
  owners: { email: string; name: string }[];
  meEmail: string | null;
  row?: FmeaRow | null;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  canEdit: boolean;
  canDelete: boolean;
  canCreateRca: boolean;
}) {
  const router = useRouter();
  const controlled = openProp !== undefined;
  const [openState, setOpenState] = useState(false);
  const open = controlled ? openProp : openState;
  const setOpen = (o: boolean) => (controlled ? onOpenChange?.(o) : setOpenState(o));
  const [pending, start] = useTransition();
  const initialOwner = row?.ownerEmail ?? owners.find((o) => o.email.toLowerCase() === meEmail?.toLowerCase())?.email ?? owners[0]?.email ?? "";
  const initial = row ? fromRow(row) : blank(initialOwner);
  const [v, setV] = useState<Form>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [afterO, setAfterO] = useState(String(row?.afterOccurrence ?? row?.occurrence ?? 5));
  const [afterD, setAfterD] = useState(String(row?.afterDetection ?? row?.detection ?? 5));
  const [afterNote, setAfterNote] = useState(row?.afterNote ?? "");
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && canEdit && JSON.stringify(v) !== JSON.stringify(initial);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = (k: keyof Form, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };
  const rpn = rpnOf(Number(v.severity) || 0, Number(v.occurrence) || 0, Number(v.detection) || 0);

  function save(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validateFmeaDraft({ ...v });
    if (!v.ownerEmail) errs.ownerEmail = "เลือกผู้รับผิดชอบ";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await saveFmeaItem({ ...v, severity: Number(v.severity), occurrence: Number(v.occurrence), detection: Number(v.detection) }, row?.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(row ? "บันทึกแล้ว" : "เพิ่มรายการ FMEA แล้ว");
      setOpen(false);
      if (!row) setV(blank(initialOwner));
      router.refresh();
    });
  }

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string, close = false) {
    start(async () => {
      const r = await fn();
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(okMsg);
      if (close) setOpen(false);
      router.refresh();
    });
  }

  async function onDelete() {
    if (!row) return;
    const ok = await confirm({ title: "ลบรายการ FMEA นี้?", description: `"${row.failureMode}" จะถูกลบถาวร (เรื่อง RCA ที่ผูกไว้ไม่ถูกลบ)`, confirmLabel: "ลบ", tone: "destructive" });
    if (ok) run(() => deleteFmeaItem(row.id), "ลบแล้ว", true);
  }

  async function onOpenRca() {
    if (!row) return;
    start(async () => {
      const r = await openRcaFromFmea(row.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`เปิดเรื่อง ${r.caseNo} แล้ว`);
      setOpen(false);
      router.push(`/rca/${r.caseNo}`);
    });
  }

  function reassess() {
    if (!row) return;
    const errs = validateFmeaDraft({ ...fromRow(row), afterOccurrence: afterO, afterDetection: afterD });
    const e2: Record<string, string> = {};
    if (errs.afterOccurrence) e2.afterOccurrence = errs.afterOccurrence;
    if (errs.afterDetection) e2.afterDetection = errs.afterDetection;
    setErrors((p) => ({ ...p, ...e2, afterOccurrence: e2.afterOccurrence ?? "", afterDetection: e2.afterDetection ?? "" }));
    if (Object.keys(e2).length > 0) { focusFirstError(e2, { summaryRef }); return; }
    run(() => reassessFmeaItem(row.id, { afterOccurrence: Number(afterO), afterDetection: Number(afterD), note: afterNote }), "บันทึกการประเมินใหม่แล้ว");
  }

  const ro = !canEdit;
  const afterRpnPreview = rpnOf(Number(v.severity) || 0, Number(afterO) || 0, Number(afterD) || 0);

  return (
    <>
      {!controlled && (
        <button type="button" className="nxr-btn" onClick={() => setOpen(true)}>
          <Plus aria-hidden="true" />เพิ่มรายการ FMEA
        </button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpen); }}>
        <DialogContent className={`${NX_DIALOG} max-h-[90vh] overflow-y-auto sm:max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>{row ? "รายการ FMEA" : "เพิ่มรายการ FMEA"}</DialogTitle>
            <DialogDescription>ประเมินความเสี่ยงของระบบ/พื้นที่: อะไรอาจพัง → กระทบอะไร → ให้คะแนน 1–10 ทั้ง 3 ด้าน (RPN = คูณกัน ยิ่งสูงยิ่งต้องรีบจัดการ)</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="f-system" label="ระบบ / พื้นที่ที่วิเคราะห์" required error={errors.system}>
                  <Input value={v.system} onChange={(e) => set("system", e.target.value)} maxLength={150} placeholder="เช่น เครือข่ายอาคาร 111 / ระบบ HIS" disabled={ro} />
                </Field>
                <Field id="f-ownerEmail" label="ผู้รับผิดชอบ" required error={errors.ownerEmail}>
                  <Select value={v.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} disabled={ro}>
                    {owners.map((o) => <option key={o.email} value={o.email}>{o.name}</option>)}
                  </Select>
                </Field>
              </div>
              <Field id="f-failureMode" label="โหมดล้มเหลว (สิ่งที่อาจพัง)" required error={errors.failureMode}>
                <Input value={v.failureMode} onChange={(e) => set("failureMode", e.target.value)} maxLength={300} placeholder="เช่น สวิตช์หลักดับกะทันหัน" disabled={ro} />
              </Field>
              <Field id="f-effect" label="ผลกระทบเมื่อเกิดเหตุ" required error={errors.effect}>
                <Textarea value={v.effect} onChange={(e) => set("effect", e.target.value)} rows={2} placeholder="เช่น ทั้งอาคารใช้ระบบไม่ได้ ผู้ป่วยรอคิวนาน" disabled={ro} />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field id="f-cause" label="สาเหตุที่เป็นไปได้" error={errors.cause}>
                  <Textarea value={v.cause} onChange={(e) => set("cause", e.target.value)} rows={2} disabled={ro} />
                </Field>
                <Field id="f-currentControls" label="มาตรการควบคุมที่มีอยู่ตอนนี้" error={errors.currentControls}>
                  <Textarea value={v.currentControls} onChange={(e) => set("currentControls", e.target.value)} rows={2} placeholder="เช่น มี UPS สำรอง 30 นาที" disabled={ro} />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field id="f-severity" label="ความรุนแรง (S)" required error={errors.severity} hint={SEVERITY_HINT}>
                  <Select value={v.severity} onChange={(e) => set("severity", e.target.value)} disabled={ro}>{SCORES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                </Field>
                <Field id="f-occurrence" label="โอกาสเกิด (O)" required error={errors.occurrence} hint={OCCURRENCE_HINT}>
                  <Select value={v.occurrence} onChange={(e) => set("occurrence", e.target.value)} disabled={ro}>{SCORES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                </Field>
                <Field id="f-detection" label="การตรวจพบ (D)" required error={errors.detection} hint={DETECTION_HINT}>
                  <Select value={v.detection} onChange={(e) => set("detection", e.target.value)} disabled={ro}>{SCORES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                </Field>
              </div>
              <p className="text-sm text-muted-foreground">RPN = {v.severity} × {v.occurrence} × {v.detection} = <strong className="tabular-nums text-foreground">{rpn}</strong></p>

              {row && (
                <FormPanel tone="violet" title="มาตรการ (CAPA) และการประเมินใหม่">
                  {row.rcaCase ? (
                    <div className="space-y-2 text-sm">
                      <p>
                        เรื่อง <Link href={`/rca/${row.rcaCase.caseNo}`} className="font-mono text-primary hover:underline">{row.rcaCase.caseNo}</Link>
                        {" "}— มาตรการตรวจผลแล้ว {row.rcaCase.capaVerified}/{row.rcaCase.capaTotal}
                      </p>
                      {canEdit && (
                        <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => run(() => unlinkFmeaRca(row.id), "ถอดการผูกแล้ว")} disabled={pending}>
                          <Unlink className="h-3.5 w-3.5" aria-hidden="true" /> ถอดการผูกเรื่อง RCA
                        </Button>
                      )}
                      {canEdit && (
                        <div className="space-y-2 border-t border-border/70 pt-2">
                          <p className="text-xs text-muted-foreground">หลังมาตรการได้ผล ประเมินโอกาสเกิดและการตรวจพบใหม่ (ความรุนแรงคงเดิม) — ทำได้เมื่อมีมาตรการที่ตรวจผลแล้วอย่างน้อย 1 ข้อ</p>
                          <div className="grid grid-cols-2 gap-3">
                            <Field id="f-afterOccurrence" label="O ใหม่" error={errors.afterOccurrence}>
                              <Select value={afterO} onChange={(e) => { setAfterO(e.target.value); setErrors((p) => ({ ...p, afterOccurrence: "" })); }}>{SCORES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                            </Field>
                            <Field id="f-afterDetection" label="D ใหม่" error={errors.afterDetection}>
                              <Select value={afterD} onChange={(e) => { setAfterD(e.target.value); setErrors((p) => ({ ...p, afterDetection: "" })); }}>{SCORES.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
                            </Field>
                          </div>
                          <Field id="f-afterNote" label="หมายเหตุการประเมินใหม่">
                            <Input value={afterNote} onChange={(e) => setAfterNote(e.target.value)} placeholder="เช่น ติดตั้ง UPS เพิ่ม + ระบบแจ้งเตือนไฟดับ" />
                          </Field>
                          <p className="text-sm text-muted-foreground">RPN ใหม่ = {v.severity} × {afterO} × {afterD} = <strong className="tabular-nums text-foreground">{afterRpnPreview}</strong> (เดิม {row.rpn})</p>
                          <Button type="button" variant="outline" size="sm" onClick={reassess} loading={pending} className="text-xs">บันทึกการประเมินใหม่</Button>
                          {row.reassessedAt && row.afterRpn != null && (
                            <p className="text-xs text-muted-foreground">ประเมินล่าสุดโดย {row.reassessedByName ?? "-"} — RPN {row.rpn} → {row.afterRpn}</p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 text-sm">
                      <p className="text-muted-foreground">ยังไม่มีเรื่อง RCA/มาตรการรองรับความเสี่ยงนี้</p>
                      {canCreateRca && (
                        <Button type="button" variant="outline" size="sm" className="text-xs" onClick={onOpenRca} loading={pending}>เปิดเรื่อง RCA เพื่อกำหนดมาตรการ</Button>
                      )}
                    </div>
                  )}
                </FormPanel>
              )}
            </div>
            <DialogFooter className="mt-4 gap-2 sm:justify-between">
              <div>
                {row && canDelete && (
                  <Button type="button" variant="ghost" className="gap-1.5 text-xs text-destructive" onClick={onDelete} disabled={pending}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบ
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>{canEdit ? "ยกเลิก" : "ปิด"}</Button>
                {canEdit && <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>}
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
