"use client";

import { DateTimePicker } from "@/components/ui/time-picker";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { cancelChange, decideChangeStep, recordChangeResult } from "@/lib/actions/changes";
import { CHANGE_RESULTS, CHANGE_RESULT_HINT, CHANGE_RESULT_TH, type ChangeResult } from "@/lib/changes";
import type { ChangeRow } from "@/lib/changes-server";

/** หน้าต่างของหน้ารายละเอียดใบขอเปลี่ยนแปลง — อยู่นอก .nasx (portal) ใช้ token กลาง · ข้อผิดพลาดขึ้นใต้ช่อง */

const TH_OFFSET_MS = 7 * 3600000;
const toLocalInput = (ms: number) => new Date(ms + TH_OFFSET_MS).toISOString().slice(0, 16);
const toIso = (v: string) => { const ms = new Date(`${v}:00Z`).getTime() - TH_OFFSET_MS; return Number.isFinite(ms) ? new Date(ms).toISOString() : ""; };
const FOOT = "sticky bottom-[-26px] z-[2] -mx-[26px] -mb-[26px] flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-card px-[26px] py-3.5 max-[560px]:bottom-[-20px] max-[560px]:-mx-[18px] max-[560px]:-mb-[20px] max-[560px]:px-[18px]";

function Shell({ title, sub, pending, onClose, guard, children }: {
  title: string; sub?: string; pending: boolean; onClose: () => void;
  guard: (open: boolean, onOpenChange: (open: boolean) => void) => void; children: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => { if (!pending) guard(o, (v) => { if (!v) onClose(); }); }}>
      <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[640px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
        <div className="grid gap-1">
          {sub && <small className="text-[13px] text-muted-foreground">{sub}</small>}
          <DialogTitle className="text-xl font-normal">{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** ตัดสินขั้นที่ถึงคิว — ไม่อนุมัติต้องมีเหตุผล (ผู้ขอต้องรู้ว่าต้องแก้อะไร) */
export function DecideChangeDialog({ row, approve, stepLabel, onClose }: { row: ChangeRow; approve: boolean; stepLabel: string; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const guard = useUnsavedChangesGuard(note.trim() !== "", confirm);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!approve && !note.trim()) { const msg = "กรอกเหตุผลที่ไม่อนุมัติ ผู้ขอต้องรู้ว่าต้องแก้อะไร"; setError(msg); focusFirstError({ note: msg }); return; }
    start(async () => {
      const r = await decideChangeStep({ changeId: row.id, approve, note });
      if (!r.ok) { if (r.fieldErrors?.note) setError(r.fieldErrors.note); else toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(approve ? "อนุมัติแล้ว" : "บันทึกว่าไม่อนุมัติแล้ว ผู้ขอเห็นเหตุผลในใบ");
      onClose();
      router.refresh();
    });
  }
  return (
    <>
      {dialog}
      <Shell title={approve ? `อนุมัติ ${stepLabel}` : "ไม่อนุมัติ"} sub={`${row.changeNo} · ${row.title}`} pending={pending} onClose={onClose} guard={guard}>
        <form className="contents" noValidate onSubmit={submit}>
          <Field label={approve ? "หมายเหตุ" : "เหตุผลที่ไม่อนุมัติ"} required={!approve} hint={approve ? "ไม่บังคับ" : "บันทึกไว้กับใบนี้"} error={error || undefined} id="f-note">
            <Textarea rows={3} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} />
          </Field>
          <div className={FOOT}>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => guard(false, (v) => { if (!v) onClose(); })}>ยกเลิก</Button>
            <Button type="submit" variant={approve ? "primary" : "destructive"} loading={pending}>{approve ? "อนุมัติ" : "ยืนยันไม่อนุมัติ"}</Button>
          </div>
        </form>
      </Shell>
    </>
  );
}

/** บันทึกผล (หรือแก้ผล) — ผูกเหตุขัดข้อง/RCA ที่เกิดจากงานนี้ได้ที่นี่ */
export function ChangeResultDialog({ row, nowMs, incidents, rcaCases, onClose }: {
  row: ChangeRow; nowMs: number; incidents: { id: number; label: string }[]; rcaCases: { id: number; label: string }[]; onClose: () => void;
}) {
  const router = useRouter();
  const [init] = useState(() => ({
    result: (row.result ?? "success") as ChangeResult,
    startedAt: toLocalInput(row.startedAtIso ? Date.parse(row.startedAtIso) : row.plannedMs),
    endedAt: toLocalInput(row.endedAtIso ? Date.parse(row.endedAtIso) : nowMs),
    down: String(row.actualDowntimeMinutes ?? row.downtimeMinutes),
    note: row.resultNote ?? "",
    incidentId: row.incident ? String(row.incident.id) : "",
    rcaCaseId: row.rcaCase ? String(row.rcaCase.id) : "",
  }));
  const [f, setF] = useState(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();
  const guard = useUnsavedChangesGuard(JSON.stringify(f) !== JSON.stringify(init), confirm);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  // RCA ที่ผูกอยู่แล้วอาจเก่ากว่า 60 เรื่องล่าสุด — ใส่เป็นตัวเลือกไว้เสมอ ไม่งั้นบันทึกผลแล้วหลุดเงียบ ๆ
  const rcaOptions = row.rcaCase && !rcaCases.some((x) => x.id === row.rcaCase!.id) ? [{ id: row.rcaCase.id, label: `${row.rcaCase.caseNo} · ${row.rcaCase.title}` }, ...rcaCases] : rcaCases;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.startedAt) errs.startedAt = "ระบุเวลาเริ่มจริง";
    if (!f.endedAt) errs.endedAt = "ระบุเวลาเสร็จจริง";
    if (f.startedAt && f.endedAt && f.endedAt < f.startedAt) errs.endedAt = "เวลาเสร็จต้องไม่ก่อนเวลาเริ่ม";
    if (f.down === "" || !(Number(f.down) >= 0)) errs.actualDowntimeMinutes = "ระบุนาทีที่ระบบหยุดจริง (0 = ไม่หยุด)";
    if (f.result === "rolled_back" && !f.note.trim()) errs.note = "บอกว่าเกิดอะไรขึ้นจึงต้องย้อนกลับ";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await recordChangeResult({
        changeId: row.id, result: f.result, startedAt: toIso(f.startedAt), endedAt: toIso(f.endedAt), actualDowntimeMinutes: Number(f.down),
        note: f.note, incidentId: f.incidentId ? Number(f.incidentId) : null, rcaCaseId: f.rcaCaseId ? Number(f.rcaCaseId) : null,
      });
      if (!r.ok) { if (r.fieldErrors) { setErrors(r.fieldErrors); focusFirstError(r.fieldErrors, { summaryRef }); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(f.result === "rolled_back" ? "บันทึกผลว่าย้อนกลับแล้ว ถ้ากระทบผู้ใช้ให้บันทึกเหตุขัดข้องด้วย" : "บันทึกผลแล้ว");
      onClose();
      router.refresh();
    });
  }
  return (
    <>
      {dialog}
      <Shell title={row.status === "done" ? `แก้ผล ${row.changeNo}` : `บันทึกผล ${row.changeNo}`} sub={row.title} pending={pending} onClose={onClose} guard={guard}>
        <form className="contents" noValidate onSubmit={submit}>
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <Field label="ผล" group id="f-result">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {CHANGE_RESULTS.map((k) => (
                <label key={k} className="relative block min-w-0 cursor-pointer">
                  <input type="radio" name="result" className="peer absolute h-px w-px opacity-0" checked={f.result === k} onChange={() => set("result", k)} />
                  <span className="grid h-full min-h-11 gap-1 rounded-[14px] border border-border px-3.5 py-3 text-sm peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                    {CHANGE_RESULT_TH[k]}<small className="text-[13px] leading-relaxed text-muted-foreground">{CHANGE_RESULT_HINT[k]}</small>
                  </span>
                </label>
              ))}
            </div>
          </Field>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <Field label="เริ่มจริง" required error={errors.startedAt} id="f-startedAt">
              <DateTimePicker value={f.startedAt} onChange={(nv: string) => set("startedAt", nv)} quick="past" />
            </Field>
            <Field label="เสร็จจริง" required error={errors.endedAt} id="f-endedAt">
              <DateTimePicker value={f.endedAt} onChange={(nv: string) => set("endedAt", nv)} quick="past" />
            </Field>
            <Field label="ระบบหยุดจริง (นาที)" required error={errors.actualDowntimeMinutes} id="f-actualDowntimeMinutes">
              <Input type="number" inputMode="numeric" min={0} value={f.down} onChange={(e) => set("down", e.target.value)} />
            </Field>
          </div>
          <Field label="หมายเหตุ" required={f.result === "rolled_back"} hint="เกิดอะไรขึ้น ใครทดสอบ" error={errors.note} id="f-note">
            <Textarea rows={3} value={f.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <Field label="เหตุขัดข้องที่เกิดจากงานนี้" hint="ถ้ายังไม่ได้บันทึก ไปบันทึกที่หน้าเหตุขัดข้องก่อน" id="f-incidentId">
              <Select value={f.incidentId} onChange={(e) => set("incidentId", e.target.value)}>
                <option value="">— ไม่มี —</option>
                {incidents.map((i) => <option key={i.id} value={String(i.id)}>{i.label}</option>)}
              </Select>
            </Field>
            <Field label="RCA" hint="ไม่บังคับ" id="f-rcaCaseId">
              <Select value={f.rcaCaseId} onChange={(e) => set("rcaCaseId", e.target.value)}>
                <option value="">— ไม่มี —</option>
                {rcaOptions.map((i) => <option key={i.id} value={String(i.id)}>{i.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className={FOOT}>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => guard(false, (v) => { if (!v) onClose(); })}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึกผล</Button>
          </div>
        </form>
      </Shell>
    </>
  );
}

/** ยกเลิกใบ — ต้องมีเหตุผล · ลิงก์/การ์ด LINE ที่ส่งไปแล้วใช้ไม่ได้อีก */
export function CancelChangeDialog({ row, onClose }: { row: ChangeRow; onClose: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const guard = useUnsavedChangesGuard(reason.trim() !== "", confirm);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) { setError("กรอกเหตุผลที่ยกเลิก"); focusFirstError({ reason: "กรอกเหตุผลที่ยกเลิก" }); return; }
    start(async () => {
      const r = await cancelChange(row.id, reason);
      if (!r.ok) { if (r.fieldErrors?.reason) setError(r.fieldErrors.reason); else toast.error(r.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success(`ยกเลิก ${row.changeNo} แล้ว`);
      onClose();
      router.refresh();
    });
  }
  return (
    <>
      {dialog}
      <Shell title="ยกเลิกใบขอเปลี่ยนแปลง" sub={`${row.changeNo} · ${row.title}`} pending={pending} onClose={onClose} guard={guard}>
        <form className="contents" noValidate onSubmit={submit}>
          <p className="m-0 text-sm text-muted-foreground">ใบที่ยกเลิกแล้วกลับมาใช้ไม่ได้ ลิงก์อนุมัติที่ส่งไปแล้วใช้ไม่ได้อีก ถ้าจะทำใหม่ให้ขอใบใหม่</p>
          <Field label="เหตุผลที่ยกเลิก" required error={error || undefined} id="f-reason">
            <Textarea rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} />
          </Field>
          <div className={FOOT}>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => guard(false, (v) => { if (!v) onClose(); })}>ไม่ยกเลิก</Button>
            <Button type="submit" variant="destructive" loading={pending}>ยกเลิกใบนี้</Button>
          </div>
        </form>
      </Shell>
    </>
  );
}
