"use client";

import { TimePicker } from "@/components/ui/time-picker";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { focusFirstError } from "@/lib/focus-first-error";
import { HOLD_REASONS, HOLD_REASON_TH, validateRound, type HoldReason, type RoundOutcome } from "@/lib/utils/visit-round";
import { VISIT_KIND_LABEL } from "@/lib/maintenance-status";
import { shortDateYear } from "@/lib/maintenance/visit-view.pure";
import { addVisitRound, updateVisitRound, signVisitRound, updateVisitHeader, setVisitCompletedDate } from "@/lib/actions/maintenance-visits";
import { listTechnicianNames } from "@/lib/actions/lookups";
import { NX_DIALOG } from "@/components/design/design-actions";
import type { VisitRound } from "./visit-rounds";

/**
 * หน้าต่างของหน้า "ช่างเข้าซ่อมบำรุง" ธีม nx — เพิ่ม/แก้รอบ, ให้ช่างเซ็น, แก้ข้อมูลใบงาน
 * ใช้ทั้งหน้ารายการ (ปุ่มขั้นถัดไปของแถว) และหน้าใบงาน จึงอยู่ไฟล์เดียวกัน ไม่ให้สองหน้าบันทึกไม่เท่ากัน
 * หน้าต่างถูก portal ออกนอก .nasx — จัดหน้าด้วย Tailwind + ตัวควบคุมกลาง (สีกลางมาจากกฎท้าย nx-theme.css)
 */

export type RoundDraft = {
  visitDate: string;
  scheduledTime: string;
  startTime: string;
  endTime: string;
  technicianName: string;
  outcome: RoundOutcome;
  holdReason: HoldReason;
  holdNote: string;
  note: string;
};

const toDraft = (r: VisitRound): RoundDraft => ({
  visitDate: r.visitDate.slice(0, 10), scheduledTime: r.scheduledTime ?? "", startTime: r.startTime ?? "", endTime: r.endTime ?? "",
  technicianName: r.technicianName ?? "", outcome: r.outcome, holdReason: r.holdReason ?? "parts", holdNote: r.holdNote ?? "", note: r.note ?? "",
});
const emptyDraft = (visitDate: string): RoundDraft => ({
  visitDate, scheduledTime: "", startTime: "", endTime: "", technicianName: "", outcome: "hold", holdReason: "parts", holdNote: "", note: "",
});
const toInput = (d: RoundDraft) => ({
  visitDate: d.visitDate, scheduledTime: d.scheduledTime || null, startTime: d.startTime || null, endTime: d.endTime || null,
  technicianName: d.technicianName || null, outcome: d.outcome,
  holdReason: d.outcome === "hold" ? d.holdReason : null, holdNote: d.holdNote || null, note: d.note || null,
});

/** กติกาอยู่ที่ validateRound (ฝั่ง server ตรวจซ้ำด้วยฟังก์ชันเดียวกัน) — ที่นี่แค่ชี้ว่าข้อความนั้นเป็นของช่องไหน */
function roundErrors(d: RoundDraft): Record<string, string> {
  const msg = validateRound(toInput(d));
  if (!msg) return {};
  const key = msg.includes("เวลานัด") ? "scheduledTime"
    : msg.includes("เวลาออก") ? "endTime"
    : msg.includes("เวลาเข้า") ? "startTime"
    : msg.includes("อื่นๆ") ? "holdNote"
    : msg.includes("ค้าง") ? "holdReason" : "visitDate";
  return { [key]: msg };
}

function useTechnicianNames(): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { listTechnicianNames().then(setNames).catch(() => {}); }, []);
  return names;
}

/** เพิ่มรอบใหม่ (ไม่ส่ง round) หรือแก้รอบเดิม · preset = ค่าที่เติมให้ล่วงหน้าจากปุ่มขั้นถัดไป เช่น เวลาเข้า = ตอนนี้ */
export function RoundDialog({ visitId, round, roundNo, defaultDate, preset, title, onClose }: {
  visitId: number;
  round?: VisitRound;
  /** เลขรอบที่จะแสดงในหัวหน้าต่าง */
  roundNo: number;
  defaultDate: string;
  preset?: Partial<RoundDraft>;
  title?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [base] = useState<RoundDraft>(() => ({ ...(round ? toDraft(round) : emptyDraft(defaultDate)), ...preset }));
  const [d, setD] = useState<RoundDraft>(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const technicianNames = useTechnicianNames();
  const set = <K extends keyof RoundDraft>(k: K, v: RoundDraft[K]) => { setD((p) => ({ ...p, [k]: v })); setErrors({}); };

  // ค่าที่เติมให้ล่วงหน้านับเป็นการแก้ไขแล้ว — ปิดหน้าต่างโดยไม่บันทึกต้องถามก่อน
  const dirty = JSON.stringify(d) !== JSON.stringify(round ? toDraft(round) : emptyDraft(defaultDate));
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(dirty, confirm);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = roundErrors(d);
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = round ? await updateVisitRound(round.id, toInput(d)) : await addVisitRound(visitId, toInput(d));
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(round ? `บันทึกรอบที่ ${roundNo} แล้ว` : "เพิ่มรอบเข้างานแล้ว");
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DIALOG} max-h-[90dvh] overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle>{title ?? (round ? `แก้ไขรอบที่ ${roundNo}` : `เพิ่มรอบที่ ${roundNo}`)}</DialogTitle>
            <DialogDescription>หนึ่งรอบคือช่างเข้าหน้างานหนึ่งครั้ง เวลาที่ยังไม่รู้เว้นไว้ก่อนได้</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field id="f-visitDate" label="วันที่ช่างเข้า" required error={errors.visitDate}>
                <DatePicker value={d.visitDate} onChange={(v) => set("visitDate", v)} clearable={false} />
              </Field>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field id="f-scheduledTime" label="เวลานัด" error={errors.scheduledTime}>
                  <TimePicker value={d.scheduledTime} onChange={(nv: string) => set("scheduledTime", nv)} />
                </Field>
                <Field id="f-startTime" label="เข้าจริง" error={errors.startTime}>
                  <TimePicker value={d.startTime} onChange={(nv: string) => set("startTime", nv)} />
                </Field>
                <Field id="f-endTime" label="ออก" error={errors.endTime}>
                  <TimePicker value={d.endTime} onChange={(nv: string) => set("endTime", nv)} />
                </Field>
              </div>
              <Field id="f-technicianName" label="ชื่อช่างที่มารอบนี้" hint="เว้นได้ถ้ายังไม่รู้">
                <Combobox value={d.technicianName} onChange={(v) => set("technicianName", v)} options={technicianNames} placeholder="เลือกหรือพิมพ์ชื่อช่าง" />
              </Field>
              <Field id="f-outcome" label="ผลของรอบนี้">
                <Select value={d.outcome} onChange={(e) => set("outcome", e.target.value as RoundOutcome)}>
                  <option value="hold">ค้างต่อ ต้องมาอีกรอบ</option>
                  <option value="done">จบงานในรอบนี้</option>
                </Select>
              </Field>
              {d.outcome === "hold" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field id="f-holdReason" label="ค้างเพราะอะไร" required error={errors.holdReason}>
                    <Select value={d.holdReason} onChange={(e) => set("holdReason", e.target.value as HoldReason)}>
                      {HOLD_REASONS.map((k) => <option key={k} value={k}>{HOLD_REASON_TH[k]}</option>)}
                    </Select>
                  </Field>
                  <Field id="f-holdNote" label="อธิบายเพิ่ม" required={d.holdReason === "other"} error={errors.holdNote}>
                    <Input value={d.holdNote} maxLength={300} onChange={(e) => set("holdNote", e.target.value)} placeholder={d.holdReason === "parts" ? "เช่น รอจอ 24 นิ้ว สั่งแล้ว 1 ก.พ." : "รายละเอียด"} />
                  </Field>
                </div>
              )}
              <Field id="f-note" label="งานที่ทำในรอบนี้">
                <Input value={d.note} maxLength={300} onChange={(e) => set("note", e.target.value)} placeholder="เช่น ถอดเครื่องตรวจ พบพัดลมเสีย" />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{round ? "บันทึกรอบ" : "เพิ่มรอบ"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}

/** ให้ช่างเซ็นรับงานของรอบ — ลายเซ็นผูกกับรอบ และ server เก็บเวลาที่เซ็น */
export function SignRoundDialog({ round, onClose }: { round: VisitRound; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(round.technicianName ?? "");
  const [nameError, setNameError] = useState<string | undefined>();
  const technicianNames = useTechnicianNames();

  function save(signature: string) {
    if (!name.trim()) { setNameError("กรอกชื่อช่างที่เซ็นก่อนบันทึกลายเซ็น"); focusFirstError({ signName: "x" }); return; }
    start(async () => {
      const r = await signVisitRound(round.id, signature, name);
      if (!r.success) { toast.error(r.error ?? "บันทึกลายเซ็นไม่สำเร็จ"); return; }
      toast.success(`บันทึกลายเซ็นรอบที่ ${round.roundNo} แล้ว`);
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <DialogContent className={`${NX_DIALOG} max-h-[90dvh] overflow-y-auto`}>
        <DialogHeader>
          <DialogTitle>ช่างเซ็นรับงาน รอบที่ {round.roundNo}</DialogTitle>
          <DialogDescription>{shortDateYear(round.visitDate.slice(0, 10))} · ยื่นจอให้ช่างเซ็นในกรอบด้านล่าง</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field id="f-signName" label="ชื่อช่างที่เซ็น" required error={nameError}>
            <Combobox value={name} onChange={(v) => { setName(v); setNameError(undefined); }} options={technicianNames} placeholder="เลือกหรือพิมพ์ชื่อช่าง" />
          </Field>
          <SignaturePad onSave={save} />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>ยกเลิก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** แก้ข้อมูลหัวใบงาน: ร้าน ประเภทงาน วันจบงาน */
export function VisitHeaderDialog({ visit, vendorNames, onClose }: {
  visit: { id: number; kind: "corrective" | "preventive"; vendorName: string | null; completedDate: string | null };
  vendorNames: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const base = { kind: visit.kind, vendorName: visit.vendorName ?? "", completedDate: visit.completedDate?.slice(0, 10) ?? "" };
  const [v, setV] = useState(base);
  const dirty = JSON.stringify(v) !== JSON.stringify(base);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(dirty, confirm);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dirty) { onClose(); return; }
    start(async () => {
      if (v.kind !== base.kind || v.vendorName !== base.vendorName) {
        const r = await updateVisitHeader(visit.id, { kind: v.kind, vendorName: v.vendorName || null });
        if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      }
      if (v.completedDate !== base.completedDate) {
        const r = await setVisitCompletedDate(visit.id, v.completedDate || null);
        if (!r.success) { toast.error(r.error ?? "บันทึกวันจบงานไม่สำเร็จ"); return; }
      }
      toast.success("บันทึกข้อมูลใบงานแล้ว");
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader>
            <DialogTitle>แก้ไขข้อมูลใบงาน</DialogTitle>
            <DialogDescription>วันจบงานแยกจากวันที่ช่างเข้า เผื่องานที่รอของหรือเข้าหลายรอบ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <Field id="f-vendorName" label="ร้าน / บริษัท">
                <Combobox value={v.vendorName} onChange={(x) => setV((p) => ({ ...p, vendorName: x }))} options={vendorNames} allowCreate openDirection="down" />
              </Field>
              <Field id="f-kind" label="ประเภทงาน">
                <Select value={v.kind} onChange={(e) => setV((p) => ({ ...p, kind: e.target.value as typeof p.kind }))}>
                  <option value="corrective">{VISIT_KIND_LABEL.corrective}</option>
                  <option value="preventive">{VISIT_KIND_LABEL.preventive}</option>
                </Select>
              </Field>
              <Field id="f-completedDate" label="วันจบงาน" hint="เว้นว่างได้ถ้ายังไม่จบ">
                <DatePicker value={v.completedDate} onChange={(x) => setV((p) => ({ ...p, completedDate: x }))} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}

/** เวลาปัจจุบันตามเวลาไทยเป็น "HH:mm" — ใช้เติมช่องเวลาเข้า/ออกตอนกดปุ่มขั้นถัดไป */
export function thNowHM(): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

export type StepRequest = { visitId: number; rounds: VisitRound[]; action: "add" | "start" | "move" | "end" | "sign"; todayKey: string };

/**
 * หน้าต่างของ "ขั้นถัดไป" — แปลง action จาก visitWait() เป็นหน้าต่างที่ตรงกัน
 * (ปุ่มของแถวในหน้ารายการ และปุ่มหลักของหน้าใบงาน เรียกตัวเดียวกัน)
 */
export function VisitStepDialog({ request, onClose }: { request: StepRequest | null; onClose: () => void }) {
  if (!request) return null;
  const { visitId, rounds, action, todayKey } = request;
  const last = rounds[rounds.length - 1];
  if (action === "add" || !last) {
    return <RoundDialog visitId={visitId} roundNo={rounds.length + 1} defaultDate={last?.visitDate.slice(0, 10) ?? todayKey} onClose={onClose} />;
  }
  if (action === "sign") return <SignRoundDialog round={last} onClose={onClose} />;
  const isToday = last.visitDate.slice(0, 10) === todayKey;
  const props = action === "start"
    ? { title: `บันทึกเวลาเข้า รอบที่ ${last.roundNo}`, preset: { startTime: thNowHM() } }
    : action === "end"
      ? { title: `บันทึกเวลาออก รอบที่ ${last.roundNo}`, preset: isToday ? { endTime: thNowHM() } : undefined }
      : { title: `เลื่อนนัด รอบที่ ${last.roundNo}`, preset: undefined };
  return <RoundDialog visitId={visitId} round={last} roundNo={last.roundNo} defaultDate={todayKey} onClose={onClose} {...props} />;
}
