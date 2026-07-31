"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { formatDate } from "@/lib/utils";
import { formatTrackToken } from "@/lib/track-token";
import { LoanDevicePicker, type LoanableAsset } from "./loan-device-picker";

type DepartmentOption = { id: number; name: string };

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function LoanRequestForm({ assets, departments }: { assets: LoanableAsset[]; departments: DepartmentOption[] }) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ loanNo: string; trackToken: string | null } | null>(null);
  const [honeypot, setHoneypot] = useState("");

  const [assetId, setAssetId] = useState("");
  const [borrowerName, setBorrowerName] = useState("");
  const [borrowerSurname, setBorrowerSurname] = useState("");
  const [borrowerPhone, setBorrowerPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [purpose, setPurpose] = useState("");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [signature, setSignature] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!assetId) { toast.error("กรุณาเลือกอุปกรณ์"); return; }
    if (!borrowerName.trim()) { toast.error("กรุณากรอกชื่อ-นามสกุล"); return; }
    if (!purpose.trim()) { toast.error("กรุณาระบุงานที่ใช้"); return; }
    if (!startDate || !endDate) { toast.error("กรุณาเลือกวันที่จะใช้และวันที่คืน"); return; }
    setSubmitting(true);
    try {
      const res = await fetch("/api/loan-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId: Number(assetId), borrowerName, borrowerSurname: borrowerSurname || undefined,
          borrowerPhone: borrowerPhone || undefined, departmentId: departmentId ? Number(departmentId) : undefined,
          purpose, startDate, endDate, signatureDataUrl: signature ?? undefined, website: honeypot,
        }),
      });
      const data = await res.json();
      if (!data.success) { toast.error(data.error ?? "ส่งคำขอไม่สำเร็จ"); return; }
      setResult({ loanNo: data.loanNo, trackToken: data.trackToken ?? null });
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        </div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">ส่งคำขอยืมแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">เลขที่คำขอ <span className="font-mono text-primary">{result.loanNo}</span></p>
        </div>

        {result.trackToken && (
          <div className="w-full rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <p className="text-xs text-muted-foreground">รหัสติดตาม — เก็บไว้ใช้ดูสถานะเอง</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-primary">{formatTrackToken(result.trackToken)}</p>
            <a href={`/track-loan/${result.trackToken}`} className="mt-2 inline-block text-xs text-primary underline-offset-2 hover:underline">
              เปิดหน้าติดตามสถานะ →
            </a>
          </div>
        )}

        <p className="text-xs text-muted-foreground">รอ IT ตรวจสอบและอนุมัติ</p>
      </div>
    );
  }

  const picked = assets.find((a) => String(a.id) === assetId);

  return (
    <form onSubmit={submit} className="grid gap-3">
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <div>
        <p className="mb-1.5 text-sm font-medium text-foreground">อุปกรณ์ที่ต้องการยืม</p>
        <LoanDevicePicker assets={assets} value={assetId} onChange={setAssetId} />
        {picked?.bookedUntil && (
          <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
            เครื่องนี้ติดจองถึง {formatDate(picked.bookedUntil)}{picked.bookedPurpose ? ` (${picked.bookedPurpose})` : ""} — เลือกวันหลังจากนั้น หรือเลือกเครื่องอื่น
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="ชื่อ"><Input value={borrowerName} onChange={(e) => setBorrowerName(e.target.value)} required /></Field>
        <Field label="นามสกุล" hint="ไม่บังคับ"><Input value={borrowerSurname} onChange={(e) => setBorrowerSurname(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="เบอร์โทร" hint="ไม่บังคับ"><Input value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} type="tel" /></Field>
        <Field label="แผนก" hint="ไม่บังคับ">
          <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">ไม่ระบุ</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="ใช้สำหรับงานอะไร"><Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="วันที่จะใช้"><DatePicker value={startDate} onChange={setStartDate} /></Field>
        <Field label="วันที่คืน"><DatePicker value={endDate} onChange={setEndDate} /></Field>
      </div>

      <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
        <p className="mb-2 text-xs font-semibold text-foreground">ลายเซ็นผู้ยืม (ไม่บังคับ)</p>
        {signature ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
            <span className="flex-1 text-xs text-emerald-600 dark:text-emerald-400">เซ็นแล้ว</span>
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
