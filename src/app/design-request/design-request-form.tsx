"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Copy, Check, ImagePlus, X, Camera } from "lucide-react";
import { ServiceSuccessIcon } from "@/components/public/service-success-panel";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { formatTrackToken } from "@/lib/track-token";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

interface DesignRequestFormProps {
  departments: DepartmentOption[];
  employees: EmployeeOption[];
  /** ตัวเลือก "ลักษณะงาน" ที่แอดมินตั้งไว้ที่ /settings/design-work-types (ส่งมาจาก server) */
  workTypes: string[];
}

const MAX_FILES = 5;
const UPLOAD_CONCURRENCY = 3;
/** เก็บเฉพาะข้อความ (ไม่รวมรูป) กันข้อมูลหายถ้าแท็บถูกระบบปฏิบัติการ reclaim ระหว่างพิมพ์ — เหมือน report-issue */
const DRAFT_KEY = "design-request-draft-v1";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type FormState = {
  requesterName: string;
  requesterPhone: string;
  departmentId: string;
  workType: string;
  title: string;
  description: string;
  sizeSpec: string;
  quantity: string;
  channel: string;
  requestedDueDate: string;
};
const EMPTY: FormState = {
  requesterName: "", requesterPhone: "", departmentId: "", workType: "", title: "",
  description: "", sizeSpec: "", quantity: "", channel: "", requestedDueDate: "",
};

export function DesignRequestForm({ departments, employees, workTypes }: DesignRequestFormProps) {
  const [v, setV] = useState<FormState>(EMPTY);
  const [files, setFiles] = useState<{ path: string; sizeKB: number; preview: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [requestNo, setRequestNo] = useState<string | null>(null);
  const [trackToken, setTrackToken] = useState<string>("");
  const [copied, setCopied] = useState<"no" | "code" | null>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (requestNo) successHeadingRef.current?.focus();
  }, [requestNo]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<FormState>;
      setV((p) => ({ ...p, ...draft }));
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (requestNo) return;
    try {
      const hasContent = Object.values(v).some(Boolean);
      if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify(v));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* ignore */ }
  }, [v, requestNo]);

  const dirty = !trackToken && (files.length > 0 || Object.values(v).some(Boolean));
  const guardDialog = useUnsavedChangesGuard(dirty);

  const set = (k: keyof FormState, val: string) => setV((p) => ({ ...p, [k]: val }));

  const employeeNames = employees.map((e) => e.fullName);
  function pickRequesterName(val: string) {
    set("requesterName", val);
    const emp = employees.find((e) => e.fullName === val);
    const deptId = departmentIdForEmployee(emp, departments);
    if (deptId) set("departmentId", deptId);
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!v.requesterName.trim()) next.requesterName = "กรุณากรอกชื่อ-นามสกุลผู้ขอ";
    if (!v.workType) next.workType = "กรุณาเลือกลักษณะงาน";
    if (!v.title.trim()) next.title = "กรุณากรอกชื่องาน";
    if (!v.description.trim()) next.description = "กรุณากรอกรายละเอียดงาน";
    if (!v.requestedDueDate) next.requestedDueDate = "กรุณาระบุวันที่ต้องการใช้งาน";
    return next;
  }

  async function uploadFiles(list: FileList) {
    const room = MAX_FILES - files.length;
    if (room <= 0) return;
    const chosen = Array.from(list).filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (chosen.length === 0) return;
    setUploading(true);
    const uploadOne = async (file: File) => {
      const preview = URL.createObjectURL(file);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/design-request/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (res.ok && data.path) return { path: data.path as string, sizeKB: data.sizeKB as number, preview };
        URL.revokeObjectURL(preview); setSubmitError(data.error ?? "อัปโหลดรูปไม่สำเร็จ"); return null;
      } catch { URL.revokeObjectURL(preview); setSubmitError("อัปโหลดรูปไม่สำเร็จ"); return null; }
    };
    for (let i = 0; i < chosen.length; i += UPLOAD_CONCURRENCY) {
      const batch = await Promise.all(chosen.slice(i, i + UPLOAD_CONCURRENCY).map(uploadOne));
      const ok = batch.filter((x): x is NonNullable<typeof x> => x !== null);
      if (ok.length) setFiles((p) => [...p, ...ok]);
    }
    setUploading(false);
  }
  function removeFile(path: string) {
    setFiles((p) => { const t = p.find((x) => x.path === path); if (t) URL.revokeObjectURL(t.preview); return p.filter((x) => x.path !== path); });
  }
  function onDropFiles(e: React.DragEvent) { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files); }
  function onPasteFiles(e: React.ClipboardEvent) { if (e.clipboardData.files?.length) { e.preventDefault(); uploadFiles(e.clipboardData.files); } }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(); setErrors(errs);
    if (Object.keys(errs).length > 0) {
      const first = document.getElementById(`f-${Object.keys(errs)[0]}`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      first?.focus?.({ preventScroll: true });
      return;
    }
    setLoading(true); setSubmitError("");
    try {
      const res = await fetch("/api/design-request", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requesterName: v.requesterName.trim(),
          requesterPhone: v.requesterPhone.trim() || undefined,
          departmentId: v.departmentId ? Number(v.departmentId) : undefined,
          workType: v.workType,
          title: v.title.trim(),
          description: v.description.trim(),
          sizeSpec: v.sizeSpec.trim() || undefined,
          quantity: v.quantity ? Number(v.quantity) : undefined,
          channel: v.channel.trim() || undefined,
          requestedDueDate: v.requestedDueDate,
          attachments: files.map((f) => f.path),
          website: honeypot,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) { setSubmitError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่"); setLoading(false); return; }
      setTrackToken(data.trackToken ?? "");
      setRequestNo(data.requestNo);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    } catch { setSubmitError("ส่งข้อมูลไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่"); setLoading(false); }
  }

  async function copy(text: string, which: "no" | "code") {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(null), 1500); } catch { /* ignore */ }
  }

  function resetForm() {
    setV(EMPTY); setFiles([]); setErrors({}); setSubmitError("");
    setRequestNo(null); setTrackToken("");
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  if (requestNo) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-5 py-6 text-center">
        <ServiceSuccessIcon service="design" />
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">ส่งคำร้องเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ขอบคุณครับ ฝ่ายกราฟิกจะติดต่อกลับเพื่อยืนยันวันส่งงาน</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-sm text-muted-foreground">เลขที่คำร้อง</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำร้อง" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">{copied === "no" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}</button>
            </span>
          </div>

          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.06)] px-4 py-2.5 dark:shadow-[0_0_24px_-8px_hsl(var(--svc)/0.6)]">
              <span className="text-sm text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-[hsl(var(--svc))]">{formatTrackToken(trackToken)}</span>
                <button type="button" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">{copied === "code" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}</button>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/[0.08] px-4 py-3 text-left text-sm leading-relaxed text-warm">
          <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <b>แคปหน้าจอเก็บรหัสติดตามไว้</b> ใช้เปิดดูสถานะได้ตลอดโดยไม่ต้องเข้าสู่ระบบ —
            ถ้าทำรหัสหาย แจ้งเลขคำร้อง <span className="font-mono">{requestNo}</span> กับฝ่ายกราฟิกทางไลน์ได้
          </span>
        </div>

        {/* /track/[token] คือของคำร้องแจ้งซ่อม IT (repairRequest) เท่านั้น — งานกราฟิกต้องไป
            /track-design/[token] (เดิมก็อปมาจาก report-form.tsx เป๊ะแต่ลืมแก้ path นี้จุดเดียว
            ทำให้ลิงก์ "ติดตามสถานะคำร้อง" หน้าสำเร็จพังทุกใบ ขึ้น "ไม่พบคำร้องนี้" เสมอ) */}
        {trackToken && (
          <a href={`/track-design/${trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.1)] px-4 py-2.5 text-sm font-medium text-[hsl(var(--svc))] transition-colors hover:bg-[hsl(var(--svc)/0.15)]">ติดตามสถานะคำร้อง</a>
        )}

        <button type="button" onClick={resetForm} className="mt-1 text-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline">
          แจ้งงานอื่นเพิ่ม →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ข้อมูลผู้ขอ</h2>
      <FieldWrap id="f-requesterName" label="ชื่อ-นามสกุล" required error={errors.requesterName}>
        <Combobox id="f-requesterName" value={v.requesterName} onChange={pickRequesterName}
          options={employeeNames} placeholder="พิมพ์ค้นหา หรือเลือกชื่อ…" openDirection="down" />
      </FieldWrap>
      <FieldWrap id="f-departmentId" label="แผนก">
        <Select id="f-departmentId" aria-label="แผนก" value={v.departmentId} onChange={(e) => set("departmentId", e.target.value)} className={inputClass(false)}>
          <option value="">{DEPARTMENT_PLACEHOLDER}</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d)}</option>)}
        </Select>
      </FieldWrap>
      <FieldWrap id="f-requesterPhone" label="เบอร์ติดต่อ">
        <input id="f-requesterPhone" type="tel" inputMode="tel" value={v.requesterPhone} onChange={(e) => set("requesterPhone", e.target.value)} className={inputClass(false)} />
      </FieldWrap>

      <h2 className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายละเอียดงาน</h2>
      <FieldWrap id="f-workType" label="ลักษณะงาน" required error={errors.workType}>
        <Select id="f-workType" aria-label="ลักษณะงาน" aria-invalid={!!errors.workType} value={v.workType} onChange={(e) => set("workType", e.target.value)} className={inputClass(!!errors.workType)}>
          <option value="">— เลือก —</option>
          {workTypes.map((w) => <option key={w} value={w}>{w}</option>)}
        </Select>
      </FieldWrap>
      <FieldWrap id="f-title" label="ชื่องาน" required error={errors.title}>
        <input id="f-title" type="text" aria-invalid={!!errors.title} value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="เช่น ป้ายต้อนรับหน้าอาคาร 111" className={inputClass(!!errors.title)} />
      </FieldWrap>
      <FieldWrap id="f-description" label="รายละเอียดงาน" required error={errors.description}>
        <textarea id="f-description" aria-invalid={!!errors.description} value={v.description} onChange={(e) => set("description", e.target.value)} rows={4} placeholder="เนื้อหา/ข้อความ/จุดประสงค์ของงาน" className={inputClass(!!errors.description)} />
      </FieldWrap>
      <FieldWrap id="f-sizeSpec" label="ขนาด/สเปค (ถ้ามี)">
        <input id="f-sizeSpec" type="text" value={v.sizeSpec} onChange={(e) => set("sizeSpec", e.target.value)} placeholder="เช่น 3x1.5 เมตร" className={inputClass(false)} />
      </FieldWrap>
      <FieldWrap id="f-quantity" label="จำนวน (ถ้ามี)">
        <input id="f-quantity" type="number" inputMode="numeric" min={1} value={v.quantity} onChange={(e) => set("quantity", e.target.value)} className={inputClass(false)} />
      </FieldWrap>
      <FieldWrap id="f-channel" label="ช่องทางที่จะใช้ (ถ้ามี)">
        <input id="f-channel" type="text" value={v.channel} onChange={(e) => set("channel", e.target.value)} placeholder="เช่น Facebook, จอทีวีในตึก" className={inputClass(false)} />
      </FieldWrap>
      <FieldWrap id="f-requestedDueDate" label="วันที่ต้องการใช้งาน" required error={errors.requestedDueDate}>
        <DatePicker id="f-requestedDueDate" value={v.requestedDueDate} onChange={(val) => set("requestedDueDate", val)} min={todayISO()} placeholder="เลือกวันที่" className={cn("h-auto py-3 text-base", errors.requestedDueDate && "border-destructive/60")} />
        <p className="mt-1.5 text-xs text-muted-foreground">วันที่นี้คือความต้องการเบื้องต้น — ฝ่ายกราฟิกจะยืนยันวันส่งจริงหลังรับงาน</p>
      </FieldWrap>

      <FieldWrap id="f-attach" label={`แนบไฟล์อ้างอิง/โลโก้ (ไม่บังคับ · สูงสุด ${MAX_FILES} รูป)`}>
        <div
          onDragOver={(e) => { e.preventDefault(); if (files.length < MAX_FILES) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropFiles}
          onPaste={onPasteFiles}
          id="f-attach"
          tabIndex={0}
          aria-label="ลากรูปมาวาง หรือวางจากคลิปบอร์ด (Ctrl+V)"
          className={cn(
            "rounded-2xl border border-dashed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
            dragOver ? "border-[hsl(var(--svc)/0.7)] bg-[hsl(var(--svc)/0.08)]" : "border-border hover:border-[hsl(var(--svc)/0.35)]"
          )}
        >
          {files.length === 0 ? (
            <label className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 px-4 py-7 text-center", uploading && "pointer-events-none opacity-60")}>
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.1)] text-[hsl(var(--svc))]">
                {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" />}
              </span>
              <span className="text-sm font-medium text-foreground">{uploading ? "กำลังอัปโหลด…" : "เพิ่มรูปภาพ"}</span>
              <span className="text-sm text-muted-foreground">ลากรูปมาวาง · วางจากคลิปบอร์ด (Ctrl+V) · หรือคลิกเพื่อเลือกไฟล์</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }} />
            </label>
          ) : (
            <div className="p-3">
              <div className="flex flex-wrap gap-2.5">
                {files.map((f, i) => (
                  <div key={f.path} className="group relative h-24 w-24 overflow-hidden rounded-xl border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.05)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.preview} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-2xs tabular-nums text-white">{f.sizeKB}KB</span>
                    <button type="button" aria-label={`ลบรูปที่ ${i + 1}`} onClick={() => removeFile(f.path)} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background/90 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:border-destructive/50 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {files.length < MAX_FILES && (
                  <label className={cn("flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-[hsl(var(--svc)/0.45)] hover:bg-[hsl(var(--svc)/0.06)] hover:text-[hsl(var(--svc))]", uploading && "pointer-events-none opacity-60")}>
                    {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" />}
                    {uploading ? "กำลังอัป…" : "เพิ่มรูป"}
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }} />
                  </label>
                )}
              </div>
              <p className="mt-2.5 text-sm text-muted-foreground">
                {files.length}/{MAX_FILES} รูป · ลากมาวางหรือกด Ctrl+V เพื่อเพิ่ม
              </p>
            </div>
          )}
        </div>
      </FieldWrap>

      {submitError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <button type="submit" disabled={loading || uploading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--svc))] py-3.5 text-base font-semibold tracking-tight text-[hsl(var(--svc-ink))] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? "กำลังส่ง…" : "ส่งคำร้อง"}
      </button>
      {guardDialog}
    </form>
  );
}

function inputClass(hasError: boolean) {
  return cn(
    "w-full rounded-xl border bg-background/60 px-3.5 py-3 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.2)]",
    hasError ? "border-destructive/50 focus:border-destructive/60" : "border-border focus:border-[hsl(var(--svc)/0.4)]"
  );
}

function FieldWrap({ id, label, required, error, children }: { id: string; label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium tracking-tight text-foreground">{label} {required && <span className="text-destructive">*</span>}</label>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
