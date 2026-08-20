"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { formatTrackToken } from "@/lib/track-token";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { LoanDevicePicker, type LoanableAsset } from "./loan-device-picker";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER_OPTIONAL, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LoanRequestForm({ assets, departments, employees }: { assets: LoanableAsset[]; departments: DepartmentOption[]; employees: EmployeeOption[] }) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    created: { loanNo: string; assetLabel: string }[];
    skipped: { assetLabel: string; reason: string }[];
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
  const [borrowerSurname, setBorrowerSurname] = useState("");
  const [borrowerPhone, setBorrowerPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  // เลือกชื่อพนักงานจากทะเบียน → เติมแผนกอัตโนมัติ (แพตเทิร์นเดียวกับ procurement-request-form)
  // allowCreate ของ Combobox เปิดไว้ (ค่า default) — คนนอกทะเบียนพนักงานยังพิมพ์ชื่อเองแล้วส่งได้ตามเดิม
  function pickBorrower(name: string) {
    setBorrowerName(name);
    const emp = employees.find((e) => e.fullName === name);
    if (!emp) return; // พิมพ์เอง ไม่ใช่เลือกจากรายชื่อ — ไม่ต้องแตะช่องอื่น
    setBorrowerSurname(""); // fullName ของพนักงานรวมนามสกุลไว้แล้ว กันซ้ำถ้าเคยพิมพ์นามสกุลไว้ก่อนหน้า
    const deptId = departmentIdForEmployee(emp, departments);
    if (deptId) setDepartmentId(deptId);
  }
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  // ย้ายโฟกัสไปหัวข้อผลลัพธ์ตอนส่งสำเร็จ — ไม่งั้นรายการเครื่อง+รหัสติดตามเงียบสำหรับ screen reader
  useEffect(() => {
    if (result) successHeadingRef.current?.focus();
  }, [result]);

  // เตือนก่อนออกถ้ากรอกไว้แล้วแต่ยังไม่ส่ง — ปุ่ม "กลับหน้าบริการ" ที่เพิ่งเพิ่มทำให้ออกจากหน้านี้ได้ง่ายขึ้น
  // ปิดเงื่อนไขทันทีที่ส่งสำเร็จ (มี result) ไม่งั้นกดลิงก์ในการ์ดผลลัพธ์จะโดนถามซ้ำ ไม่นับ startDate เพราะ default เป็นวันนี้อยู่แล้ว
  const dirty = !result && (
    assetIds.size > 0 || !!borrowerName.trim() || !!borrowerSurname.trim() || !!borrowerPhone.trim() ||
    !!departmentId || !!purpose.trim() || !!endDate || signature !== null
  );
  useUnsavedChangesGuard(dirty);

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
      const first = document.getElementById(`f-${Object.keys(v)[0]}`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/loan-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetIds: Array.from(assetIds), borrowerName, borrowerSurname: borrowerSurname || undefined,
          borrowerPhone: borrowerPhone || undefined, departmentId: departmentId ? Number(departmentId) : undefined,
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
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <CheckCircle2 className="h-8 w-8 text-primary" />
        </div>
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">
            ส่งคำขอยืมแล้ว {result.created.length} เครื่อง
          </h2>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {result.created.map((c) => (
              <li key={c.loanNo}><span className="font-mono text-primary">{c.loanNo}</span> · {c.assetLabel}</li>
            ))}
          </ul>
        </div>

        {result.skipped.length > 0 && (
          <div className="w-full rounded-xl border border-warm/25 bg-warm/[0.06] p-3 text-left">
            <p className="text-xs font-medium text-warm">
              {result.skipped.length} เครื่องไม่ได้ถูกส่งคำขอ — เหตุผลแยกตามเครื่อง
            </p>
            <ul className="mt-1 text-xs text-muted-foreground">
              {result.skipped.map((s, i) => <li key={i}>· {s.assetLabel} — {s.reason}</li>)}
            </ul>
          </div>
        )}

        {result.requestGroupToken && (
          <div className="w-full rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <p className="text-xs text-muted-foreground">รหัสติดตาม — เก็บไว้ใช้ดูสถานะทุกเครื่องในคำขอนี้</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-primary">{formatTrackToken(result.requestGroupToken)}</p>
            <a href={`/track-loan/${result.requestGroupToken}`} className="mt-2 inline-block text-xs text-primary underline-offset-2 hover:underline">
              เปิดหน้าติดตามสถานะ →
            </a>
          </div>
        )}

        <p className="text-xs text-muted-foreground">รอ IT ตรวจสอบและอนุมัติ</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <div id="f-assets">
        <p className="mb-1.5 text-sm font-medium text-foreground">อุปกรณ์ที่ต้องการยืม (เลือกได้มากกว่า 1 ชิ้น)</p>
        <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} />
        {assetIds.size > 0 && (
          <p className="mt-2 text-xs text-primary">
            เลือกแล้ว {assetIds.size} เครื่อง: {assets.filter((a) => assetIds.has(a.id)).map((a) => a.label).join(", ")}
          </p>
        )}
        {errors.assets && <p role="alert" className="mt-2 text-sm text-destructive">{errors.assets}</p>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div id="f-borrowerName">
          <Field label="ชื่อผู้ขอ" error={errors.borrowerName} hint="เลือกจากรายชื่อ หรือพิมพ์เอง">
            <Combobox value={borrowerName} onChange={pickBorrower} options={employees.map((e) => e.fullName)} placeholder="เลือกชื่อพนักงาน หรือพิมพ์เอง…" />
          </Field>
        </div>
        <Field label="นามสกุล (ไม่บังคับ)" hint="เว้นว่างถ้าเลือกชื่อจากรายการแล้ว"><Input value={borrowerSurname} onChange={(e) => setBorrowerSurname(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} type="tel" /></Field>
        <Field label="แผนก" hint="ไม่บังคับ">
          <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">{DEPARTMENT_PLACEHOLDER_OPTIONAL}</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d)}</option>)}
          </Select>
        </Field>
      </div>
      <div id="f-purpose"><Field label="ใช้สำหรับงานอะไร" error={errors.purpose}><Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} required /></Field></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div id="f-startDate"><Field label="วันที่จะใช้" error={errors.startDate}><DatePicker value={startDate} onChange={setStartDate} min={todayISO()} /></Field></div>
        <div id="f-endDate"><Field label="วันที่คืน" error={errors.endDate}><DatePicker value={endDate} onChange={setEndDate} min={startDate || todayISO()} /></Field></div>
      </div>

      <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
        <p className="mb-2 text-xs font-semibold text-foreground">ลายเซ็นผู้ยืม (ไม่บังคับ)</p>
        {signature ? (
          <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
            <span className="flex-1 text-xs text-primary">เซ็นแล้ว</span>
            <button type="button" onClick={() => setSignature(null)} className="text-xs text-muted-foreground hover:text-foreground">เซ็นใหม่</button>
          </div>
        ) : (
          <SignaturePad onSave={setSignature} />
        )}
      </div>

      <Button type="submit" variant="primary" loading={submitting} className="mt-1">ส่งคำขอยืม</Button>
    </form>
  );
}
