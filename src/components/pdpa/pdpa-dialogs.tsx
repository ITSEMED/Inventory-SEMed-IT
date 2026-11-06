"use client";

import { DateTimePicker } from "@/components/ui/time-picker";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import { cn, todayISOInThailand } from "@/lib/utils";
import {
  PDPA_DATA_CATEGORIES, PDPA_LEGAL_BASES, PDPA_REQUEST_TYPES, PDPA_RISK_LEVELS, PDPA_SENSITIVE_BASES, PDPA_SUBJECT_TYPES,
  isSensitiveCategory, requestDueDate,
} from "@/lib/pdpa";
import {
  closePdpaRequest, createPdpaBreach, createPdpaRequest, savePdpaActivity, updatePdpaBreach,
} from "@/lib/actions/pdpa";
import type { PdpaActivityRow, PdpaBreachRow, PdpaRequestRow } from "@/lib/pdpa-query";

/**
 * หน้าต่างฟอร์มของ /pdpa — อยู่นอก .nasx (portal) จึงใช้ token กลาง (Tailwind) ไม่ใช่ --nx-*
 * ข้อผิดพลาดของช่องขึ้นใต้ช่อง (DESIGN.md §7) · ปุ่มบันทึกเปิดเสมอ ตรวจซ้ำฝั่ง server
 */
type Dept = { id: number; name: string };
type Errors = Record<string, string>;

function Shell({ title, sub, onClose, pending, children, footer }: {
  title: string; sub?: string; onClose: () => void; pending: boolean; children: React.ReactNode; footer: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !pending) onClose(); }}>
      <DialogContent className={cn(NX_DLG, "grid max-h-[calc(100dvh-32px)] max-w-[720px] gap-5 overflow-y-auto")} onInteractOutside={(e) => e.preventDefault()}>
        <div className="grid gap-1">
          {sub && <small className="text-[13px] text-muted-foreground">{sub}</small>}
          <DialogTitle className="text-balance text-xl font-normal">{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </div>
        {children}
        <div className="sticky bottom-[-26px] z-[2] -mx-[26px] -mb-[26px] flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-card px-[26px] py-3.5 max-[560px]:bottom-[-20px] max-[560px]:-mx-[18px] max-[560px]:-mb-[20px] max-[560px]:px-[18px]">
          {footer}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Chips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="ประเภทข้อมูล">
      {PDPA_DATA_CATEGORIES.map((c) => {
        const on = value.includes(c.key);
        return (
          <button key={c.key} type="button" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c.key) : [...value, c.key])}
            className={cn("min-h-11 rounded-full border px-3 text-[13px] transition-colors",
              on ? (c.sensitive ? "border-warm bg-warm/10 text-warm" : "border-foreground bg-foreground/10") : "border-border text-muted-foreground hover:text-foreground")}>
            {c.label}{c.sensitive ? " (ม.26)" : ""}
          </button>
        );
      })}
    </div>
  );
}

function DeptSelect({ value, onChange, departments }: { value: number | null; onChange: (v: number | null) => void; departments: Dept[] }) {
  return (
    <Select value={value ? String(value) : ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">— ไม่ระบุแผนก —</option>
      {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
    </Select>
  );
}

// ── กิจกรรมการประมวลผล ─────────────────────────────────────────────────────
export function ActivityDialog({ activity, departments, defaultDepartmentId, onClose, onDone }: {
  activity: PdpaActivityRow | null; departments: Dept[]; defaultDepartmentId?: number | null; onClose: () => void; onDone: () => void;
}) {
  const [f, setF] = useState({
    name: activity?.name ?? "", departmentId: activity?.departmentId ?? defaultDepartmentId ?? null, dataSubjects: activity?.dataSubjects ?? "",
    purpose: activity?.purpose ?? "", dataCategories: activity?.dataCategories ?? [], legalBasis: activity?.legalBasis ?? "",
    sensitiveBasis: activity?.sensitiveBasis ?? "", recipients: activity?.recipients ?? "", crossBorder: activity?.crossBorder ?? "",
    retention: activity?.retention ?? "", securityMeasures: activity?.securityMeasures ?? "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((p) => ({ ...p, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  const sensitive = f.dataCategories.some(isSensitiveCategory);

  function save() {
    start(async () => {
      const r = await savePdpaActivity({ id: activity?.id ?? null, ...f, sensitiveBasis: f.sensitiveBasis || null });
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); if (!r.fieldErrors) toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(activity ? "บันทึกการแก้ไขแล้ว" : "เพิ่มกิจกรรมแล้ว");
      onDone();
    });
  }

  return (
    <Shell title={activity ? activity.name : "เพิ่มกิจกรรมการประมวลผล"} sub={activity ? `ROPA-${String(activity.id).padStart(3, "0")}${activity.reviewedAt ? ` · ทบทวนล่าสุด ${activity.reviewedAt}` : ""}` : "ทะเบียนกิจกรรม (RoPA ม.39)"}
      onClose={onClose} pending={pending}
      footer={<><Button variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>ยกเลิก</Button><Button className="min-h-11" onClick={save} loading={pending}>บันทึก</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="ชื่อกิจกรรม" required error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ลงทะเบียนและเวชระเบียนผู้รับบริการ" /></Field>
        <Field label="แผนกเจ้าของกิจกรรม"><DeptSelect value={f.departmentId} onChange={(v) => set("departmentId", v)} departments={departments} /></Field>
        <Field label="เจ้าของข้อมูล" required error={errors.dataSubjects}><Input value={f.dataSubjects} onChange={(e) => set("dataSubjects", e.target.value)} placeholder="เช่น ผู้รับบริการ · ญาติ" /></Field>
        <Field label="วัตถุประสงค์" required error={errors.purpose} className="sm:col-span-2"><Textarea rows={2} value={f.purpose} onChange={(e) => set("purpose", e.target.value)} /></Field>
        <Field label="ประเภทข้อมูล" group className="sm:col-span-2" hint="ข้อมูลอ่อนไหว (ม.26) ต้องเลือกข้อยกเว้นของ ม.26 ด้านล่างด้วย"><Chips value={f.dataCategories} onChange={(v) => set("dataCategories", v)} /></Field>
        <Field label="ฐานทางกฎหมาย (ม.24)" required error={errors.legalBasis}>
          <Select value={f.legalBasis} onChange={(e) => set("legalBasis", e.target.value)}>
            <option value="">— เลือก —</option>
            {PDPA_LEGAL_BASES.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
          </Select>
        </Field>
        <Field label="ข้อยกเว้นสำหรับข้อมูลอ่อนไหว (ม.26)" required={sensitive} error={errors.sensitiveBasis} hint={sensitive ? undefined : "ไม่มีข้อมูลอ่อนไหว ไม่ต้องเลือก"}>
          <Select value={f.sensitiveBasis} onChange={(e) => set("sensitiveBasis", e.target.value)} disabled={!sensitive}>
            <option value="">— เลือก —</option>
            {PDPA_SENSITIVE_BASES.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
          </Select>
        </Field>
        <Field label="ส่งต่อหรือเปิดเผยให้"><Input value={f.recipients} onChange={(e) => set("recipients", e.target.value)} placeholder="เช่น HIS (cloud) · สปสช. · บริษัทประกัน" /></Field>
        <Field label="ส่งไปต่างประเทศ (ม.28)" hint="เว้นว่าง = ไม่มี · ระบุบริการ เช่น LINE, Microsoft 365"><Input value={f.crossBorder} onChange={(e) => set("crossBorder", e.target.value)} /></Field>
        <Field label="ระยะเวลาเก็บ" required error={errors.retention}><Input value={f.retention} onChange={(e) => set("retention", e.target.value)} placeholder="เช่น 5 ปีหลังรับบริการครั้งสุดท้าย" /></Field>
        <Field label="มาตรการความปลอดภัย"><Input value={f.securityMeasures} onChange={(e) => set("securityMeasures", e.target.value)} placeholder="เช่น สิทธิ์ตามบทบาท · เข้ารหัส · audit log" /></Field>
      </div>
    </Shell>
  );
}

// ── คำขอของเจ้าของข้อมูล ────────────────────────────────────────────────────
export function RequestDialog({ departments, onClose, onDone }: { departments: Dept[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ requestType: "", subjectName: "", subjectType: "", contact: "", departmentId: null as number | null, detail: "", receivedAt: todayISOInThailand() });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((p) => ({ ...p, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  function save() {
    start(async () => {
      const r = await createPdpaRequest({ ...f, contact: f.contact || null });
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); if (!r.fieldErrors) toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("บันทึกคำขอแล้ว");
      onDone();
    });
  }
  return (
    <Shell title="บันทึกคำขอเจ้าของข้อมูล" sub={`ต้องตอบภายใน 30 วัน — ครบกำหนด ${f.receivedAt ? requestDueDate(f.receivedAt) : "-"}`} onClose={onClose} pending={pending}
      footer={<><Button variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>ยกเลิก</Button><Button className="min-h-11" onClick={save} loading={pending}>บันทึก</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="ประเภทคำขอ" required error={errors.requestType}>
          <Select value={f.requestType} onChange={(e) => set("requestType", e.target.value)}>
            <option value="">— เลือก —</option>
            {PDPA_REQUEST_TYPES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </Select>
        </Field>
        <Field label="วันที่ได้รับคำขอ" required error={errors.receivedAt}><DatePicker value={f.receivedAt} onChange={(v) => set("receivedAt", v)} clearable={false} /></Field>
        <Field label="ชื่อผู้ขอ" required error={errors.subjectName}><Input value={f.subjectName} onChange={(e) => set("subjectName", e.target.value)} /></Field>
        <Field label="ผู้ขอเป็น" required error={errors.subjectType}>
          <Select value={f.subjectType} onChange={(e) => set("subjectType", e.target.value)}>
            <option value="">— เลือก —</option>
            {PDPA_SUBJECT_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="ช่องทางติดต่อกลับ" hint="ใช้ส่งคำตอบ"><Input value={f.contact} onChange={(e) => set("contact", e.target.value)} /></Field>
        <Field label="แผนกที่ถือข้อมูล"><DeptSelect value={f.departmentId} onChange={(v) => set("departmentId", v)} departments={departments} /></Field>
        <Field label="รายละเอียดคำขอ" required error={errors.detail} className="sm:col-span-2"><Textarea rows={3} value={f.detail} onChange={(e) => set("detail", e.target.value)} /></Field>
      </div>
    </Shell>
  );
}

export function RequestCloseDialog({ request, onClose, onDone }: { request: PdpaRequestRow; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState<"done" | "rejected">("done");
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function save() {
    start(async () => {
      const r = await closePdpaRequest({ id: request.id, status, response });
      if (!r.ok) { setError(r.fieldErrors?.response ?? r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`ปิดคำขอ ${request.requestNo} แล้ว`);
      onDone();
    });
  }
  return (
    <Shell title={`ปิดคำขอ ${request.requestNo}`} sub={`${request.subjectName} · ${request.detail.slice(0, 80)}`} onClose={onClose} pending={pending}
      footer={<><Button variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>ยกเลิก</Button><Button className="min-h-11" onClick={save} loading={pending}>ปิดคำขอ</Button></>}>
      <Field label="ผล" group>
        <div className="flex flex-wrap gap-2">
          {([["done", "ดำเนินการตามคำขอแล้ว"], ["rejected", "ปฏิเสธคำขอ"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}
              className={cn("min-h-11 rounded-full border px-4 text-sm", status === k ? "border-foreground bg-foreground/10" : "border-border text-muted-foreground")}>{l}</button>
          ))}
        </div>
      </Field>
      <Field label={status === "done" ? "สิ่งที่ดำเนินการ/ตอบผู้ขอ" : "เหตุผลที่ปฏิเสธ (ต้องแจ้งผู้ขอ)"} required error={error}>
        <Textarea rows={3} value={response} onChange={(e) => { setResponse(e.target.value); setError(""); }} />
      </Field>
    </Shell>
  );
}

// ── เหตุละเมิด ───────────────────────────────────────────────────────────────
const nowLocalInput = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function BreachDialog({ departments, onClose, onDone }: { departments: Dept[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ title: "", description: "", departmentId: null as number | null, discoveredAt: nowLocalInput(), affectedCount: "", dataCategories: [] as string[] });
  const [errors, setErrors] = useState<Errors>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((p) => ({ ...p, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };
  function save() {
    start(async () => {
      const discovered = f.discoveredAt ? new Date(f.discoveredAt).toISOString() : "";
      const r = await createPdpaBreach({ ...f, discoveredAt: discovered, affectedCount: f.affectedCount ? Number(f.affectedCount) : null });
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); if (!r.fieldErrors) toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("บันทึกเหตุแล้ว — นาฬิกา 72 ชม. เริ่มนับจากเวลาที่ทราบเหตุ");
      onDone();
    });
  }
  return (
    <Shell title="บันทึกเหตุละเมิดข้อมูลส่วนบุคคล" sub="ม.37 — ต้องแจ้ง สคส. ภายใน 72 ชม. นับจากทราบเหตุ เว้นแต่ไม่มีความเสี่ยงต่อสิทธิของบุคคล" onClose={onClose} pending={pending}
      footer={<><Button variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>ยกเลิก</Button><Button className="min-h-11" onClick={save} loading={pending}>บันทึกเหตุ</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="หัวข้อเหตุ" required error={errors.title} className="sm:col-span-2"><Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="เช่น ส่งอีเมลรายชื่อผู้รับบริการผิดผู้รับ" /></Field>
        <Field label="วันเวลาที่ทราบเหตุ" required error={errors.discoveredAt}><DateTimePicker value={f.discoveredAt} onChange={(nv: string) => set("discoveredAt", nv)} quick="past" /></Field>
        <Field label="แผนกที่เกี่ยวข้อง"><DeptSelect value={f.departmentId} onChange={(v) => set("departmentId", v)} departments={departments} /></Field>
        <Field label="จำนวนเจ้าของข้อมูลที่ได้รับผลกระทบ (ประมาณ)"><Input inputMode="numeric" value={f.affectedCount} onChange={(e) => set("affectedCount", e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label="ข้อมูลที่รั่วไหล" group className="sm:col-span-2"><Chips value={f.dataCategories} onChange={(v) => set("dataCategories", v)} /></Field>
        <Field label="เกิดอะไรขึ้น" required error={errors.description} className="sm:col-span-2"><Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
      </div>
    </Shell>
  );
}

/** อัปเดตขั้นของเหตุ — ระงับ · ประเมินความเสี่ยง · แจ้ง สคส. (หรือเหตุผลที่ไม่ต้องแจ้ง) · แจ้งเจ้าของข้อมูล · ปิดเหตุ */
export function BreachStepsDialog({ breach, onClose, onDone }: { breach: PdpaBreachRow; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    contained: !!breach.containedAt, containment: breach.containment ?? "", riskLevel: breach.riskLevel ?? "",
    officeNotified: !!breach.officeNotifiedAt, officeNotRequiredReason: breach.officeNotRequiredReason ?? "",
    subjectsNotified: !!breach.subjectsNotifiedAt, closed: !!breach.closedAt,
  });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((p) => ({ ...p, [k]: v })); setError(""); };
  function save() {
    start(async () => {
      const r = await updatePdpaBreach({ id: breach.id, ...f, riskLevel: f.riskLevel || null });
      if (!r.ok) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`อัปเดต ${breach.breachNo} แล้ว`);
      onDone();
    });
  }
  const box = (k: "contained" | "officeNotified" | "subjectsNotified" | "closed", label: string, hint?: string) => (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-border px-3.5 py-2.5">
      <input type="checkbox" className="mt-1 h-5 w-5 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
      <span className="grid gap-0.5"><b className="text-[14.5px] font-medium">{label}</b>{hint && <span className="text-[13px] text-muted-foreground">{hint}</span>}</span>
    </label>
  );
  return (
    <Shell title={`${breach.breachNo} · ${breach.title}`} sub={`ทราบเหตุ ${new Date(breach.discoveredAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })}`} onClose={onClose} pending={pending}
      footer={<><Button variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>ยกเลิก</Button><Button className="min-h-11" onClick={save} loading={pending}>บันทึก</Button></>}>
      <p className="m-0 text-sm leading-relaxed text-muted-foreground">{breach.description}</p>
      <div className="grid gap-3">
        {box("contained", "ระงับเหตุแล้ว")}
        <Field label="สิ่งที่ทำเพื่อระงับเหตุ"><Input value={f.containment} onChange={(e) => set("containment", e.target.value)} /></Field>
        <Field label="ระดับความเสี่ยงต่อสิทธิของเจ้าของข้อมูล">
          <Select value={f.riskLevel} onChange={(e) => set("riskLevel", e.target.value)}>
            <option value="">— ยังไม่ประเมิน —</option>
            {PDPA_RISK_LEVELS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </Select>
        </Field>
        {box("officeNotified", "แจ้ง สคส. แล้ว", "สำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล — ภายใน 72 ชม.")}
        <Field label="หรือ เหตุผลที่ไม่ต้องแจ้ง สคส." hint="ใช้เมื่อเหตุไม่มีความเสี่ยงที่จะกระทบสิทธิและเสรีภาพของบุคคล"><Input value={f.officeNotRequiredReason} onChange={(e) => set("officeNotRequiredReason", e.target.value)} /></Field>
        {box("subjectsNotified", "แจ้งเจ้าของข้อมูลแล้ว", f.riskLevel === "high" ? "ความเสี่ยงสูง — ต้องแจ้งเจ้าของข้อมูลพร้อมแนวทางเยียวยา" : "บังคับเมื่อความเสี่ยงสูง")}
        {box("closed", "ปิดเหตุ", "ปิดได้เมื่อแจ้ง สคส. แล้ว หรือบันทึกเหตุผลว่าไม่ต้องแจ้ง")}
      </div>
      {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
    </Shell>
  );
}
