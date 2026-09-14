"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ServiceSuccessIcon } from "@/components/public/service-success-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { formatTrackToken } from "@/lib/track-token";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { EmployeeOption } from "@/lib/public-form-options";
import { cn } from "@/lib/utils";

/**
 * ฟอร์มเสนอไอเดียปรับปรุงพัฒนาระบบ (T-G, Variant A ที่ผู้ใช้เลือก — "เชิงเส้น เหมาะกับมือถือ")
 *
 * 4 ช่องบังคับเท่านั้น ไม่มีช่องเบอร์/แนบไฟล์เลย (ตัดออกทั้งคู่ตามผลตกลง T-G):
 *   ชื่อผู้เสนอ (บังคับเลือกจากทะเบียนพนักงาน, T-D) / เลือกระบบ (his/crm/other ไม่มีค่าเริ่มต้น) /
 *   สรุป 1 บรรทัด / เล่ารายละเอียด (placeholder ชี้โครงคำถามช่วยเล่าในช่องเดียว ไม่แยกขั้น)
 *
 * "ไอเดียยอดนิยม/ค้นหาก่อนเสนอ" (กันไอเดียซ้ำ, T-E) อยู่ที่ ImprovementIdeaListing เหนือฟอร์มนี้แล้ว
 * — ไม่ทำซ้ำในไฟล์นี้
 *
 * หน้าติดตาม /track-idea/[token] ทำเสร็จแล้วที่ T-K — ลิงก์ "เปิดหน้าติดตาม →" ในหน้าสำเร็จเดินสาย
 * ไป /track-idea/{token} เท่านั้น ห้ามก็อปมาจากฟอร์มแจ้งซ่อม IT แล้วเผลอเหลือ /track/{token}
 * (บั๊กจริงที่เคยเกิดกับ /design-request — ลิงก์พังทุกใบเพราะเหลือ path เดิม ดูคอมเมนต์ในไฟล์นั้น)
 *
 * `identity`/`onIdentityChange` ยกขึ้นไปอยู่ที่ ImprovementIdeasClient (parent) — ชื่อผู้เสนอตรงนี้คือ
 * ตัวตนเดียวกับกล่อง "คุณคือใคร" ของ ImprovementIdeaListing เลือกจุดไหนก็ได้ อีกจุดเห็นค่าเดียวกันทันที
 */
export function ImprovementIdeaForm({
  employees, identity, onIdentityChange,
}: {
  employees: EmployeeOption[];
  identity: EmployeeOption | null; onIdentityChange: (emp: EmployeeOption | null) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ideaNo: string; trackToken: string | null } | null>(null);
  const [honeypot, setHoneypot] = useState("");

  // แผนกไม่ต้องคำนวณ/ส่งจาก client — server derive จาก reporterEmployeeId ตรง (ต้อง query แถวพนักงาน
  // อยู่แล้วเพื่อยืนยันว่ามีจริง จึงอ่าน departmentId จากแถวนั้นได้เลย ไม่ไว้ใจค่าจาก client ซ้อนอีกชั้น)
  const reporterName = identity?.fullName ?? "";
  const reporterEmployeeId = identity?.id ?? null;
  function pickReporter(name: string) {
    const emp = employees.find((e) => e.fullName === name);
    onIdentityChange(emp ?? null); // allowCreate ปิดไว้แล้ว แต่กันไว้อีกชั้น
  }

  const [systemTag, setSystemTag] = useState<"" | "his" | "crm" | "other">("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (result) successHeadingRef.current?.focus();
  }, [result]);

  const dirty = !result && (!!reporterName.trim() || !!systemTag || !!title.trim() || !!description.trim());
  const guardDialog = useUnsavedChangesGuard(dirty);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!reporterName.trim() || reporterEmployeeId == null) next.reporterName = "กรุณาเลือกชื่อจากทะเบียนพนักงาน";
    if (!systemTag) next.systemTag = "กรุณาเลือกระบบที่เกี่ยวข้อง";
    if (!title.trim()) next.title = "กรุณาสรุปไอเดียของท่าน";
    if (!description.trim()) next.description = "กรุณาเล่ารายละเอียด";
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
      const res = await fetch("/api/improvement-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reporterName, reporterEmployeeId, systemTag, title, description, website: honeypot }),
      });
      const data = await res.json();
      if (!data.success) { toast.error(data.error ?? "ส่งไอเดียไม่สำเร็จ"); return; }
      setResult({ ideaNo: data.ideaNo, trackToken: data.trackToken ?? null });
    } catch {
      toast.error("เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-4 py-6 text-center">
        <ServiceSuccessIcon service="idea" />
        <div>
          <h2 ref={successHeadingRef} tabIndex={-1} className="font-manrope text-lg font-semibold text-foreground outline-none">
            ส่งไอเดียเรียบร้อยแล้ว ขอบคุณครับ
          </h2>
          <p className="mt-1 max-w-[34ch] text-sm text-muted-foreground">
            ระบบได้บันทึกข้อมูลไอเดียของท่านไว้พิจารณาแล้ว ขอบคุณสำหรับข้อมูลเพื่อพัฒนาองค์กรให้ดียิ่งขึ้น
          </p>
        </div>

        {result.trackToken && (
          <div className="w-full rounded-xl border border-[hsl(var(--svc)/0.25)] bg-[hsl(var(--svc)/0.06)] p-4">
            <p className="text-xs text-muted-foreground">รหัสอ้างอิงไอเดียนี้</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-[hsl(var(--svc))]">{formatTrackToken(result.trackToken)}</p>
            <p className="mt-2 text-xs text-muted-foreground">เก็บโค้ดนี้ไว้ — เลขที่ไอเดีย {result.ideaNo}</p>
          </div>
        )}

        {result.trackToken && (
          <a href={`/track-idea/${result.trackToken}`} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--svc)/0.3)] bg-[hsl(var(--svc)/0.1)] px-4 py-2.5 text-sm font-medium text-[hsl(var(--svc))] transition-colors hover:bg-[hsl(var(--svc)/0.15)]">เปิดหน้าติดตาม →</a>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <input type="text" name="website" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      <div id="f-reporterName">
        <Field label="ชื่อผู้เสนอ" error={errors.reporterName}>
          <Combobox value={reporterName} onChange={pickReporter} options={employees.map((e) => e.fullName)} allowCreate={false} placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…" openDirection="down" />
        </Field>
      </div>

      <div id="f-systemTag">
        <Field label="เรื่องนี้เกี่ยวกับระบบไหน" error={errors.systemTag}>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {([["his", "HIS"], ["crm", "CRM"], ["other", "อื่น ๆ"]] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={systemTag === key}
                onClick={() => setSystemTag(key)}
                className={cn(
                  "min-h-[36px] rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
                  systemTag === key ? "border-[hsl(var(--svc))] bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))]" : "border-border-strong/40 bg-muted/60 text-foreground hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
      </div>

      <div id="f-title">
        <Field label="อยากให้ระบบทำอะไรเพิ่ม" error={errors.title}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="สรุปสั้น ๆ 1 บรรทัด เช่น อยากให้ HIS แจ้งเตือนยาใกล้หมดสต๊อก" />
        </Field>
      </div>

      <div id="f-description">
        <Field
          label="เล่ารายละเอียดให้ IT ตัดสินใจได้"
          error={errors.description}
          hint="ยิ่งเล่าละเอียด IT ยิ่งตัดสินได้เร็วว่าควรทำไหม — ปัญหาคืออะไร / เจอบ่อยแค่ไหน / วันนี้แก้ปัญหานี้อย่างไร / มีใครเจอเหมือนกันอีกไหม"
        >
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="ปัญหาวันนี้คืออะไร เจอบ่อยแค่ไหน ตอนนี้ทำอย่างไรแทน ใครเจอปัญหานี้ด้วย — เล่ามาให้ครบที่สุดที่ทำได้" />
        </Field>
      </div>

      <Button type="submit" variant="primary" loading={submitting}
        className="mt-1 bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))] dark:bg-none dark:bg-[hsl(var(--svc))]">ส่งไอเดีย</Button>
      {guardDialog}
    </form>
  );
}
