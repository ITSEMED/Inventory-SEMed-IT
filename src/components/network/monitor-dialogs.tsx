"use client";

import { useRef, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { DateTimePicker } from "@/components/ui/time-picker";
import { Button } from "@/components/ui/button";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import {
  DOMAIN_BILLING_CYCLES, MONITOR_CHECK_TYPES, MONITOR_CHECK_TYPE_LABEL, MONITOR_DEFAULT_SLOW_MS, targetError,
} from "@/lib/monitor/monitor.pure";
import type { MonitorDomainRow, MonitorOption, MonitorServiceRow } from "@/lib/monitor/load";
import type { MonitorDomainInput, MonitorServiceInput } from "@/lib/actions/monitor";

/**
 * หน้าต่างของหน้าเฝ้าระวังบริการ (/network/monitor): เพิ่ม/แก้บริการ · เพิ่ม/แก้โดเมน · หยุดตรวจชั่วคราว
 * error ใต้ช่อง + ปุ่มเปิดเสมอ และตรวจซ้ำฝั่ง server (DESIGN.md §7) · onSubmit คืนข้อความผิดพลาด หรือ null เมื่อสำเร็จ
 * ผู้เรียกเปลี่ยน key ทุกครั้งที่เปิด — ค่าในฟอร์มเริ่มใหม่จาก useState (ไม่ต้อง reset ใน effect)
 */

// ── บริการ ──────────────────────────────────────────────────────────────────

type SvcDraft = { name: string; checkType: string; target: string; slowMs: string; contractId: string; domainId: string; note: string; sortOrder: string };
const svcDraft = (s: MonitorServiceRow | null, nextOrder: number): SvcDraft => s
  ? { name: s.name, checkType: s.checkType, target: s.target, slowMs: String(s.slowMs), contractId: s.contractId ? String(s.contractId) : "", domainId: s.domainId ? String(s.domainId) : "", note: s.note ?? "", sortOrder: String(s.sortOrder) }
  : { name: "", checkType: "http", target: "https://", slowMs: String(MONITOR_DEFAULT_SLOW_MS), contractId: "", domainId: "", note: "", sortOrder: String(nextOrder) };

export function MonitorServiceDialog({
  open, onOpenChange, service, nextOrder, contracts, domains, canDelete, onSubmit, onDelete,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; service: MonitorServiceRow | null; nextOrder: number;
  contracts: MonitorOption[]; domains: MonitorDomainRow[]; canDelete: boolean;
  onSubmit: (input: MonitorServiceInput) => Promise<string | null>; onDelete: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SvcDraft>(() => svcDraft(service, nextOrder));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && JSON.stringify(draft) !== JSON.stringify(svcDraft(service, nextOrder));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof SvcDraft>(k: K, v: SvcDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!draft.name.trim()) errs.name = "กรุณากรอกชื่อบริการ";
    const t = targetError(draft.checkType, draft.target);
    if (t) errs.target = t;
    const slow = Number(draft.slowMs);
    if (!Number.isInteger(slow) || slow < 200 || slow > 9000) errs.slowMs = "ใส่ตัวเลข 200–9,000 มิลลิวินาที";
    const order = Number(draft.sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) errs.sortOrder = "ใส่ตัวเลข 0–9999";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const err = await onSubmit({
        name: draft.name, checkType: draft.checkType, target: draft.target, slowMs: slow, sortOrder: order,
        contractId: draft.contractId ? Number(draft.contractId) : null, domainId: draft.domainId ? Number(draft.domainId) : null, note: draft.note || null,
      });
      if (err) setErrors({ form: err });
    });
  }

  async function remove() {
    const ok = await confirm({ title: `ลบ ${service?.name}?`, description: "ลบบริการนี้พร้อมประวัติผลตรวจและเหตุล่มทั้งหมด (บันทึกใน Audit log)", confirmLabel: "ลบบริการนี้", tone: "destructive" });
    if (ok) start(async () => { await onDelete(); });
  }

  const http = draft.checkType === "http";
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>{service ? `แก้ไข ${service.name}` : "เพิ่มบริการที่เฝ้าดู"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
            <Field id="f-name" label="ชื่อบริการ" required error={errors.name} hint="เช่น HIS, CRM, เว็บไซต์องค์กร">
              <Input value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={120} />
            </Field>
            <Field label="ตรวจอย่างไร">
              <Select value={draft.checkType} onChange={(e) => set("checkType", e.target.value)}>
                {MONITOR_CHECK_TYPES.map((t) => <option key={t} value={t}>{MONITOR_CHECK_TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field id="f-target" label={http ? "URL" : "เครื่องและพอร์ต"} required error={errors.target}
              hint={http ? "ต้องได้สถานะ 200–399 ภายใน 10 วินาที · https อ่านวันหมดอายุใบรับรองให้ด้วย" : "รูปแบบ host:port เช่น 192.168.1.1:10443 — ผ่านเมื่อเปิดพอร์ตได้"}>
              <Input value={draft.target} onChange={(e) => set("target", e.target.value)} autoComplete="off" spellCheck={false} inputMode="url" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-slowMs" label="ช้าเมื่อตอบเกิน (มิลลิวินาที)" error={errors.slowMs} hint="ช้าแสดงในหน้านี้ ไม่แจ้งเตือน">
                <Input type="number" inputMode="numeric" min={200} max={9000} step={100} value={draft.slowMs} onChange={(e) => set("slowMs", e.target.value)} />
              </Field>
              <Field id="f-sortOrder" label="ลำดับในรายการ" error={errors.sortOrder} hint="เลขน้อยขึ้นก่อน">
                <Input type="number" inputMode="numeric" min={0} max={9999} value={draft.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
              </Field>
            </div>
            <Field label="สัญญาโฮสติ้ง/เช่าเซิร์ฟเวอร์" hint="ไม่บังคับ — วันหมดสัญญาจะขึ้นบนเส้นวันหมดอายุของหน้านี้">
              <Select value={draft.contractId} onChange={(e) => set("contractId", e.target.value)}>
                <option value="">— ไม่ผูก —</option>
                {contracts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </Field>
            <Field label="โดเมน" hint="ไม่บังคับ — ใช้บอกว่าบริการนี้อยู่บนโดเมนไหน">
              <Select value={draft.domainId} onChange={(e) => set("domainId", e.target.value)}>
                <option value="">— ไม่ผูก —</option>
                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label="หมายเหตุ" hint="ไม่บังคับ เช่น ผู้ดูแลระบบ ช่องทางติดต่อเมื่อล่ม">
              <Textarea value={draft.note} onChange={(e) => set("note", e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            {service && canDelete && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={remove} disabled={pending}>ลบบริการนี้</Button>}
            <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{service ? "บันทึก" : "เพิ่มบริการ"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}

// ── โดเมน ───────────────────────────────────────────────────────────────────

type DomDraft = { contractId: string; name: string; vendorName: string; registeredAt: string; expiresAt: string; price: string; billingCycle: string; autoRenew: boolean; nameservers: string; note: string };
const domDraft = (d: MonitorDomainRow | null): DomDraft => d
  ? { contractId: d.contractId != null ? String(d.contractId) : "", name: d.name, vendorName: d.vendorName ?? "", registeredAt: d.registeredAt ?? "", expiresAt: d.expiresAt, price: d.price != null ? String(d.price) : "", billingCycle: d.billingCycle ?? "yearly", autoRenew: d.autoRenew, nameservers: d.nameservers ?? "", note: d.note ?? "" }
  : { contractId: "", name: "", vendorName: "", registeredAt: "", expiresAt: "", price: "", billingCycle: "yearly", autoRenew: false, nameservers: "", note: "" };

export function MonitorDomainDialog({
  open, onOpenChange, domain, vendors, contracts, canDelete, onSubmit, onDelete,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; domain: MonitorDomainRow | null; vendors: string[]; contracts: MonitorOption[]; canDelete: boolean;
  onSubmit: (input: MonitorDomainInput) => Promise<string | null>; onDelete: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<DomDraft>(() => domDraft(domain));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && JSON.stringify(draft) !== JSON.stringify(domDraft(domain));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof DomDraft>(k: K, v: DomDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!draft.name.trim()) errs.name = "กรุณากรอกชื่อโดเมน";
    const linked = !!draft.contractId;
    if (!linked && !draft.expiresAt) errs.expiresAt = "กรุณาเลือกวันหมดอายุ (หรือวันครบกำหนดชำระรอบถัดไป)";
    const price = linked ? null : draft.price.trim() ? Number(draft.price.replace(/,/g, "")) : null;
    if (price != null && (!Number.isFinite(price) || price < 0)) errs.price = "ใส่ตัวเลข เช่น 450";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const err = await onSubmit({
        name: draft.name, vendorName: draft.vendorName || null, registeredAt: draft.registeredAt, expiresAt: draft.expiresAt,
        price, billingCycle: draft.billingCycle || null, contractId: linked ? Number(draft.contractId) : null, autoRenew: draft.autoRenew, nameservers: draft.nameservers || null, note: draft.note || null,
      });
      if (err) setErrors({ form: err });
    });
  }

  async function remove() {
    const ok = await confirm({ title: `ลบโดเมน ${domain?.name}?`, description: "ลบออกจากทะเบียนถาวร บริการที่ผูกไว้จะเลิกผูกเอง (บันทึกใน Audit log)", confirmLabel: "ลบโดเมนนี้", tone: "destructive" });
    if (ok) start(async () => { await onDelete(); });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>{domain ? `แก้ไขโดเมน ${domain.name}` : "เพิ่มโดเมน"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
            <Field id="f-name" label="ชื่อโดเมน" required error={errors.name} hint="เช่น semed.co.th (ไม่ต้องใส่ www หรือ https://)">
              <Input value={draft.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="ผู้รับจดโดเมน" hint="พิมพ์ชื่อร้าน — มีในทะเบียนผู้ให้บริการแล้วจะผูกให้ ไม่มีจะเพิ่มให้">
              <Input value={draft.vendorName} onChange={(e) => set("vendorName", e.target.value)} list="monitor-vendors" autoComplete="off" />
            </Field>
            <datalist id="monitor-vendors">{vendors.map((v) => <option key={v} value={v} />)}</datalist>
            <Field label="สัญญาค่าจดโดเมน" hint={draft.contractId ? "วันหมดอายุ ราคา และการแจ้งเตือนใช้ตามสัญญา — ต่ออายุแล้วแก้วันหมดที่หน้าสัญญา" : "แนะนำ — ลงค่าจดโดเมนเป็นสัญญาในทะเบียนสัญญาก่อน แล้วเลือกที่นี่ ค่าใช้จ่ายจะแยกจากค่าโฮสติ้ง"}>
              <Select value={draft.contractId} onChange={(e) => set("contractId", e.target.value)}>
                <option value="">— ไม่ผูก (กรอกวันหมดเอง) —</option>
                {contracts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="วันที่จดทะเบียน" hint="ไม่บังคับ">
                <DatePicker value={draft.registeredAt} onChange={(v) => set("registeredAt", v)} quick="past" />
              </Field>
              {!draft.contractId && <Field id="f-expiresAt" label="วันหมดอายุ" required error={errors.expiresAt} hint="วันครบกำหนดชำระรอบถัดไป">
                <DatePicker value={draft.expiresAt} onChange={(v) => set("expiresAt", v)} />
              </Field>}
            </div>
            {!draft.contractId && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-price" label="ราคาต่อรอบ (บาท)" error={errors.price} hint="ไม่บังคับ">
                <Input value={draft.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" />
              </Field>
              <Field label="รอบชำระ">
                <Select value={draft.billingCycle} onChange={(e) => set("billingCycle", e.target.value)}>
                  {DOMAIN_BILLING_CYCLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </Field>
            </div>}
            <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5" checked={draft.autoRenew} onChange={(e) => set("autoRenew", e.target.checked)} />ตั้งต่ออายุอัตโนมัติไว้กับผู้รับจด</label>
            <Field label="Nameserver" hint="ไม่บังคับ เช่น th55.hostatom.com, th56.hostatom.com">
              <Input value={draft.nameservers} onChange={(e) => set("nameservers", e.target.value)} spellCheck={false} />
            </Field>
            <Field label="หมายเหตุ" hint="ไม่บังคับ เช่น บัญชีที่ใช้จด วิธีชำระเงิน">
              <Textarea value={draft.note} onChange={(e) => set("note", e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            {domain && canDelete && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={remove} disabled={pending}>ลบโดเมนนี้</Button>}
            <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{domain ? "บันทึก" : "เพิ่มโดเมน"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}

// ── หยุดตรวจชั่วคราว ─────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const localValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function MonitorPauseDialog({
  open, onOpenChange, service, onSubmit,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; service: MonitorServiceRow | null;
  onSubmit: (untilIso: string, reason: string) => Promise<string | null>;
}) {
  // ค่าเริ่มต้น = อีก 2 ชั่วโมง (เวลาของเครื่องผู้ใช้ = เวลาไทย) — คำนวณตอนเปิด (ผู้เรียกเปลี่ยน key)
  const [until, setUntil] = useState(() => localValue(new Date(Date.now() + 2 * 3600_000)));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const t = until ? new Date(until) : null;
    if (!t || !Number.isFinite(t.getTime())) errs.until = "กรุณาเลือกวันและเวลา";
    else if (t.getTime() <= Date.now()) errs.until = "ต้องเป็นเวลาในอนาคต";
    if (!reason.trim()) errs.reason = "กรุณาบอกเหตุผล";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const err = await onSubmit(t!.toISOString(), reason);
      if (err) setErrors({ form: err });
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) onOpenChange(v); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>หยุดตรวจ {service?.name} ชั่วคราว</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
            <p className="text-sm text-muted-foreground">ระหว่างหยุดตรวจไม่แจ้งเตือนและไม่นับเป็นล่ม เหมาะกับช่วงปิดปรับปรุงหรือย้ายโฮสต์ ครบเวลาแล้วกลับมาตรวจเอง</p>
            <Field id="f-until" label="กลับมาตรวจเมื่อ" required error={errors.until} hint="หยุดได้ครั้งละไม่เกิน 30 วัน">
              <DateTimePicker value={until} onChange={setUntil} aria-label="กลับมาตรวจเมื่อ" />
            </Field>
            <Field id="f-reason" label="เหตุผล" required error={errors.reason} hint="เช่น ปิดปรับปรุงระบบ ย้ายโฮสต์">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>หยุดตรวจ</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
