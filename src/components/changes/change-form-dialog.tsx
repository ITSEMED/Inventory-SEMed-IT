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
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { saveChange } from "@/lib/actions/changes";
import {
  APPROVAL_ROLE_TH, CHANGE_TYPES, CHANGE_TYPE_HINT, CHANGE_TYPE_TH, IMPACT_TH, LIKELIHOOD_TH, RISK_TH, approvalChain, changeRisk, dropRepeatApprovers,
  type ChangeType, type Level,
} from "@/lib/changes";
import type { ChangeRow, ChangeSystemRow, PersonOption } from "@/lib/changes-server";

export type ChangeFormOptions = {
  implementers: { email: string; name: string }[];
  employees: PersonOption[];
  itHeadEmployeeId: number | null;
  directorEmployeeId: number | null;
  /** ป้าย "<เลขที่> · <ช่อง> · <อาการย่อ>" ของคำร้อง 120 วันล่าสุด */
  requests: string[];
};

const TH_OFFSET_MS = 7 * 3600000;
/** ISO → ค่าของ <input type="datetime-local"> ตามเวลาไทย (ไม่ใช่เวลาของเครื่อง) */
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + TH_OFFSET_MS).toISOString().slice(0, 16) : "");
const toIso = (v: string) => { const ms = new Date(`${v}:00Z`).getTime() - TH_OFFSET_MS; return Number.isFinite(ms) ? new Date(ms).toISOString() : ""; };
const LEVELS: Level[] = [1, 2, 3];

type Form = {
  systemId: string; implementerEmail: string; title: string; reason: string; sourceRequestNo: string;
  changeType: ChangeType; impact: Level; likelihood: Level;
  plannedStart: string; plannedMinutes: string; downtimeMinutes: string;
  plan: string; testPlan: string; rollbackPlan: string; rollbackMinutes: string; userNotice: string;
};

function initial(row: ChangeRow | null, systems: ChangeSystemRow[], viewerEmail: string | null, implementers: { email: string }[]): Form {
  return {
    systemId: row ? String(row.systemId) : String(systems[0]?.id ?? ""),
    implementerEmail: row?.implementerEmail ?? (implementers.some((u) => u.email === viewerEmail) ? viewerEmail! : implementers[0]?.email ?? ""),
    title: row?.title ?? "", reason: row?.reason ?? "", sourceRequestNo: row?.sourceRequest?.requestNo ?? "",
    changeType: row?.changeType ?? "normal", impact: row?.impact ?? 2, likelihood: row?.likelihood ?? 2,
    plannedStart: toLocalInput(row?.plannedStartIso ?? null), plannedMinutes: row ? String(row.plannedMinutes) : "60",
    downtimeMinutes: row ? String(row.downtimeMinutes) : "0",
    plan: row?.plan ?? "", testPlan: row?.testPlan ?? "", rollbackPlan: row?.rollbackPlan ?? "",
    rollbackMinutes: row ? String(row.rollbackMinutes) : "15", userNotice: row?.userNotice ?? "",
  };
}

/** การ์ดตัวเลือกแบบ radio (ประเภท/ผลกระทบ/โอกาสพลาด) — อยู่นอก .nasx จึงใช้ token กลาง */
function Choice<T extends string | number>({ name, value, options, onChange, cols = 3 }: {
  name: string; value: T; options: { key: T; label: string; hint?: string }[]; onChange: (v: T) => void; cols?: 1 | 3;
}) {
  return (
    <div className={cn("grid gap-2.5", cols === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1")}>
      {options.map((o) => (
        <label key={String(o.key)} className="relative block min-w-0 cursor-pointer">
          <input type="radio" name={name} className="peer absolute h-px w-px opacity-0" checked={value === o.key} onChange={() => onChange(o.key)} />
          <span className="grid h-full min-h-11 gap-1 rounded-[14px] border border-border px-3.5 py-3 text-sm text-foreground transition-colors peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
            {o.label}
            {o.hint && <small className="text-[13px] leading-relaxed text-muted-foreground">{o.hint}</small>}
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * หน้าต่างขอเปลี่ยนแปลงระบบ (สร้าง/แก้) — แบบ: docs/mockups/changes-nx-a.html
 * ความเสี่ยงและสายอนุมัติคำนวณให้ทันทีที่เลือก (lib/changes.ts ตัวเดียวกับ server) · เตือนงานชนกันในระบบเดียวกันวันเดียวกัน
 * ข้อผิดพลาดขึ้นใต้ช่อง · ปุ่มเปิดเสมอ server ตรวจซ้ำ (DESIGN.md §7)
 */
export function ChangeFormDialog({ row, systems, options, viewerEmail, rows, onClose }: {
  row: ChangeRow | null; systems: ChangeSystemRow[]; options: ChangeFormOptions; viewerEmail: string | null;
  /** ใบอื่นทั้งหมด — ใช้เตือนงานชนกัน */
  rows: ChangeRow[]; onClose: () => void;
}) {
  const router = useRouter();
  const [init] = useState(() => initial(row, systems, viewerEmail, options.implementers));
  const [f, setF] = useState(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = (Object.keys(init) as (keyof Form)[]).some((k) => f[k] !== init[k]);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };

  const system = systems.find((s) => String(s.id) === f.systemId) ?? null;
  const risk = changeRisk(f.impact, f.likelihood);
  // ลำดับเดียวกับที่ server สร้าง (buildApprovalRows): คนเดียวกันได้ขั้นเดียว
  const idOf = (role: keyof typeof APPROVAL_ROLE_TH) => (role === "owner" ? system?.ownerEmployeeId ?? null : role === "it_head" ? options.itHeadEmployeeId : options.directorEmployeeId);
  const chain = dropRepeatApprovers(approvalChain(f.changeType, risk, system?.ownerEmployeeId != null).map((s) => ({ ...s, approverEmployeeId: idOf(s.role) })));
  const nameOf = (id: number | null) => (id == null ? null : options.employees.find((e) => e.id === id)?.name ?? null);
  const approverOf = (role: keyof typeof APPROVAL_ROLE_TH) =>
    role === "owner" ? system?.ownerName ?? null : nameOf(role === "it_head" ? options.itHeadEmployeeId : options.directorEmployeeId);
  // datetime-local เป็นเวลาไทยอยู่แล้ว 10 ตัวแรกจึงเป็นวันตามปฏิทินไทยตรง ๆ
  const dayKey = f.plannedStart.slice(0, 10);
  const clash = dayKey && system
    ? rows.filter((r) => r.id !== row?.id && r.systemId === system.id && r.dayKey === dayKey && ["pending", "approved", "in_progress"].includes(r.status))
    : [];
  const implementerSelf = !!viewerEmail && f.implementerEmail.toLowerCase() === viewerEmail.toLowerCase();

  function submit(sendIt: boolean) {
    const e: Record<string, string> = {};
    if (!f.title.trim()) e.title = "กรอกเรื่องก่อน เช่น เพิ่มช่องบันทึกค่าออกซิเจนในหน้าจอพยาบาล";
    if (!f.plannedStart) e.plannedStart = "ระบุวันเวลาที่จะเริ่มลงมือ";
    if (!(Number(f.plannedMinutes) > 0)) e.plannedMinutes = "ระบุเวลาที่ใช้เป็นนาที มากกว่า 0";
    if (!(Number(f.downtimeMinutes) >= 0) || f.downtimeMinutes === "") e.downtimeMinutes = "ระบุนาทีที่ระบบหยุด (0 = ไม่หยุด)";
    if (!(Number(f.rollbackMinutes) >= 0) || f.rollbackMinutes === "") e.rollbackMinutes = "ระบุนาทีที่ใช้ย้อนกลับ";
    if (sendIt) {
      if (!f.reason.trim()) e.reason = "บอกเหตุผลที่ต้องเปลี่ยน";
      if (!f.plan.trim()) e.plan = "ใส่ขั้นตอนที่จะทำ";
      if (!f.testPlan.trim()) e.testPlan = "บอกว่าจะทดสอบหลังลงอย่างไร";
      if (!f.rollbackPlan.trim()) e.rollbackPlan = "ใส่แผนย้อนกลับก่อนส่ง — ทุกใบต้องมีทางคืนสภาพเดิม";
    }
    setErrors(e);
    if (Object.keys(e).length) { focusFirstError(e, { summaryRef }); return; }
    start(async () => {
      const r = await saveChange({
        id: row?.id, title: f.title, systemId: Number(f.systemId), changeType: f.changeType, impact: f.impact, likelihood: f.likelihood,
        reason: f.reason, plan: f.plan, testPlan: f.testPlan, rollbackPlan: f.rollbackPlan, rollbackMinutes: Number(f.rollbackMinutes),
        plannedStart: toIso(f.plannedStart), plannedMinutes: Number(f.plannedMinutes), downtimeMinutes: Number(f.downtimeMinutes),
        userNotice: f.userNotice, implementerEmail: f.implementerEmail, sourceRequestNo: f.sourceRequestNo, submit: sendIt,
      });
      if (!r.ok) {
        if (r.fieldErrors) { setErrors(r.fieldErrors); focusFirstError(r.fieldErrors, { summaryRef }); }
        else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      toast.success(!sendIt ? `บันทึกร่าง ${r.changeNo} แล้ว ยังไม่ส่งให้ใครอนุมัติ`
        : f.changeType === "standard" ? `บันทึก ${r.changeNo} แล้ว รอลงมือตามกำหนด`
        : f.changeType === "emergency" ? `บันทึก ${r.changeNo} แล้ว รอหัวหน้า IT อนุมัติย้อนหลัง`
        : `ส่ง ${r.changeNo} เข้าสายอนุมัติแล้ว`);
      onClose();
      if (row) router.refresh(); else router.push(`/changes/${r.changeNo}`);
    });
  }

  const sendLabel = f.changeType === "standard" ? "บันทึกและรอลงมือ" : f.changeType === "emergency" ? "บันทึก ขออนุมัติย้อนหลัง" : "ส่งขออนุมัติ";
  return (
    <>
      {confirmDialog}
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { if (!v) onClose(); }); }}>
        <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[760px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
          <div className="grid gap-1">
            {row && <small className="text-[13px] text-muted-foreground">{row.changeNo}</small>}
            <DialogTitle className="text-xl font-normal">{row ? "แก้ใบขอเปลี่ยนแปลง" : "ขอเปลี่ยนแปลงระบบ"}</DialogTitle>
            <DialogDescription className={row?.status === "pending" ? "text-[13px] text-warm" : "sr-only"}>
              {row?.status === "pending" ? "ใบนี้อยู่ระหว่างรออนุมัติ แก้แล้วสายอนุมัติจะเริ่มใหม่ตั้งแต่ขั้นแรก" : "กรอกแผนการเปลี่ยนแปลง ระบบคำนวณความเสี่ยงและสายอนุมัติให้"}
            </DialogDescription>
          </div>
          <form className="contents" noValidate onSubmit={(e) => { e.preventDefault(); submit(true); }}>
            <FormErrorSummary ref={summaryRef} errors={errors} />

            <fieldset className="grid min-w-0 gap-3.5">
              <legend className="mb-1 text-sm font-medium">แก้อะไร</legend>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label="ระบบ" required error={errors.systemId} id="f-systemId">
                  <Select value={f.systemId} onChange={(e) => set("systemId", e.target.value)}>
                    {systems.map((s) => <option key={s.id} value={String(s.id)}>{s.description ? `${s.name} · ${s.description}` : s.name}</option>)}
                  </Select>
                </Field>
                <Field label="ผู้ลงมือ" required error={errors.implementerEmail} id="f-implementerEmail" hint="คนที่ลงมือ อนุมัติใบนี้ไม่ได้">
                  <Select value={f.implementerEmail} onChange={(e) => set("implementerEmail", e.target.value)}>
                    {options.implementers.map((u) => <option key={u.email} value={u.email}>{u.name}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label="เรื่อง" required error={errors.title} id="f-title">
                <Input value={f.title} maxLength={200} onChange={(e) => set("title", e.target.value)} placeholder="เช่น เพิ่มช่องบันทึกค่าออกซิเจนในหน้าจอพยาบาล" />
              </Field>
              <Field label="ทำไมต้องเปลี่ยน" required error={errors.reason} id="f-reason">
                <Textarea rows={2} value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder="ปัญหาหรือคำขอที่เป็นต้นเรื่อง" />
              </Field>
              <Field label="คำร้องต้นเรื่อง" hint="ไม่บังคับ · ค้นจากเลขที่หรืออาการ (คำร้อง 120 วันล่าสุด) หรือพิมพ์เลขที่ของคำร้องที่เก่ากว่านั้นเอง" error={errors.sourceRequestNo} id="f-sourceRequestNo">
                <Combobox value={f.sourceRequestNo} onChange={(v) => set("sourceRequestNo", v)} options={options.requests} placeholder="ค้นหาคำร้อง เช่น RQ-20261017-0012" />
              </Field>
            </fieldset>

            <Field label="ประเภท" group id="f-changeType" error={errors.changeType}>
              <Choice name="changeType" value={f.changeType} onChange={(v) => set("changeType", v)}
                options={CHANGE_TYPES.map((k) => ({ key: k, label: CHANGE_TYPE_TH[k], hint: CHANGE_TYPE_HINT[k] }))} />
            </Field>
            <Field label="ถ้าพลาด ผู้ใช้กระทบแค่ไหน" group id="f-impact" error={errors.impact}>
              <Choice name="impact" value={f.impact} onChange={(v) => set("impact", v)} options={LEVELS.map((k) => ({ key: k, label: IMPACT_TH[k] }))} />
            </Field>
            <Field label="โอกาสพลาด" group id="f-likelihood" error={errors.likelihood}>
              <Choice name="likelihood" value={f.likelihood} onChange={(v) => set("likelihood", v)} options={LEVELS.map((k) => ({ key: k, label: LIKELIHOOD_TH[k] }))} />
            </Field>

            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-foreground/[0.03] p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]" aria-live="polite">
              <div>
                <p className="m-0 text-[13px] text-muted-foreground">ความเสี่ยง</p>
                <p className={cn("m-0 text-2xl font-light", risk === 3 ? "text-destructive" : risk === 2 ? "text-warm" : "text-primary")}>{RISK_TH[risk]}</p>
                <p className="m-0 mt-1 text-[13px] text-muted-foreground">ผลกระทบ × โอกาสพลาด ระบบคิดให้</p>
              </div>
              <div>
                <p className="m-0 text-[13px] text-muted-foreground">ต้องผ่าน</p>
                {chain.length ? (
                  <ol className="m-0 grid gap-1 pl-5 text-sm leading-relaxed">
                    {chain.map((s) => {
                      const who = approverOf(s.role);
                      return (
                        <li key={s.role}>
                          {s.role === "owner" ? `เจ้าของระบบ ${system?.name ?? ""}` : APPROVAL_ROLE_TH[s.role]}
                          {s.retroactive && " — ลงมือก่อน อนุมัติย้อนหลัง"}
                          <span className="text-muted-foreground"> · {who ?? "ยังไม่ได้ตั้งผู้อนุมัติ (ผู้ดูแลระบบตัดสินแทน)"}</span>
                        </li>
                      );
                    })}
                  </ol>
                ) : <p className="m-0 text-sm">ไม่ต้องรออนุมัติ — งานมาตรฐานอนุมัติไว้ล่วงหน้า</p>}
                {implementerSelf && chain.length > 0 && <p className="m-0 mt-1 text-[13px] text-muted-foreground">ส่ง LINE ให้ผู้อนุมัติทีละขั้น · คุณเป็นผู้ลงมือ อนุมัติใบนี้เองไม่ได้</p>}
              </div>
            </div>

            <fieldset className="grid min-w-0 gap-3.5">
              <legend className="mb-1 text-sm font-medium">{f.changeType === "emergency" ? "เวลาที่ลงมือ" : "ช่วงลงมือ"}</legend>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <Field label="เริ่ม" required error={errors.plannedStart} id="f-plannedStart">
                  <DateTimePicker value={f.plannedStart} onChange={(nv: string) => set("plannedStart", nv)} quick="future" />
                </Field>
                <Field label="ใช้เวลา (นาที)" required error={errors.plannedMinutes} id="f-plannedMinutes">
                  <Input type="number" inputMode="numeric" min={1} value={f.plannedMinutes} onChange={(e) => set("plannedMinutes", e.target.value)} />
                </Field>
                <Field label="ระบบหยุด (นาที)" required error={errors.downtimeMinutes} id="f-downtimeMinutes" hint="0 = ผู้ใช้ทำงานต่อได้">
                  <Input type="number" inputMode="numeric" min={0} value={f.downtimeMinutes} onChange={(e) => set("downtimeMinutes", e.target.value)} />
                </Field>
              </div>
              {clash.length > 0 && (
                <p role="status" className="m-0 rounded-[14px] bg-destructive/10 px-3.5 py-2.5 text-[13px] leading-relaxed">
                  {system?.name} มีงานอื่นวันเดียวกัน: {clash.map((r) => `${r.changeNo} ${r.timeRange} น.`).join(", ")} — ถ้าพังจะบอกไม่ได้ว่างานไหนเป็นต้นเหตุ
                </p>
              )}
              <Field label="แจ้งผู้ใช้ล่วงหน้า" hint="ไม่บังคับ เช่น แจ้งผ่าน LINE กลุ่มพยาบาลแล้ว 21 ต.ค." id="f-userNotice">
                <Input value={f.userNotice} onChange={(e) => set("userNotice", e.target.value)} />
              </Field>
            </fieldset>

            <fieldset className="grid min-w-0 gap-3.5">
              <legend className="mb-1 text-sm font-medium">แผน</legend>
              <Field label="ขั้นตอน" required error={errors.plan} id="f-plan">
                <Textarea rows={3} value={f.plan} onChange={(e) => set("plan", e.target.value)} placeholder={"1. …\n2. …"} />
              </Field>
              <Field label="ทดสอบหลังลงอย่างไร" required error={errors.testPlan} id="f-testPlan">
                <Textarea rows={2} value={f.testPlan} onChange={(e) => set("testPlan", e.target.value)} placeholder="ใครทดสอบ ทดสอบอะไร" />
              </Field>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Field label="แผนย้อนกลับ" required error={errors.rollbackPlan} id="f-rollbackPlan">
                  <Textarea rows={2} value={f.rollbackPlan} onChange={(e) => set("rollbackPlan", e.target.value)} placeholder="ถ้าทดสอบไม่ผ่าน จะคืนสภาพเดิมอย่างไร" />
                </Field>
                <Field label="ย้อนกลับได้ใน (นาที)" required error={errors.rollbackMinutes} id="f-rollbackMinutes">
                  <Input type="number" inputMode="numeric" min={0} value={f.rollbackMinutes} onChange={(e) => set("rollbackMinutes", e.target.value)} />
                </Field>
              </div>
            </fieldset>

            <div className="sticky bottom-[-26px] z-[2] -mx-[26px] -mb-[26px] flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-card px-[26px] py-3.5 max-[560px]:bottom-[-20px] max-[560px]:-mx-[18px] max-[560px]:-mb-[20px] max-[560px]:px-[18px]">
              {(!row || row.status === "draft") && <Button type="button" variant="outline" disabled={pending} onClick={() => submit(false)}>บันทึกร่าง</Button>}
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (v) => { if (!v) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{sendLabel}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
