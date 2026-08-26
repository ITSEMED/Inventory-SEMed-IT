"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Copy, Check, Camera } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { formatTrackToken } from "@/lib/track-token";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { departmentLabel, DEPARTMENT_PLACEHOLDER, type DepartmentOption } from "@/lib/public-form-options";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { SignaturePad } from "@/components/repairs/signature-pad";
import type { AccessRequestKind } from "@prisma/client";

type SystemOption = { id: number; nameTh: string; isOther: boolean; forGrant: boolean; forModify: boolean };

const TITLE_PREFIXES = ["นาย", "นาง", "นางสาว"] as const;
/** เก็บเฉพาะข้อความ กันข้อมูลหายถ้าแท็บถูกระบบปฏิบัติการ reclaim ระหว่างออกไปทำงานอื่นกลางคัน */
const DRAFT_KEY = "access-request-draft-v1";

export function AccessRequestForm({ departments, systemOptions, jobTitleOptions }: { departments: DepartmentOption[]; systemOptions: SystemOption[]; jobTitleOptions: string[] }) {
  const [kind, setKind] = useState<Extract<AccessRequestKind, "grant" | "modify">>("grant");
  const [titlePrefix, setTitlePrefix] = useState<string>("นาย");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [requestedUsername, setRequestedUsername] = useState("");
  const [systemIds, setSystemIds] = useState<Set<number>>(new Set());
  const [otherText, setOtherText] = useState("");
  const [reason, setReason] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [requestNo, setRequestNo] = useState<string | null>(null);
  const [trackToken, setTrackToken] = useState("");
  const [copied, setCopied] = useState<"no" | "code" | null>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  const relevantSystems = systemOptions.filter((s) => (kind === "grant" ? s.forGrant : s.forModify));
  const otherOption = relevantSystems.find((s) => s.isOther);

  useEffect(() => {
    if (requestNo) successHeadingRef.current?.focus();
  }, [requestNo]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { titlePrefix?: string; firstName?: string; lastName?: string; jobTitle?: string; departmentId?: string; reason?: string };
      if (draft.titlePrefix) setTitlePrefix(draft.titlePrefix);
      if (draft.firstName) setFirstName(draft.firstName);
      if (draft.lastName) setLastName(draft.lastName);
      if (draft.jobTitle) setJobTitle(draft.jobTitle);
      if (draft.departmentId) setDepartmentId(draft.departmentId);
      if (draft.reason) setReason(draft.reason);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirty = !trackToken && (!!firstName.trim() || !!lastName.trim() || !!departmentId || systemIds.size > 0 || !!signature);
  useUnsavedChangesGuard(dirty);

  useEffect(() => {
    if (requestNo) return;
    try {
      if (dirty) localStorage.setItem(DRAFT_KEY, JSON.stringify({ titlePrefix, firstName, lastName, jobTitle, departmentId, reason }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* ignore */ }
  }, [titlePrefix, firstName, lastName, jobTitle, departmentId, reason, dirty, requestNo]);

  function toggleSystem(id: number) {
    setSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!firstName.trim()) next.firstName = "กรุณาระบุชื่อ";
    if (!lastName.trim()) next.lastName = "กรุณาระบุนามสกุล";
    if (!departmentId) next.departmentId = "กรุณาเลือกแผนก";
    if (systemIds.size === 0) {
      next.systems = kind === "modify"
        ? "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ — ถ้าจะถอดสิทธิ์ออกทั้งหมด ต้องแจ้ง IT ให้ออกใบยกเลิกสิทธิ์แทน"
        : "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ";
    }
    if (otherOption && systemIds.has(otherOption.id) && !otherText.trim()) next.otherText = "กรุณาระบุชื่อระบบอื่น ๆ";
    if (kind === "modify" && !reason.trim()) next.reason = "กรุณาระบุวัตถุประสงค์ของการแก้ไขสิทธิ์";
    // บังคับเสมอ (เดิมไม่บังคับ) — ผู้ใช้ขอ 2569-08-26
    const digits = nationalId.replace(/[^0-9]/g, "");
    if (digits.length !== 13) next.nationalId = "กรุณาระบุเลขบัตรประชาชนให้ครบ 13 หลัก";
    if (!signature) next.signature = "กรุณาเซ็นชื่อผู้ขออนุมัติ";
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      const first = document.getElementById(Object.keys(v)[0]);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setLoading(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/access-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          titlePrefix,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          jobTitle: jobTitle.trim() || undefined,
          departmentId: departmentId ? Number(departmentId) : undefined,
          nationalId: nationalId.replace(/[^0-9]/g, "") || undefined,
          requestedUsername: kind === "grant" ? requestedUsername.trim() || undefined : undefined,
          systemOptionIds: [...systemIds],
          otherSystemText: otherText.trim() || undefined,
          reason: reason.trim() || undefined,
          signatureDataUrl: signature ?? undefined,
          website: honeypot,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSubmitError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่");
        setLoading(false);
        return;
      }
      setTrackToken(data.trackToken ?? "");
      setRequestNo(data.requestNo);
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    } catch {
      setSubmitError("ส่งข้อมูลไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่");
      setLoading(false);
    }
  }

  async function copy(text: string, which: "no" | "code") {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch { /* ignore */ }
  }

  function resetForm() {
    setKind("grant");
    setTitlePrefix("นาย"); setFirstName(""); setLastName(""); setJobTitle(""); setDepartmentId("");
    setNationalId(""); setRequestedUsername(""); setSystemIds(new Set()); setOtherText(""); setReason("");
    setSignature(null);
    setErrors({}); setSubmitError(""); setRequestNo(null); setTrackToken("");
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  if (requestNo) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-5 py-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-sky/25 bg-sky/10">
          <CheckCircle2 className="h-8 w-8 text-sky" />
        </div>
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">ส่งคำขอเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ฝ่าย IT จะตรวจสอบและดำเนินสายอนุมัติต่อไป</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-xs text-muted-foreground">เลขที่คำขอ</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำขอ" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                {copied === "no" ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>

          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky/30 bg-sky/[0.06] px-4 py-2.5">
              <span className="text-xs text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-sky">{formatTrackToken(trackToken)}</span>
                <button type="button" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  {copied === "code" ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/[0.08] px-4 py-3 text-left text-xs leading-relaxed text-warm">
          <Camera className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span><b>แคปหน้าจอเก็บรหัสติดตามไว้</b> ใช้เปิดดูสถานะได้ตลอดโดยไม่ต้องเข้าสู่ระบบ</span>
        </div>

        {trackToken && (
          <a href={`/track-access/${trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-sky/30 bg-sky/10 px-4 py-2.5 text-sm font-medium text-sky transition-colors hover:bg-sky/15">
            ติดตามสถานะคำขอ
          </a>
        )}

        <button type="button" onClick={resetForm} className="mt-1 text-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline">
          ยื่นคำขออีกใบ →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-7" noValidate>
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <Field id="kind" label="ประเภทคำขอ" group>
        <div className="grid grid-cols-2 gap-2">
          {(["grant", "modify"] as const).map((k) => (
            <button
              key={k} type="button" onClick={() => { setKind(k); setSystemIds(new Set()); }}
              className={cn(
                "min-h-[44px] rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
                kind === k ? "border-sky/40 bg-sky/10 text-foreground" : "border-border bg-background/60 text-muted-foreground",
              )}
            >
              {accessRequestKindLabel(k)}
            </button>
          ))}
        </div>
      </Field>

      <FormSection title="ข้อมูลผู้ขอ">
        <div className="grid grid-cols-1 gap-x-3 gap-y-5 sm:grid-cols-2">
          <Field id="firstName" label="คำนำหน้า / ชื่อ" required error={errors.firstName}>
            <div className="flex gap-2">
              <Select aria-label="คำนำหน้า" value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} className={cn(inputClass(false), "w-28 shrink-0")}>
                {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
              <input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="ชื่อ" className={inputClass(!!errors.firstName)} />
            </div>
          </Field>

          <Field id="lastName" label="นามสกุล" required error={errors.lastName}>
            <input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputClass(!!errors.lastName)} />
          </Field>

          <Field id="jobTitle" label="ตำแหน่ง">
            {/* datalist = พิมพ์อิสระเหมือนเดิม แต่มีตัวเลือกจากตำแหน่งที่มีอยู่แล้วในระบบให้เลือกกันพิมพ์ผิด/
                สะกดไม่ตรง — ไม่ล็อกเป็น dropdown บังคับ เพราะตำแหน่งใหม่จริงๆ ก็ยังต้องพิมพ์เพิ่มได้เสมอ */}
            <input id="jobTitle" list="jobTitle-options" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputClass(false)} />
            <datalist id="jobTitle-options">
              {jobTitleOptions.map((name) => <option key={name} value={name} />)}
            </datalist>
          </Field>

          <Field id="departmentId" label="แผนก" required error={errors.departmentId}>
            <Select id="departmentId" aria-label="แผนก" aria-invalid={!!errors.departmentId} aria-describedby={errors.departmentId ? "departmentId-error" : undefined} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputClass(!!errors.departmentId)}>
              <option value="">{DEPARTMENT_PLACEHOLDER}</option>
              {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
            </Select>
          </Field>

          <div className="sm:col-span-2">
            <Field id="nationalId" label="เลขบัตรประจำตัวประชาชน" required error={errors.nationalId}>
              <input
                id="nationalId" inputMode="numeric" maxLength={13}
                value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="เลข 13 หลัก" className={cn(inputClass(!!errors.nationalId), "sm:max-w-xs")}
              />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection title={kind === "grant" ? "รายละเอียดคำขอสิทธิ์" : "รายละเอียดการแก้ไขสิทธิ์"}>
        <div className="space-y-5">
          {kind === "grant" && (
            <Field id="requestedUsername" label="ชื่อผู้ใช้งานที่ต้องการ (ไม่บังคับ)">
              <input
                id="requestedUsername" value={requestedUsername} onChange={(e) => setRequestedUsername(e.target.value)}
                placeholder="ชื่อจริง.นามสกุล@semed.co.th" className={inputClass(false)}
              />
              <p className="text-2xs leading-relaxed text-muted-foreground">
                (เป็นแค่ข้อเสนอ — ฝ่าย IT จะตรวจสอบชื่อซ้ำและกำหนดชื่อผู้ใช้งานจริงให้ตอนออกบัญชี ไม่จำเป็นต้องตรงกับที่ขอเป๊ะ)
              </p>
            </Field>
          )}

          <Field id="systems" label={kind === "grant" ? "ระบบที่ต้องการขอสิทธิ์" : "ระบบที่ต้องการแก้ไข"} required error={errors.systems} group>
            <div className="space-y-2">
              {relevantSystems.map((s) => (
                <label key={s.id} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm transition-colors hover:bg-muted/40">
                  <input type="checkbox" checked={systemIds.has(s.id)} onChange={() => toggleSystem(s.id)} className="h-4 w-4 rounded border-border accent-sky" />
                  <span className="text-foreground">{s.nameTh}</span>
                </label>
              ))}
            </div>
            {otherOption && systemIds.has(otherOption.id) && (
              <input
                value={otherText} onChange={(e) => setOtherText(e.target.value)}
                placeholder="ระบุระบบอื่น ๆ" className={cn(inputClass(!!errors.otherText), "mt-2")}
              />
            )}
          </Field>

          <Field
            id="reason" required={kind === "modify"} error={errors.reason}
            label={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผล / รายละเอียด (ไม่บังคับ)"}
          >
            <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={inputClass(!!errors.reason)} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="ลายเซ็นผู้ขออนุมัติ">
        <div id="signature" className="space-y-1.5">
          {signature ? (
            <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={signature} alt="ลายเซ็นของคุณ" className="h-14 w-32 rounded-lg border border-border bg-white object-contain" />
              <p className="flex-1 text-xs font-medium text-primary">เซ็นแล้ว</p>
              <button type="button" onClick={() => setSignature(null)} className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">เซ็นใหม่</button>
            </div>
          ) : (
            <SignaturePad onSave={setSignature} />
          )}
          {errors.signature && <p role="alert" className="text-xs text-destructive">{errors.signature}</p>}
        </div>
      </FormSection>

      {submitError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-base font-semibold tracking-tight text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? "กำลังส่ง…" : "ส่งคำขอ"}
      </button>
    </form>
  );
}

/** กลุ่มฟิลด์ที่เกี่ยวข้องกัน — เดิมฟอร์มยาวเป็นคอลัมน์เดียวยาวสิบกว่าช่องไม่มีจุดพัก แบ่งเป็นหมวดให้อ่าน/
 *  กรอกง่ายขึ้น (ผู้ใช้ขอ 2569-08-26) — ใช้เส้นคั่นบางๆ + หัวข้อสไตล์ .section-title ของระบบ ไม่ทำการ์ด
 *  ซ้อนการ์ดเพราะฟอร์มทั้งก้อนอยู่ใน .surface ของ page.tsx อยู่แล้ว */
function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <h2 className="section-title font-manrope text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return cn(
    "w-full rounded-xl border bg-background/60 px-3.5 py-3 text-base text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-sky/20",
    hasError ? "border-destructive/50 focus:border-destructive/60" : "border-border focus:border-sky/40"
  );
}

function Field({ id, label, required, error, group, children }: { id: string; label: string; required?: boolean; error?: string; group?: boolean; children: React.ReactNode }) {
  const errorEl = error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>;
  if (group) {
    return (
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium tracking-tight text-foreground">{label} {required && <span className="text-destructive">*</span>}</legend>
        {children}
        {errorEl}
      </fieldset>
    );
  }
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium tracking-tight text-foreground">{label} {required && <span className="text-destructive">*</span>}</label>
      {children}
      {errorEl}
    </div>
  );
}
