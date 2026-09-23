"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Copy, Check, Camera } from "lucide-react";
import { ServiceSuccessIcon } from "@/components/public/service-success-panel";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { ItemRowsEditor, blankItemRow, type ProcItemDraft } from "@/app/(main)/procurement/item-rows-editor";
import { validateItems } from "@/lib/procurement";
import { formatTrackToken } from "@/lib/track-token";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

// แถวรายการนับว่า "แตะแล้ว" ถ้าต่างจาก blankItemRow() ค่าเริ่มต้น — ใช้เช็คว่าฟอร์มมีอะไรที่ยังไม่ได้บันทึกหรือยัง
function isItemTouched(i: ProcItemDraft): boolean {
  return !!i.pick.stockItemId || !!i.pick.itemDescription || i.quantity !== "1" || i.requestKind !== "new" || !!i.categoryId || !!i.oldAsset;
}

/** @deprecated ใช้ EmployeeOption จาก @/lib/public-form-options — เก็บ alias นี้ไว้กันโค้ดอื่นที่ยัง import ชื่อเดิม */
export type EmpOpt = EmployeeOption;

const PRIORITY_LABELS: Record<string, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
/** เก็บเฉพาะข้อความ กันข้อมูลหายถ้าแท็บถูกระบบปฏิบัติการ reclaim ระหว่างออกไปทำงานอื่นกลางคัน (เหมือน report-issue) */
const DRAFT_KEY = "procurement-request-draft-v1";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ProcurementRequestForm({ departments, stockItems, employees }: { departments: DepartmentOption[]; stockItems: PickItem[]; employees: EmployeeOption[] }) {
  const [reporterName, setReporterName] = useState("");
  const [requesterEmployeeId, setRequesterEmployeeId] = useState<number | null>(null);
  const [departmentId, setDepartmentId] = useState("");

  const employeeNames = employees.map((e) => e.fullName);
  // เลือกชื่อพนักงาน → เก็บ id + เติมแผนกอัตโนมัติ
  function pickEmployee(name: string) {
    setReporterName(name);
    const emp = employees.find((e) => e.fullName === name);
    setRequesterEmployeeId(emp?.id ?? null);
    const deptId = departmentIdForEmployee(emp, departments);
    if (deptId) setDepartmentId(deptId);
  }
  const [items, setItems] = useState<ProcItemDraft[]>([blankItemRow()]);
  const [neededByDate, setNeededByDate] = useState("");
  const [reason, setReason] = useState("");
  // เบอร์ติดต่อ (ไม่บังคับ) — คอลัมน์ reporterPhone มีมานานและใบพิมพ์ก็แสดง แต่ฟอร์มไม่เคยถาม
  const [reporterPhone, setReporterPhone] = useState("");
  const [priority, setPriority] = useState("medium");
  const [honeypot, setHoneypot] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [requestNo, setRequestNo] = useState<string | null>(null);
  const [trackToken, setTrackToken] = useState("");
  const [copied, setCopied] = useState<"no" | "code" | null>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  // ย้ายโฟกัสไปหัวข้อผลลัพธ์ตอนส่งสำเร็จ — ไม่งั้นเลขคำร้อง+รหัสติดตามเงียบสำหรับ screen reader
  useEffect(() => {
    if (requestNo) successHeadingRef.current?.focus();
  }, [requestNo]);

  // กู้ draft ตอน mount (ข้อความเท่านั้น) — ทำใน effect ไม่ใช่ lazy init กัน render แรกตรงกับฝั่ง server
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as { reporterName?: string; departmentId?: string; neededByDate?: string; reason?: string; priority?: string; reporterPhone?: string; items?: ProcItemDraft[] };
      if (draft.reporterName) setReporterName(draft.reporterName);
      if (draft.departmentId) setDepartmentId(draft.departmentId);
      if (draft.neededByDate) setNeededByDate(draft.neededByDate);
      if (draft.reason) setReason(draft.reason);
      if (draft.priority) setPriority(draft.priority);
      if (draft.reporterPhone) setReporterPhone(draft.reporterPhone);
      // รายการที่ขอ — เดิมไม่เก็บลง draft กดพลาดออกจากหน้าแล้วต้องเลือกของใหม่ทั้งหมด
      // เก็บเฉพาะข้อมูลที่เลือกไว้ (ไม่มี oldAsset — ฟอร์มนี้ไม่ถาม) key ใหม่ทุกครั้งกันชนกับ blankItemRow
      if (Array.isArray(draft.items) && draft.items.length > 0) {
        setItems(draft.items.slice(0, 10).map((i) => ({ ...blankItemRow(), pick: i.pick, quantity: i.quantity, requestKind: i.requestKind })));
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // เตือนก่อนออกถ้ากรอกไว้แล้วแต่ยังไม่ส่ง — ปุ่ม "กลับหน้าบริการ" ที่เพิ่งเพิ่มทำให้ออกจากหน้านี้ได้ง่ายขึ้น
  // ปิดเงื่อนไขทันทีที่ส่งสำเร็จ (มี trackToken) ไม่งั้นกดลิงก์ในการ์ดผลลัพธ์จะโดนถามซ้ำ
  const dirty = !trackToken && (
    !!reporterName.trim() || !!departmentId || !!neededByDate || !!reason.trim() || !!reporterPhone.trim() || items.some(isItemTouched)
  );
  const guardDialog = usePageExitGuard(dirty);

  // เซฟ draft ทุกครั้งที่ข้อความเปลี่ยน — ล้างทิ้งถ้าฟอร์มว่างหรือส่งสำเร็จแล้ว
  useEffect(() => {
    if (requestNo) return;
    try {
      if (dirty) localStorage.setItem(DRAFT_KEY, JSON.stringify({
        reporterName, departmentId, neededByDate, reason, priority, reporterPhone,
        items: items.filter(isItemTouched).map((i) => ({ pick: i.pick, quantity: i.quantity, requestKind: i.requestKind })),
      }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* ignore */ }
  }, [reporterName, departmentId, neededByDate, reason, priority, reporterPhone, items, dirty, requestNo]);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!reporterName.trim()) next.reporterName = "กรุณาเลือกชื่อผู้ขอ";
    if (!departmentId) next.departmentId = "กรุณาเลือกแผนก";
    const itemErr = validateItems(items.map((r) => ({ itemDescription: r.pick.itemDescription, quantity: Number(r.quantity) || 0 })));
    if (itemErr) next.items = itemErr;
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      // prefix "" — ฟอร์มนี้ใช้ชื่อคีย์เป็น id ของช่องตรงๆ (ไม่มีคำนำหน้า f-) ต่างจากฟอร์มสาธารณะใบอื่น
      focusFirstError(v, { prefix: "", summaryRef });
      return;
    }
    setLoading(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/procurement-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reporterName: reporterName.trim(),
          requesterEmployeeId: requesterEmployeeId ?? undefined,
          departmentId: departmentId ? Number(departmentId) : undefined,
          items: items.map((r) => ({
            itemDescription: r.pick.itemDescription.trim(),
            stockItemId: r.pick.stockItemId ?? undefined,
            quantity: Number(r.quantity) || 1,
            requestKind: r.requestKind,
          })),
          neededByDate: neededByDate || undefined,
          reason: reason.trim() || undefined,
          reporterPhone: reporterPhone.trim() || undefined,
          priority,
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

  /** ขอเพิ่มอีกรายการได้จากหน้าเดิม โดยไม่ต้องย้อนกลับ /service เอง */
  function resetForm() {
    setReporterName(""); setRequesterEmployeeId(null); setDepartmentId("");
    setItems([blankItemRow()]); setNeededByDate(""); setReason(""); setPriority("medium"); setReporterPhone("");
    setErrors({}); setSubmitError(""); setRequestNo(null); setTrackToken("");
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  if (requestNo) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-5 py-6 text-center">
        <ServiceSuccessIcon service="procurement" />
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">ส่งคำร้องเรียบร้อยแล้ว</h2>
          <p className="mt-1 text-sm text-muted-foreground">ฝ่าย IT จะตรวจสอบและดำเนินการต่อไป</p>
        </div>

        <div className="w-full max-w-sm space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-4 py-2.5">
            <span className="text-xs text-muted-foreground">เลขที่คำร้อง</span>
            <span className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-semibold text-foreground">{requestNo}</span>
              <button type="button" onClick={() => copy(requestNo, "no")} aria-label="คัดลอกเลขที่คำร้อง" className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">
                {copied === "no" ? <Check className="h-3.5 w-3.5 text-[hsl(var(--svc))]" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </span>
          </div>

          {trackToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.06)] px-4 py-2.5">
              <span className="text-xs text-muted-foreground">รหัสติดตาม</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-base font-bold tracking-widest text-[hsl(var(--svc))]">{formatTrackToken(trackToken)}</span>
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
          <a href={`/track-request/${trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.1)] px-4 py-2.5 text-sm font-medium text-[hsl(var(--svc))] transition-colors hover:bg-[hsl(var(--svc)/0.15)]">
            ติดตามสถานะคำร้อง
          </a>
        )}

        <button type="button" onClick={resetForm} className="mt-1 text-sm font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline">
          ขอเพิ่มอีกรายการ →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <FormErrorSummary ref={summaryRef} errors={errors} idPrefix="" />

      <Field size="lg" id="reporterName" label="ชื่อผู้ขอ" required error={errors.reporterName}>
        <Combobox value={reporterName} onChange={pickEmployee} options={employeeNames} allowCreate={false} placeholder="เลือกชื่อพนักงาน…" openDirection="down" />
      </Field>

      <Field size="lg" id="departmentId" label="แผนก" required error={errors.departmentId}>
        <Select id="departmentId" aria-label="แผนก" aria-invalid={!!errors.departmentId} aria-describedby={errors.departmentId ? "departmentId-error" : undefined} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputClass(!!errors.departmentId)}>
          <option value="">{DEPARTMENT_PLACEHOLDER}</option>
          {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
        </Select>
      </Field>

      <Field size="lg" id="reporterPhone" label="เบอร์ติดต่อ (ไม่บังคับ)" hint="IT ใช้โทรนัดรับของ/สอบถามเพิ่ม">
        <input id="reporterPhone" type="tel" inputMode="tel" autoComplete="tel" value={reporterPhone} onChange={(e) => setReporterPhone(e.target.value)} placeholder="เช่น 081-234-5678 หรือเบอร์ภายใน" className={inputClass(false)} />
      </Field>

      <Field size="lg" id="items" label="อุปกรณ์ที่ต้องการ" required error={errors.items}>
        <ItemRowsEditor value={items} onChange={setItems} stockItems={stockItems} showCategory={false} showOldAsset={false} disallowOutOfStock maxRows={10} />
        <p className="mt-1 text-xs text-muted-foreground">เลือกจากคลังที่มี หรือพิมพ์ชื่อของที่ไม่มีในคลังแล้วกดยืนยัน · ขอหลายอย่างในใบเดียวได้</p>
      </Field>

      <Field size="lg" id="neededByDate" label="ต้องการใช้ภายในวันที่">
        <DatePicker id="neededByDate" value={neededByDate} onChange={setNeededByDate} min={todayISO()} placeholder="เลือกวันที่" className={cn("h-auto py-3 text-base")} />
      </Field>

      <Field size="lg" id="reason" label="เหตุผล / รายละเอียด (ไม่บังคับ)">
        <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="เช่น ตัวเดิมเสีย ใช้งานไม่ได้" className={inputClass(false)} />
      </Field>

      <Field size="lg" id="priority" label="ความเร่งด่วน" group>
        <div className="grid grid-cols-3 gap-2">
          {(["low", "medium", "high"] as const).map((p) => {
            const on = priority === p;
            return (
              <label key={p} className={cn("flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors", on ? "border-[hsl(var(--svc)/0.4)] bg-[hsl(var(--svc)/0.1)] text-foreground" : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40")}>
                <input type="radio" name="priority" checked={on} onChange={() => setPriority(p)} className="h-4 w-4 accent-[hsl(var(--svc))]" />
                {PRIORITY_LABELS[p]}
              </label>
            );
          })}
        </div>
      </Field>

      {submitError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{submitError}</p>
        </div>
      )}

      <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--svc))] py-3.5 text-base font-semibold tracking-tight text-[hsl(var(--svc-ink))] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 glow-primary">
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

