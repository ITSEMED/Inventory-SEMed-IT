"use client";

import { useState } from "react";
import type { Department, Site } from "@prisma/client";
import { AlertCircle, CheckCircle2, Loader2, Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReportFormProps {
  departments: Department[];
  sites: Site[];
}

const PROBLEM_TYPES = [
  { value: "hardware", label: "Hardware ปัญหาฮาร์ดแวร์" },
  { value: "software", label: "Software ปัญหาซอฟต์แวร์" },
  { value: "network", label: "Network ปัญหาเครือข่าย" },
  { value: "other", label: "อื่นๆ" },
];

const PRIORITIES = [
  { value: "low", label: "ต่ำ (Low)" },
  { value: "medium", label: "ปานกลาง (Medium)" },
  { value: "high", label: "สูง (High)" },
];

const OTHER_LOCATION = "__OTHER__";

type FormErrors = Partial<Record<
  "reporterName" | "departmentId" | "problemTypes" | "description" | "incidentDate" | "location" | "priority",
  string
>>;

export function ReportForm({ departments, sites }: ReportFormProps) {
  const [reporterName, setReporterName] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [problemTypes, setProblemTypes] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [location, setLocation] = useState("");
  const [customLocation, setCustomLocation] = useState("");
  const [priority, setPriority] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [requestNo, setRequestNo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleProblemType = (value: string) => {
    setProblemTypes((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );
  };

  function validate(): FormErrors {
    const next: FormErrors = {};
    if (!reporterName.trim()) next.reporterName = "กรุณากรอกชื่อ-นามสกุล";
    if (!departmentId) next.departmentId = "กรุณาเลือกแผนก";
    if (problemTypes.length === 0) next.problemTypes = "กรุณาเลือกอย่างน้อย 1 รายการ";
    if (!description.trim()) next.description = "กรุณากรอกรายละเอียดปัญหา";
    if (!incidentDate) next.incidentDate = "กรุณาเลือกวันที่เริ่มมีปัญหา";
    if (!location) next.location = "กรุณาเลือกสถานที่ใช้งาน";
    if (location === OTHER_LOCATION && !customLocation.trim()) next.location = "กรุณาระบุสถานที่";
    if (!priority) next.priority = "กรุณาเลือกความเร่งด่วน";
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validate();
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setLoading(true);
    setSubmitError("");

    try {
      const res = await fetch("/api/report-issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reporterName: reporterName.trim(),
          reporterPhone: reporterPhone.trim() || undefined,
          departmentId: departmentId ? Number(departmentId) : undefined,
          problemTypes,
          description: description.trim(),
          incidentDate,
          location: location === OTHER_LOCATION ? customLocation.trim() : location,
          priority,
          website: honeypot,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setSubmitError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
        setLoading(false);
        return;
      }

      setRequestNo(data.requestNo);
    } catch {
      setSubmitError("ไม่สามารถส่งข้อมูลได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
      setLoading(false);
    }
  }

  async function copyRequestNo() {
    if (!requestNo) return;
    try {
      await navigator.clipboard.writeText(requestNo);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  if (requestNo) {
    return (
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        </div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">ส่งคำร้องเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ขอบคุณครับ ฝ่าย IT จะดำเนินการโดยเร็วที่สุด</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-background/60 px-4 py-2.5">
          <span className="text-xs text-muted-foreground">เลขที่คำร้อง</span>
          <span className="font-mono text-sm font-semibold text-primary">{requestNo}</span>
          <button
            type="button"
            onClick={copyRequestNo}
            className="ml-1 rounded-lg p-1 text-muted-foreground transition-colors hover:text-foreground"
            title="คัดลอกเลขที่คำร้อง"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">กรุณาบันทึกเลขที่คำร้องนี้ไว้เผื่อสอบถามภายหลัง</p>
        <a
          href={`/track/${requestNo}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-all hover:bg-primary/15"
        >
          ติดตามสถานะคำร้อง
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Honeypot — hidden from real users */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden opacity-0"
        tabIndex={-1}
        autoComplete="off"
      />

      {/* 1. Reporter name */}
      <Field label="ชื่อ-นามสกุล" required error={errors.reporterName}>
        <input
          type="text"
          value={reporterName}
          onChange={(e) => setReporterName(e.target.value)}
          placeholder="ชื่อ นามสกุล"
          className={inputClass(!!errors.reporterName)}
        />
      </Field>

      {/* Reporter phone (optional) */}
      <Field label="เบอร์โทรติดต่อกลับ (ไม่บังคับ)">
        <input
          type="tel"
          value={reporterPhone}
          onChange={(e) => setReporterPhone(e.target.value)}
          placeholder="0xx-xxx-xxxx"
          className={inputClass(false)}
        />
      </Field>

      {/* 2. Department */}
      <Field label="แผนก (Departments)" required error={errors.departmentId}>
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className={inputClass(!!errors.departmentId)}
        >
          <option value="">-- เลือกแผนก --</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>
      </Field>

      {/* 3. Problem types */}
      <Field label="ข้อมูลอุปกรณ์/ระบบที่ต้องการซ่อมแซม" required error={errors.problemTypes}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PROBLEM_TYPES.map((opt) => (
            <label
              key={opt.value}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-all",
                problemTypes.includes(opt.value)
                  ? "border-primary/40 bg-primary/10 text-foreground"
                  : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40"
              )}
            >
              <input
                type="checkbox"
                checked={problemTypes.includes(opt.value)}
                onChange={() => toggleProblemType(opt.value)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              {opt.label}
            </label>
          ))}
        </div>
      </Field>

      {/* 4. Description */}
      <Field label="รายละเอียดลักษณะของปัญหา" required error={errors.description}>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="อธิบายอาการ / ปัญหาที่พบโดยละเอียด"
          rows={4}
          className={inputClass(!!errors.description)}
        />
      </Field>

      {/* 5. Incident date */}
      <Field label="วันที่เริ่มมีปัญหา" required error={errors.incidentDate}>
        <input
          type="date"
          value={incidentDate}
          onChange={(e) => setIncidentDate(e.target.value)}
          className={inputClass(!!errors.incidentDate)}
        />
      </Field>

      {/* 6. Location */}
      <Field label="สถานที่ใช้งาน" required error={errors.location}>
        <select
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className={inputClass(!!errors.location)}
        >
          <option value="">-- เลือกสถานที่ --</option>
          {sites.map((s) => (
            <option key={s.id} value={s.name}>
              {s.code} — {s.name}
            </option>
          ))}
          <option value={OTHER_LOCATION}>อื่นๆ (ระบุสถานที่)</option>
        </select>
        {location === OTHER_LOCATION && (
          <input
            type="text"
            value={customLocation}
            onChange={(e) => setCustomLocation(e.target.value)}
            placeholder="ระบุสถานที่ใช้งาน"
            className={cn(inputClass(!!errors.location), "mt-2")}
          />
        )}
      </Field>

      {/* 7. Priority */}
      <Field label="ความเร่งด่วนในการแก้ไขปัญหา" required error={errors.priority}>
        <div className="flex flex-col gap-2 sm:flex-row">
          {PRIORITIES.map((opt) => (
            <label
              key={opt.value}
              className={cn(
                "flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-all",
                priority === opt.value
                  ? "border-primary/40 bg-primary/10 text-foreground"
                  : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40"
              )}
            >
              <input
                type="radio"
                name="priority"
                checked={priority === opt.value}
                onChange={() => setPriority(opt.value)}
                className="h-4 w-4 border-border accent-primary"
              />
              {opt.label}
            </label>
          ))}
        </div>
      </Field>

      {submitError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
          <p className="text-xs text-destructive">{submitError}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-primary py-3 text-sm font-semibold tracking-tight text-primary-foreground transition-all duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary"
      >
        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {loading ? "กำลังส่ง..." : "ส่งคำร้อง"}
      </button>
    </form>
  );
}

function inputClass(hasError: boolean) {
  return cn(
    "w-full rounded-xl border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all focus:outline-none focus:ring-2 focus:ring-primary/15",
    hasError ? "border-destructive/50 focus:border-destructive/60" : "border-border focus:border-primary/40"
  );
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium tracking-tight text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      {children}
      {error && <p className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}
