"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Copy, Check, Camera, UserRound, ListChecks, PenLine } from "lucide-react";
import { ServiceSuccessIcon } from "@/components/public/service-success-panel";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { formatTrackToken } from "@/lib/track-token";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { departmentLabel, DEPARTMENT_PLACEHOLDER, TITLE_PREFIXES, type DepartmentOption } from "@/lib/public-form-options";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { SignaturePad } from "@/components/repairs/signature-pad";
import type { AccessRequestKind } from "@prisma/client";

type SystemOption = { id: number; nameTh: string; isOther: boolean; forGrant: boolean; forModify: boolean };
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
  const guardDialog = useUnsavedChangesGuard(dirty);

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
    // บังคับเสมอตอน kind="grant" (เดิมไม่บังคับ) — ผู้ใช้ขอ 2569-08-26 — ใบแก้ไขสิทธิ์ไม่มีช่องนี้เลยอยู่แล้ว
    if (kind === "grant" && !requestedUsername.trim()) next.requestedUsername = "กรุณาระบุชื่อผู้ใช้งานที่ต้องการ";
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
      // โฟกัสจริง ไม่ใช่แค่เลื่อนจอไปให้เห็น — คนใช้คีย์บอร์ด/screen reader ถึงจะรู้ว่าต้องแก้ช่องไหน
      // (signature เป็นแค่ div ห่อ ไม่มี input ให้โฟกัสตรงๆ ข้ามไป ปล่อยให้ scrollIntoView พาไปเห็นพอ)
      first?.focus?.({ preventScroll: true });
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
        <ServiceSuccessIcon service="access" />
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">ส่งคำขอเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ฝ่าย IT จะตรวจสอบและดำเนินสายอนุมัติต่อไป</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-xs text-muted-foreground">เลขที่คำขอ</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำขอ" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">
                {copied === "no" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>

          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-sky/30 bg-sky/[0.06] px-4 py-2.5">
              <span className="text-xs text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-sky">{formatTrackToken(trackToken)}</span>
                <button type="button" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">
                  {copied === "code" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}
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

      <div className="reveal-up" style={{ animationDelay: "0ms" }}>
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
      </div>

      <FormSection title="ข้อมูลผู้ขอ" icon={UserRound} delayMs={80}>
        <div className="space-y-5">
          {/* เดิม "คำนำหน้า" ซ่อนอยู่ในคอลัมน์เดียวกับ "ชื่อ" (แบ่งพื้นที่กันเอง) ทำให้กล่อง "ชื่อ" แคบกว่า
              "นามสกุล" อย่างเห็นได้ชัดทั้งที่ควรกว้างเท่ากัน (ผู้ใช้ทักว่าไม่สมมาตร 2569-08-26) — แยกคำนำหน้า
              เป็นคอลัมน์แคบของตัวเองต่างหาก แล้วให้ชื่อ/นามสกุลเป็น 2 คอลัมน์กว้างเท่ากันจริงๆ */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]">
            <Field id="titlePrefix" label="คำนำหน้า">
              <Select aria-label="คำนำหน้า" value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} className={skyAccent(false)}>
                {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Field>
            <Field id="firstName" label="ชื่อ" required error={errors.firstName}>
              <Input id="firstName" autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className={skyAccent(!!errors.firstName)} />
            </Field>
            <Field id="lastName" label="นามสกุล" required error={errors.lastName}>
              <Input id="lastName" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} className={skyAccent(!!errors.lastName)} />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="jobTitle" label="ตำแหน่ง">
              {/* Combobox = พิมพ์อิสระเหมือนเดิม แต่มีตัวเลือกจากตำแหน่งที่มีอยู่แล้วในระบบให้เลือกกันพิมพ์ผิด/
                  สะกดไม่ตรง — ไม่ล็อกเป็น dropdown บังคับ เพราะตำแหน่งใหม่จริงๆ ก็ยังต้องพิมพ์เพิ่มได้เสมอ
                  (เดิมเป็น native <input list=datalist> — popup ของเบราว์เซอร์เอง หน้าตาไม่เหมือน Select
                  ข้างๆ เลย เปลี่ยนมาใช้ Combobox ของแอปแทนให้กรอบ/ดรอปดาวน์หน้าตาเดียวกัน ผู้ใช้แจ้ง 2569-08-28) */}
              <Combobox id="jobTitle" aria-label="ตำแหน่ง" value={jobTitle} onChange={setJobTitle} options={jobTitleOptions} openDirection="down" className={skyAccent(false)} />
            </Field>

            <Field id="departmentId" label="แผนก" required error={errors.departmentId}>
              <Select id="departmentId" aria-label="แผนก" aria-invalid={!!errors.departmentId} aria-describedby={errors.departmentId ? "departmentId-error" : undefined} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={skyAccent(!!errors.departmentId)}>
                <option value="">{DEPARTMENT_PLACEHOLDER}</option>
                {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
              </Select>
            </Field>
          </div>

          {/* เดิมจำกัด max-w-xs ให้ช่องนี้แคบกว่าคอลัมน์ที่มันครอบอยู่ เหลือพื้นที่ว่างข้างๆ ดูเหมือนวางผิดที่
              — เอาออก ให้เต็มความกว้างเหมือนช่องอื่นในหมวดนี้ */}
          <Field id="nationalId" label="เลขบัตรประจำตัวประชาชน" required error={errors.nationalId}>
            <Input
              id="nationalId" inputMode="numeric" maxLength={13}
              value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="เลข 13 หลัก" className={skyAccent(!!errors.nationalId)}
            />
          </Field>
        </div>
      </FormSection>

      <FormSection title={kind === "grant" ? "รายละเอียดคำขอสิทธิ์" : "รายละเอียดการแก้ไขสิทธิ์"} icon={ListChecks} delayMs={140}>
        <div className="space-y-5">
          {kind === "grant" && (
            <Field id="requestedUsername" label="ชื่อผู้ใช้งานที่ต้องการ" required error={errors.requestedUsername}>
              <Input
                id="requestedUsername" spellCheck={false} autoCapitalize="off" value={requestedUsername} onChange={(e) => setRequestedUsername(e.target.value)}
                placeholder="ชื่อจริง.นามสกุล@semed.co.th" className={skyAccent(!!errors.requestedUsername)}
              />
              <p className="text-2xs leading-relaxed text-muted-foreground">
                (ชื่อจริงภาษาอังกฤษตามด้วย . และนามสกุลภาษาอังกฤษ @semed.co.th — ตัวอย่าง somchai.jaidee@semed.co.th)
              </p>
            </Field>
          )}

          <Field id="systems" label={kind === "grant" ? "ระบบที่ต้องการขอสิทธิ์" : "ระบบที่ต้องการแก้ไข"} required error={errors.systems} group>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {relevantSystems.map((s) => {
                const checked = systemIds.has(s.id);
                return (
                  <label
                    key={s.id}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                      // input จริงเป็น sr-only (ซ่อนแค่ภาพ ยัง tab ถึงได้ปกติ) — ring โฟกัสของมันเลยมองไม่เห็น
                      // ไปด้วย ใช้ has-[:focus-visible] ส่งมาโผล่ที่ label แทน (input เป็นลูก ไม่ใช่พี่น้อง
                      // ของ label เลยใช้ peer ไม่ได้ ต้อง has() เท่านั้น) ไม่งั้นคนใช้คีย์บอร์ด tab มาแล้วไม่เห็น
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky/50 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
                      checked ? "border-[hsl(var(--svc)/0.4)] bg-[hsl(var(--svc)/0.1)] text-foreground" : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40",
                    )}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleSystem(s.id)} className="sr-only" />
                    {/* rounded-[5px] ตายตัว ไม่ใช้ rounded-md — --radius ของธีมนี้ตั้งไว้ 1rem (กลมมาก
                        ทั้งระบบโดยตั้งใจ) กล่อง 20px กับโค้งตาม token เลยกลมจนดูเหมือนปุ่ม radio (เลือกได้
                        อันเดียว) ทั้งที่จริงเลือกได้หลายอัน (checkbox) ต้องคุมโค้งเองให้เป็นเหลี่ยมพอมองออก */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                        checked ? "border-[hsl(var(--svc))] bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))]" : "border-border bg-background/60",
                      )}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className={checked ? "text-foreground" : undefined}>{s.nameTh}</span>
                  </label>
                );
              })}
            </div>
            {otherOption && systemIds.has(otherOption.id) && (
              <div className="mt-2 space-y-1">
                {/* เดิมไม่มี id (โฟกัสไปหาตอน submit ไม่ได้ — document.getElementById คืน null เงียบๆ)
                    และไม่เคยแสดงข้อความ error เลย มีแค่กรอบสีแดงจางๆ ให้เห็น (สื่อสถานะด้วยสีอย่างเดียว
                    ขัด web-interface-guidelines) แก้ทั้งสองจุดพร้อมกัน 2569-08-26 */}
                <Input
                  id="otherText" aria-invalid={!!errors.otherText} aria-describedby={errors.otherText ? "otherText-error" : undefined}
                  value={otherText} onChange={(e) => setOtherText(e.target.value)}
                  placeholder="ระบุระบบอื่น ๆ" className={skyAccent(!!errors.otherText)}
                />
                {errors.otherText && <p id="otherText-error" role="alert" className="text-xs text-destructive">{errors.otherText}</p>}
              </div>
            )}
          </Field>

          <Field
            id="reason" required={kind === "modify"} error={errors.reason}
            label={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผล / รายละเอียด (ไม่บังคับ)"}
          >
            <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={skyAccent(!!errors.reason)} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="ลายเซ็นผู้ขออนุมัติ" icon={PenLine} delayMs={200}>
        <div id="signature" className="space-y-1.5">
          {signature ? (
            <div className="flex items-center gap-3 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.05)] px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={signature} alt="ลายเซ็นของคุณ" className="h-14 w-32 rounded-lg border border-border bg-white object-contain" />
              <p className="flex-1 text-xs font-medium text-[hsl(var(--svc))]">เซ็นแล้ว</p>
              <button type="button" onClick={() => setSignature(null)} className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">เซ็นใหม่</button>
            </div>
          ) : (
            // กรอบรอบ SignaturePad — เดิมกระดาษขาวลอยอยู่กลางพื้นมืดดูแปลกแยกจากธีมทั้งหน้า มุมแบบ HUD
            // (corner brackets) ทำให้กระดาษเหมือน "จุดที่ถูกไฟฉายส่อง" ตั้งใจให้เด่นแทนที่จะรู้สึกเป็นจุดพลาด
            // — ตัว canvas เองยังคง bg-white ไว้เหมือนเดิม (จำเป็นสำหรับความถูกต้องตอนพิมพ์ลงกระดาษจริง)
            <div className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute -left-1 -top-1 h-4 w-4 border-l-2 border-t-2 border-[hsl(var(--svc)/0.5)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-1 h-4 w-4 border-r-2 border-t-2 border-[hsl(var(--svc)/0.5)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-1 -left-1 h-4 w-4 border-b-2 border-l-2 border-[hsl(var(--svc)/0.5)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-1 -right-1 h-4 w-4 border-b-2 border-r-2 border-[hsl(var(--svc)/0.5)]" />
              <SignaturePad onSave={setSignature} />
            </div>
          )}
          {errors.signature && <p role="alert" className="text-xs text-destructive">{errors.signature}</p>}
        </div>
      </FormSection>

      {submitError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--svc))] py-3.5 text-base font-semibold tracking-tight text-[hsl(var(--svc-ink))] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}{loading ? "กำลังส่ง…" : "ส่งคำขอ"}
      </button>
      {guardDialog}
    </form>
  );
}

/** กลุ่มฟิลด์ที่เกี่ยวข้องกัน — เดิมฟอร์มยาวเป็นคอลัมน์เดียวยาวสิบกว่าช่องไม่มีจุดพัก แบ่งเป็นหมวดให้อ่าน/
 *  กรอกง่ายขึ้น (ผู้ใช้ขอ 2569-08-26) — ใช้เส้นคั่นบางๆ + หัวข้อสไตล์ .section-title ของระบบ ไม่ทำการ์ด
 *  ซ้อนการ์ดเพราะฟอร์มทั้งก้อนอยู่ใน .surface ของ page.tsx อยู่แล้ว */
function FormSection({ title, icon: Icon, delayMs = 0, children }: {
  title: string; icon: React.ComponentType<{ className?: string }>; delayMs?: number; children: React.ReactNode;
}) {
  return (
    <div className="reveal-up space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0" style={{ animationDelay: `${delayMs}ms` }}>
      <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold text-foreground">
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.1)] text-[hsl(var(--svc))]">
          <Icon className="h-3.5 w-3.5" />
        </span>
        {title}
      </h2>
      {children}
    </div>
  );
}

/**
 * ทุกช่องกรอกในฟอร์มนี้ใช้ component กลาง (Input/Select/Textarea/Combobox — เดียวกับที่แผนก IT ใช้
 * ภายใน) แทนของเดิม (native <input>/inputClass เอง) เพื่อให้กรอบสูง/เส้นขอบเท่ากันทุกช่อง (ผู้ใช้แจ้ง
 * 2569-08-28 ว่า "คำนำหน้า" ที่เคยเป็น <Select> หดเหลือ 36px ตอนจอเดสก์ท็อป แต่ "ชื่อ"/"นามสกุล" ที่เป็น
 * <input> ธรรมดาไม่มีคลาสคุมความสูงเลยเลยสูงไม่เท่ากัน) — แค่ override สีโฟกัสจาก primary (เขียว ของ
 * แดชบอร์ดภายใน) เป็น sky (สีประจำ flow ขอสิทธิ์สาธารณะทั้ง 3 หน้า: ฟอร์มนี้ + approve-access +
 * track-access — ต้องเป็นสีเดียวกันตลอดเส้นทางที่ผู้ขอเห็น) ส่วนเส้นขอบตอนไม่โฟกัสปล่อยเป็น border-input
 * ตามค่าเริ่มต้นของ component (ผ่าน WCAG 1.4.11 ดีกว่า border-border เดิม)
 */
function skyAccent(hasError: boolean) {
  return cn(
    "focus:ring-sky/20 dark:focus:shadow-[0_0_20px_-6px_hsl(var(--sky)/0.55)]",
    hasError ? "border-destructive/50 focus:border-destructive/60" : "focus:border-sky/40"
  );
}

function Field({ id, label, required, error, group, children }: { id: string; label: string; required?: boolean; error?: string; group?: boolean; children: React.ReactNode }) {
  const errorEl = error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>;
  if (group) {
    return (
      // id + tabIndex=-1 — เดิม fieldset กลุ่ม (kind/systems) ไม่มี id เลย ตอน submit แล้ว error ตกที่ช่อง
      // นี้ document.getElementById(id) จึงคืน null เงียบๆ ทั้ง scrollIntoView และ focus ไม่ทำงานอะไรเลย
      // (พบตอนตรวจตาม web-interface-guidelines 2569-08-26) tabIndex=-1 ทำให้ fieldset โฟกัสได้แม้ไม่มี
      // input ให้โฟกัสตรงๆ (เช่น ตอนช่อง systems ว่างหมดยังไม่ได้ติ๊กอะไรเลย)
      <fieldset id={id} tabIndex={-1} className="space-y-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-xl">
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
