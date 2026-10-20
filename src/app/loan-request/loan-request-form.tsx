"use client";

import { useState } from "react";
import { toast } from "sonner";
import { focusFirstError } from "@/lib/focus-first-error";
import { ServiceDone } from "@/components/public/service-done";
import { FormSubmitBar, SERVICE_FORM_ID } from "@/components/public/form-submit-bar";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { SignatureField } from "@/components/public/signature-field";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { LoanDevicePicker, type LoanableAsset } from "./loan-device-picker";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER_OPTIONAL, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

/** ช่องของฟอร์มนี้สูงและตัวอักษรเท่าฟอร์มแจ้งซ่อม กราฟิก เบิก (inputClass ของฟอร์มเหล่านั้น) */
const CONTROL = "h-auto px-3.5 py-3 text-base";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LoanRequestForm({ assets, departments, employees }: { assets: LoanableAsset[]; departments: DepartmentOption[]; employees: EmployeeOption[] }) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    created: { loanNo: string; assetLabel: string; deviceName?: string | null }[];
    skipped: { assetLabel: string; deviceName?: string | null; reason: string }[];
    requestGroupToken: string | null;
  } | null>(null);
  const [honeypot, setHoneypot] = useState("");

  const [assetIds, setAssetIds] = useState<Set<number>>(new Set());
  function toggleAsset(id: number) {
    setAssetIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  const [borrowerName, setBorrowerName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  // เลือกชื่อพนักงานจากทะเบียน → เติมแผนกอัตโนมัติ (แพตเทิร์นเดียวกับ procurement-request-form)
  // allowCreate ของ Combobox เปิดไว้ (ค่า default) — คนนอกทะเบียนพนักงานยังพิมพ์ชื่อเต็มเองแล้วส่งได้ตามเดิม
  // เดิมมีช่อง "นามสกุล" แยกด้วย แต่ fullName ที่เลือกจากรายชื่อรวมนามสกุลไว้แล้ว ช่องแยกเลยซ้ำซ้อน/สับสน
  // (ผู้ใช้แจ้ง 2569-08-20) — ตัดออก ให้เหมือน procurement-request-form ที่มีช่องชื่อเดียว
  function pickBorrower(name: string) {
    setBorrowerName(name);
    const emp = employees.find((e) => e.fullName === name);
    if (!emp) return; // พิมพ์เอง ไม่ใช่เลือกจากรายชื่อ — ไม่ต้องแตะช่องอื่น
    const deptId = departmentIdForEmployee(emp, departments);
    if (deptId) setDepartmentId(deptId);
  }
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});




  // เตือนก่อนออกถ้ากรอกไว้แล้วแต่ยังไม่ส่ง — ปุ่ม "กลับหน้าบริการ" ที่เพิ่งเพิ่มทำให้ออกจากหน้านี้ได้ง่ายขึ้น
  // ปิดเงื่อนไขทันทีที่ส่งสำเร็จ (มี result) ไม่งั้นกดลิงก์ในการ์ดผลลัพธ์จะโดนถามซ้ำ ไม่นับ startDate เพราะ default เป็นวันนี้อยู่แล้ว
  const dirty = !result && (
    assetIds.size > 0 || !!borrowerName.trim() ||
    !!departmentId || !!purpose.trim() || !!endDate || signature !== null
  );
  const guardDialog = usePageExitGuard(dirty);

  // เดิมเช็คทีละเงื่อนไขแล้ว toast ทีละอัน — ผู้แจ้งแก้ได้ทีละจุด ส่งใหม่แล้วเจอ error ถัดไปเรื่อยๆ
  // รวบรวม error ทั้งหมดครั้งเดียวเหมือนฟอร์ม report-issue/procurement-request ให้เห็นครบตั้งแต่รอบแรก
  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (assetIds.size === 0) next.assets = "กรุณาเลือกอุปกรณ์อย่างน้อย 1 ชิ้น";
    if (!borrowerName.trim()) next.borrowerName = "กรุณากรอกชื่อ";
    if (!purpose.trim()) next.purpose = "กรุณาระบุงานที่ใช้";
    if (!startDate) next.startDate = "กรุณาเลือกวันที่จะใช้";
    if (!endDate) next.endDate = "กรุณาเลือกวันที่คืน";
    if (startDate && endDate && endDate < startDate) next.endDate = "วันที่คืนต้องไม่ก่อนวันที่จะใช้";
    return next;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      focusFirstError(v);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/loan-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetIds: Array.from(assetIds), borrowerName,
          departmentId: departmentId ? Number(departmentId) : undefined,
          purpose, startDate, endDate, signatureDataUrl: signature ?? undefined, website: honeypot,
        }),
      });
      const data = await res.json();
      if (!data.success) { toast.error(data.error ?? "ส่งคำขอไม่สำเร็จ"); return; }
      setResult({ created: data.created, skipped: data.skipped, requestGroupToken: data.requestGroupToken ?? null });
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <ServiceDone
        heading={`ส่งคำขอยืมแล้ว ${result.created.length} เครื่อง`}
        sub="รอ IT ตรวจสอบและอนุมัติ"
        trackToken={result.requestGroupToken}
        trackLabel="รหัสติดตาม เก็บไว้ใช้ดูสถานะทุกเครื่องในคำขอนี้"
        trackHref={result.requestGroupToken ? `/track-loan/${result.requestGroupToken}` : undefined}
        trackCta="ดูสถานะคำขอยืม"
      >
        <ul className="grid gap-1 text-sm text-muted-foreground">
          {result.created.map((c) => (
            <li key={c.loanNo}><span className="font-mono text-foreground">{c.loanNo}</span> · {c.assetLabel}{c.deviceName && <> · <span className="font-mono">{c.deviceName}</span></>}</li>
          ))}
        </ul>
        {result.skipped.length > 0 && (
          <div className="rounded-xl border border-warm/25 bg-warm/[0.06] p-3 text-left">
            <p className="text-sm font-medium text-warm">
              {result.skipped.length} เครื่องไม่ได้ถูกส่งคำขอ — เหตุผลแยกตามเครื่อง
            </p>
            <ul className="mt-1 text-sm text-muted-foreground">
              {result.skipped.map((s, i) => <li key={i}>· {s.assetLabel}{s.deviceName && <> · <span className="font-mono">{s.deviceName}</span></>} — {s.reason}</li>)}
            </ul>
          </div>
        )}
      </ServiceDone>
    );
  }

  return (
    <form id={SERVICE_FORM_ID} onSubmit={submit} className="nxsf-form" noValidate>
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <section className="nxsf-sec">
      <h2>อุปกรณ์ที่ต้องการยืม <small>เลือกได้มากกว่า 1 ชิ้น</small></h2>
      <div id="f-assets">
        <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} />
        {assetIds.size > 0 && <p className="nxsf-picked" aria-live="polite">เลือกแล้ว <b>{assetIds.size} เครื่อง</b></p>}
        {errors.assets && <p role="alert" className="nxsf-err">{errors.assets}</p>}
        <p className="nxsf-help">เครื่องที่ติดจองยังเลือกได้ ฝ่าย IT ตรวจวันที่ชนกันตอนอนุมัติ</p>
      </div>

      </section>

      <section className="nxsf-sec">
      <h2>ผู้ขอและการใช้งาน</h2>
      <div id="f-borrowerName">
        <Field size="lg" label="ชื่อผู้ขอ" required error={errors.borrowerName} hint="เลือกจากรายชื่อ หรือพิมพ์ชื่อ-นามสกุลเอง">
          <Combobox value={borrowerName} onChange={pickBorrower} options={employees.map((e) => e.fullName)} placeholder="เลือกชื่อพนักงาน หรือพิมพ์เอง…" openDirection="down" className={CONTROL} />
        </Field>
      </div>
      {/* ไม่ถามเบอร์โทรแล้ว (ผู้ใช้สั่ง 2569-09-28) — คอลัมน์ borrowerPhone ยังอยู่เพื่อข้อมูลเก่า */}
      <Field size="lg" label="แผนก (ไม่บังคับ)">
        <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={CONTROL}>
          <option value="">{DEPARTMENT_PLACEHOLDER_OPTIONAL}</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d)}</option>)}
        </Select>
      </Field>
      <div id="f-purpose"><Field size="lg" label="ใช้สำหรับงานอะไร" required error={errors.purpose}><Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} required className="px-3.5 py-3 text-base" /></Field></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div id="f-startDate"><Field size="lg" label="วันที่จะใช้" required error={errors.startDate}><DatePicker value={startDate} onChange={setStartDate} min={todayISO()} className={CONTROL} /></Field></div>
        <div id="f-endDate"><Field size="lg" label="วันที่คืน" required error={errors.endDate}><DatePicker value={endDate} onChange={setEndDate} min={startDate || todayISO()} className={CONTROL} /></Field></div>
      </div>

      <div className="nxsf-f">
        <span className="nxsf-lb">ลายเซ็นผู้ยืม <small>ไม่บังคับ</small></span>
        <SignatureField onChange={setSignature} />
      </div>

      </section>

      <FormSubmitBar label="ส่งคำขอยืม" loading={submitting} />
      {guardDialog}
    </form>
  );
}
