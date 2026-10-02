"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { SectionCard } from "@/components/ui/section-card";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { saveRcaSettings } from "@/lib/actions/rca-settings";
import type { RcaSettings } from "@/lib/rca/rca.pure";

export function RcaSettingsForm({ settings }: { settings: RcaSettings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const initial = { cats: settings.fishboneCategories.join("\n"), count: String(settings.repeatMinCount), window: String(settings.repeatWindowDays), watch: String(settings.recurrenceWatchDays), rpn: String(settings.fmeaRpnThreshold) };
  const [base, setBase] = useState(initial);
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const dialog = usePageExitGuard(JSON.stringify(v) !== JSON.stringify(base));
  const set = (k: keyof typeof initial, val: string) => { setV((p) => ({ ...p, [k]: val })); setErrors((e) => ({ ...e, [k]: "" })); };

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const cats = v.cats.split("\n").map((s) => s.trim()).filter(Boolean);
    const errs: Record<string, string> = {};
    if (cats.length === 0) errs.cats = "ต้องมีอย่างน้อย 1 หมวด";
    for (const [k, label, min] of [["count", "จำนวนครั้ง", 2], ["window", "ช่วงวัน", 30], ["watch", "จำนวนวัน", 7], ["rpn", "เกณฑ์ RPN", 20]] as const) {
      const n = Number(v[k]);
      if (!Number.isInteger(n) || n < min) errs[k] = `${label}ต้องเป็นจำนวนเต็มตั้งแต่ ${min} ขึ้นไป`;
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await saveRcaSettings({ fishboneCategories: cats, repeatMinCount: Number(v.count), repeatWindowDays: Number(v.window), recurrenceWatchDays: Number(v.watch), fmeaRpnThreshold: Number(v.rpn) });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("บันทึกตั้งค่าแล้ว");
      setBase(v);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <FormErrorSummary ref={summaryRef} errors={errors} />
      <SectionCard title="หมวดก้างปลา">
        <Field id="f-cats" label="หมวด (หนึ่งบรรทัดต่อหนึ่งหมวด)" required error={errors.cats} hint="ใช้เป็นหมวดเริ่มต้นของเรื่องใหม่ — เรื่องเก่าที่มีหมวดอื่นอยู่แล้วไม่ถูกลบ">
          <Textarea value={v.cats} onChange={(e) => set("cats", e.target.value)} rows={7} />
        </Field>
      </SectionCard>
      <SectionCard title="เกณฑ์ &quot;ควรเปิดเรื่อง RCA&quot;">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="f-count" label="ซ่อมตั้งแต่ (ครั้ง)" required error={errors.count}><Input type="number" inputMode="numeric" value={v.count} onChange={(e) => set("count", e.target.value)} /></Field>
          <Field id="f-window" label="ภายใน (วัน)" required error={errors.window}><Input type="number" inputMode="numeric" value={v.window} onChange={(e) => set("window", e.target.value)} /></Field>
        </div>
      </SectionCard>
      <SectionCard title="เกิดซ้ำหลังปิดเรื่อง">
        <Field id="f-watch" label="เฝ้าดูหลังปิดเรื่อง (วัน)" required error={errors.watch} hint="ถ้าเครื่องเดิมถูกซ่อมอีกภายในกี่วันหลังปิดเรื่อง จะแจ้งว่าเกิดซ้ำ">
          <Input type="number" inputMode="numeric" value={v.watch} onChange={(e) => set("watch", e.target.value)} />
        </Field>
      </SectionCard>
      <SectionCard title="FMEA">
        <Field id="f-rpn" label="เกณฑ์ความเสี่ยงสูง (RPN ตั้งแต่)" required error={errors.rpn} hint="RPN = ความรุนแรง × โอกาสเกิด × การตรวจพบ (สูงสุด 1000) — มาตรฐานทั่วไปใช้ 200">
          <Input type="number" inputMode="numeric" value={v.rpn} onChange={(e) => set("rpn", e.target.value)} />
        </Field>
      </SectionCard>
      <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
      {dialog}
    </form>
  );
}
