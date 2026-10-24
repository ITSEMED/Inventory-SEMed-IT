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
import { addDaysISO, formatRangeTH, overlapping, suggestFreeWindow } from "@/lib/loans/booking-ranges.pure";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER_OPTIONAL, type DepartmentOption, type EmployeeOption } from "@/lib/public-form-options";

/** ช่องของฟอร์มนี้สูงและตัวอักษรเท่าฟอร์มแจ้งซ่อม กราฟิก เบิก (inputClass ของฟอร์มเหล่านั้น) */
const CONTROL = "h-auto px-3.5 py-3 text-base";

/** คำอธิบายใต้ปฏิทินว่าวันที่ปิดเป็นคิวของเครื่องไหน */
function bookedNote(picked: LoanableAsset[]): string | undefined {
  const tags = picked.filter((a) => a.bookings.length > 0).map((a) => a.deviceName ?? a.assetId);
  return tags.length ? `มีคนจองแล้ว เลือกไม่ได้ · ${tags.join(", ")}` : undefined;
}

/**
 * today = "วันนี้" ตามเวลาไทยที่ server คิดส่งมา (yyyy-mm-dd) — เดิมคิดจากนาฬิกาเบราว์เซอร์ ซึ่งตอน render ฝั่ง server
 * (Vercel = UTC) ช่วง 00:00–06:59 น. ได้วันที่ของเมื่อวาน
 */
export function LoanRequestForm({ assets, departments, employees, today }: { assets: LoanableAsset[]; departments: DepartmentOption[]; employees: EmployeeOption[]; today: string }) {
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
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // คิวจองของเครื่องที่เลือก (แบบ A — docs/mockups/loan-booking-calendar-nx-minimal.html)
  // ปฏิทิน "วันที่จะใช้" ปิดวันที่เครื่องใดเครื่องหนึ่งที่เลือกติดคิว · "วันที่คืน" ปิดถึงวันก่อนคิวถัดไป
  // จึงลากช่วงคร่อมคิวไม่ได้ · ที่ยังชนได้ (เลือกวันก่อนแล้วค่อยเพิ่มเครื่อง) เตือนใต้ช่องวันที่ทันที
  const picked = assets.filter((a) => assetIds.has(a.id));
  const bookedRanges = picked.flatMap((a) => a.bookings);
  const nextBookingAfterStart = startDate
    ? bookedRanges.filter((r) => r.from > startDate).reduce<string | null>((m, r) => (m === null || r.from < m ? r.from : m), null)
    : null;
  const rangeEnd = endDate && endDate >= startDate ? endDate : startDate;
  const clashes = startDate
    ? picked.flatMap((a) => {
        const hit = overlapping(a.bookings, startDate, rangeEnd);
        return hit.length ? [{ asset: a, ranges: hit }] : [];
      })
    : [];
  const suggestion = clashes.length ? suggestFreeWindow(picked.map((a) => a.bookings), startDate, rangeEnd) : null;
  // ชนหมดแล้ว → ล้างธงผิดพลาดของรอบกดส่งก่อน ไม่งั้นชนครั้งใหม่จะขึ้นสีผิดพลาดทันทีทั้งที่ยังไม่ได้กดส่ง
  if (clashes.length === 0 && errors.dates) setErrors(({ dates: _dates, ...rest }) => rest);
  const currentYear = Number(today.slice(0, 4));
  const deviceTag = (a: LoanableAsset) => a.deviceName ?? a.assetId;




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
    // เดิมส่งได้แล้ว server ข้ามเครื่องที่ชนไปเงียบ ๆ (หรือตอบว่า "ถูกจองไปแล้วทั้งหมด" หลังกรอกครบ) — กันตั้งแต่ก่อนส่ง
    if (clashes.length > 0) next.dates = `ช่วงวันที่ชนกับคิวจอง ${clashes.length} เครื่อง — เปลี่ยนวันที่หรือเอาเครื่องที่ชนออกก่อนส่ง`;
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
        <LoanDevicePicker assets={assets} value={assetIds} onToggle={toggleAsset} currentYear={currentYear} />
        {assetIds.size > 0 && <p className="nxsf-picked" aria-live="polite">เลือกแล้ว <b>{assetIds.size} เครื่อง</b></p>}
        {errors.assets && <p role="alert" className="nxsf-err">{errors.assets}</p>}
        <p className="nxsf-help">เครื่องที่มีคิวจองยังเลือกได้ ปฏิทินวันที่ด้านล่างจะปิดวันที่จองแล้วให้</p>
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
        <div id="f-startDate"><Field size="lg" label="วันที่จะใช้" required error={errors.startDate}>
          <DatePicker value={startDate} onChange={setStartDate} min={today} className={CONTROL}
            unavailable={bookedRanges} unavailableNote={bookedNote(picked)} />
        </Field></div>
        <div id="f-endDate"><Field size="lg" label="วันที่คืน" required error={errors.endDate}>
          <DatePicker value={endDate} onChange={setEndDate} min={startDate || today}
            max={nextBookingAfterStart ? addDaysISO(nextBookingAfterStart, -1) : undefined} className={CONTROL}
            unavailable={bookedRanges} unavailableNote={bookedNote(picked)} />
        </Field></div>
      </div>
      {clashes.length > 0 && (
        // errors.dates ใช้เป็นแค่ธง "กดส่งแล้วยังชน" — ข้อความคิดจาก clashes ปัจจุบันเสมอ ไม่ใช้ข้อความที่เก็บไว้ตอนกดส่ง
        <div id="f-dates" role={errors.dates ? "alert" : "status"} className={errors.dates ? "nxsf-clash err" : "nxsf-clash"}>
          <p className="hd">
            ช่วงวันที่ที่เลือกชนกับคิวจอง {clashes.length} เครื่อง{errors.dates && " — เปลี่ยนวันที่หรือเอาเครื่องที่ชนออกก่อนส่ง"}
          </p>
          <ul>
            {clashes.map(({ asset, ranges }) => (
              <li key={asset.id}>
                <span><b>{deviceTag(asset)}</b> · {asset.label} ติดคิว {ranges.map((r, i) => <em key={r.from}>{i > 0 && ", "}{formatRangeTH(r, currentYear)}</em>)}</span>
                <button type="button" className="nx-chip" onClick={() => toggleAsset(asset.id)}>เอาเครื่องนี้ออก</button>
              </li>
            ))}
          </ul>
          {suggestion && (
            <button type="button" className="nx-chip" onClick={() => { setStartDate(suggestion.from); setEndDate(suggestion.to); }}>
              ใช้วันที่ {formatRangeTH(suggestion, currentYear)} แทน (ว่างทุกเครื่อง)
            </button>
          )}
        </div>
      )}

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
