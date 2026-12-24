"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { SectionCard } from "@/components/ui/section-card";
import { checkoutTablets } from "@/lib/actions/tablets";
import { tabletDisplayName } from "@/lib/tablet/status.pure";
import type { TabletCardRow } from "@/lib/tablet/view-types";
import { TabletPhotoScan, type PhotoApply } from "./tablet-photo-scan";

export function TabletCheckoutForm({ cards, today, canWrite, visionReady }: { cards: TabletCardRow[]; today: string; canWrite: boolean; visionReady: boolean }) {
  const router = useRouter();
  const available = cards.filter((c) => c.status === "AVAILABLE");
  const [company, setCompany] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [chargers, setChargers] = useState("0");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  /** กรอกฟอร์มจากผลอ่านรูป — เขียนทับช่องที่อ่านได้ ช่องที่อ่านไม่ได้คงค่าเดิม · วันสิ้นสุด = วันเริ่ม (ตามที่ผู้ใช้กำหนด) */
  function applyPhoto(a: PhotoApply) {
    if (a.company) setCompany(a.company);
    const day = a.date ?? today;
    setStartDate(day); setEndDate(day);
    setPicked(new Set(a.assetIds));
    setErrors({});
  }

  function toggle(id: number) {
    setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!company.trim()) errs.company = "กรุณากรอกบริษัท";
    if (picked.size === 0) errs.tablets = "กรุณาเลือกเครื่องอย่างน้อย 1 เครื่อง";
    const n = Number(chargers);
    if (chargers.trim() === "" || !Number.isInteger(n) || n < 0) errs.chargers = "จำนวนที่ชาร์จต้องเป็นตัวเลข 0 ขึ้นไป";
    if (!startDate) errs.startDate = "กรุณาเลือกวันที่เริ่ม";
    if (!endDate) errs.endDate = "กรุณาเลือกวันที่สิ้นสุด";
    else if (startDate && endDate < startDate) errs.endDate = "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setPending(true);
    const r = await checkoutTablets({ company, assetIds: [...picked], chargers: n, startDate, endDate, notes });
    setPending(false);
    if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
    toast.success(`เบิก Tablet ${picked.size} เครื่องแล้ว`);
    setCompany(""); setPicked(new Set()); setChargers("0"); setStartDate(today); setEndDate(today); setNotes(""); setErrors({});
    router.refresh();
  }

  if (!canWrite) return <EmptyState title="ไม่มีสิทธิ์เบิก Tablet" description="ต้องมีสิทธิ์แก้ไขทรัพย์สิน (asset:update) — ติดต่อผู้ดูแลระบบ" />;

  const pickedNames = available.filter((c) => picked.has(c.id)).map((c) => tabletDisplayName(c.name, c.number));

  return (
    <div className="space-y-4">
    {visionReady && <TabletPhotoScan cards={cards} onApply={applyPhoto} />}
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" noValidate>
      <SectionCard title={`เลือกเครื่องที่ว่าง (${available.length})`} className="min-w-0">
        <div className="space-y-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          {available.length === 0 ? (
            <EmptyState title="ไม่มีเครื่องว่าง" description="ทุกเครื่องถูกเบิกอยู่หรือรอตรวจสอบ" />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span aria-live="polite">เลือกแล้ว {picked.size} เครื่อง</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(picked.size === available.length ? new Set() : new Set(available.map((c) => c.id)))}>
                  {picked.size === available.length ? "ยกเลิกทั้งหมด" : "เลือกทั้งหมด"}
                </Button>
              </div>
              <ul id="f-tablets" tabIndex={-1} className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,11rem),1fr))]">
                {available.map((c) => {
                  const on = picked.has(c.id);
                  return (
                    <li key={c.id} className="min-w-0">
                      <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(c.id)}
                        className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${on ? "border-primary bg-primary/10" : "border-border-strong hover:bg-foreground/[0.04]"}`}>
                        <span className={`grid h-5 w-5 shrink-0 place-items-center rounded border ${on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong"}`} aria-hidden="true">{on && <Check className="h-3.5 w-3.5" />}</span>
                        <span className="min-w-0"><span className="block truncate font-medium">{tabletDisplayName(c.name, c.number)}</span><span className="block truncate text-xs text-muted-foreground">{c.name?.trim() ? c.number : c.serialNumber ?? ""}</span></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {errors.tablets && <p role="alert" className="text-xs text-destructive">{errors.tablets}</p>}
            </>
          )}
        </div>
      </SectionCard>

      <SectionCard title="รายละเอียดการเบิก" className="h-fit min-w-0">
        <div className="grid gap-3">
          <Field label="บริษัท" required error={errors.company} id="f-company"><Input value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" /></Field>
          <Field label="จำนวนที่ชาร์จ" required error={errors.chargers} id="f-chargers"><Input value={chargers} onChange={(e) => setChargers(e.target.value)} inputMode="numeric" /></Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field label="วันที่เริ่ม" required error={errors.startDate} id="f-startDate"><DatePicker value={startDate} onChange={setStartDate} clearable={false} /></Field>
            <Field label="วันที่สิ้นสุด" required error={errors.endDate} id="f-endDate"><DatePicker value={endDate} onChange={setEndDate} min={startDate || undefined} clearable={false} /></Field>
          </div>
          <Field label="หมายเหตุการใช้งาน" hint="ไม่บังคับ"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <p aria-live="polite" className="min-w-0 break-words rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
            <span className="text-muted-foreground">เครื่องที่จะเบิก ({pickedNames.length}): </span>
            <span className="font-medium">{pickedNames.length ? pickedNames.join(", ") : "ยังไม่ได้เลือก"}</span>
          </p>
          <p className="text-xs text-muted-foreground">ผู้เบิกและเวลาเบิกบันทึกจากบัญชีที่ล็อกอินอัตโนมัติ</p>
          <Button type="submit" variant="primary" loading={pending} disabled={available.length === 0}>บันทึกการเบิก</Button>
        </div>
      </SectionCard>
    </form>
    </div>
  );
}
