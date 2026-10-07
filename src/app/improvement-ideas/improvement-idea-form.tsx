"use client";

import { ServiceDone } from "@/components/public/service-done";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import type { EmployeeOption } from "@/lib/public-form-options";
import { cn } from "@/lib/utils";
import { WizardProgress } from "./wizard-progress";

/**
 * ขั้น 1-3 ของ wizard "เสนอไอเดียใหม่" (Variant C) + หน้าสำเร็จ — presentational ล้วน state
 * ทั้งหมดอยู่ที่ ImprovementIdeasClient (parent) ไฟล์นี้แค่วาดตามขั้นที่ได้รับมา
 *
 * เดิม (ก่อน 2569-09-14) ไฟล์นี้เป็นฟอร์มแบนราบหน้าเดียว 4 ช่องบังคับ — ตอนนี้แยกเป็น 3 หน้าจอทีละขั้น
 * ตามต้นแบบ Variant C: ขั้น 1 = เลือกระบบ+สรุป+รายละเอียด (คงฟิลด์เดิมทั้ง 3), ขั้น 2 = เจอบ่อยแค่ไหน/
 * ทำอย่างไรแทน (ฟิลด์ใหม่ ไม่บังคับทั้งคู่ — เดิมเป็นแค่คำใบ้ในช่อง description เดียว), ขั้น 3 = เลือก
 * ตัวตนผู้เสนอ+ส่ง (คงฟิลด์เดิม)
 *
 * หน้าติดตาม /track-idea/[token] ทำเสร็จแล้วที่ T-K — ลิงก์ "เปิดหน้าติดตาม →" ในหน้าสำเร็จเดินสาย
 * ไป /track-idea/{token} เท่านั้น ห้ามก็อปมาจากฟอร์มแจ้งซ่อม IT แล้วเผลอเหลือ /track/{token}
 * (บั๊กจริงที่เคยเกิดกับ /design-request — ลิงก์พังทุกใบเพราะเหลือ path เดิม ดูคอมเมนต์ในไฟล์นั้น)
 */

export type IdeaFormErrors = Partial<Record<"systemTag" | "title" | "description" | "reporterName", string>>;
type SystemTag = "" | "his" | "crm" | "other";

export function ImprovementIdeaForm({
  step, result,
  employees, identity, onIdentityChange,
  systemTag, onSystemTagChange,
  title, onTitleChange,
  description, onDescriptionChange,
  frequency, onFrequencyChange,
  workaround, onWorkaroundChange,
  errors, submitting,
  honeypot, onHoneypotChange,
  onBackToStep0, onBack, onNext, onSubmit, onReset,
}: {
  step: 0 | 1 | 2 | 3;
  result: { ideaNo: string; trackToken: string | null } | null;
  employees: EmployeeOption[];
  identity: EmployeeOption | null; onIdentityChange: (emp: EmployeeOption | null) => void;
  systemTag: SystemTag; onSystemTagChange: (v: SystemTag) => void;
  title: string; onTitleChange: (v: string) => void;
  description: string; onDescriptionChange: (v: string) => void;
  frequency: string; onFrequencyChange: (v: string) => void;
  workaround: string; onWorkaroundChange: (v: string) => void;
  errors: IdeaFormErrors;
  submitting: boolean;
  honeypot: string; onHoneypotChange: (v: string) => void;
  onBackToStep0: () => void;
  onBack: () => void;
  onNext: () => void;
  onSubmit: () => void;
  onReset: () => void;
}) {


  const dirty = !result && step > 0 && (!!systemTag || !!title.trim() || !!description.trim() || !!frequency.trim() || !!workaround.trim());
  const guardDialog = usePageExitGuard(dirty);

  function pickReporter(name: string) {
    const emp = employees.find((e) => e.fullName === name);
    onIdentityChange(emp ?? null); // allowCreate ปิดไว้แล้ว แต่กันไว้อีกชั้น
  }

  if (result) {
    return (
      <ServiceDone
        heading="ส่งไอเดียแล้ว ขอบคุณครับ"
        sub="ระบบบันทึกไอเดียของท่านไว้พิจารณาแล้ว"
        trackToken={result.trackToken}
        trackLabel="รหัสอ้างอิงไอเดียนี้ เก็บไว้ติดตามสถานะได้ทุกเมื่อ"
        requestNo={result.ideaNo}
        requestNoLabel="เลขที่ไอเดีย"
        trackHref={result.trackToken ? `/track-idea/${result.trackToken}` : undefined}
        trackCta="ดูสถานะไอเดีย"
        again={{ label: "ส่งไอเดียอื่นอีก", onClick: onReset }}
      />
    );
  }

  return (
    <div className="grid gap-3">
      {step > 0 && step < 4 && <WizardProgress current={step as 1 | 2 | 3} />}
      <input type="text" name="website" value={honeypot} onChange={(e) => onHoneypotChange(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      {step === 1 && (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-[hsl(var(--svc))]">ขั้น 1 จาก 3</p>
          <h2 className="font-manrope text-lg font-bold text-foreground">อยากให้ระบบไหนทำอะไรเพิ่ม?</h2>
          <p className="-mt-1 mb-1 text-sm text-muted-foreground">เล่าเป็นคำพูดปกติได้เลย ไม่ต้องเป็นทางการ</p>

          <div id="f-systemTag">
            <Field label="เรื่องนี้เกี่ยวกับระบบไหน" error={errors.systemTag}>
              <div className="flex flex-wrap gap-2" role="radiogroup">
                {([["his", "HIS"], ["crm", "CRM"], ["other", "อื่น ๆ"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={systemTag === key}
                    onClick={() => onSystemTagChange(key)}
                    className={cn(
                      "min-h-[44px] rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors sm:min-h-[36px]",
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
            {/* maxLength=200 กันคนพิมพ์/วางข้อความเกินขนาดคอลัมน์ VarChar(200) — ก่อนหน้านี้ไม่มีการ
                จำกัดเลยทั้งฝั่งนี้และฝั่ง route.ts พอส่งจริงจะได้ Prisma P2000 ดิบๆ กลับมาเป็นข้อความ
                "เกิดข้อผิดพลาด" ทั่วไป ผู้ใช้ไม่รู้เลยว่าปัญหาคือความยาว (แก้คู่กับ route.ts) */}
            <Field label="อยากให้ระบบทำอะไรเพิ่ม" error={errors.title} hint="สูงสุด 200 ตัวอักษร">
              <Input value={title} onChange={(e) => onTitleChange(e.target.value)} maxLength={200} placeholder="สรุปสั้น ๆ 1 บรรทัด เช่น อยากให้ HIS แจ้งเตือนยาใกล้หมดสต๊อก" />
            </Field>
          </div>

          <div id="f-description">
            <Field label="เล่ารายละเอียดให้ IT ตัดสินใจได้" error={errors.description} hint="ปัญหาคืออะไร บอกให้ IT เห็นภาพชัดที่สุด">
              <Textarea value={description} onChange={(e) => onDescriptionChange(e.target.value)} rows={4} placeholder="ปัญหาวันนี้คืออะไร เจอตอนไหน เล่ามาให้ครบที่สุดที่ทำได้" />
            </Field>
          </div>

          <div className="mt-1 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={onBackToStep0} className="min-w-0">← กลับ</Button>
            <Button type="button" variant="primary" onClick={onNext}
              className="min-w-0 flex-1 bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))] dark:bg-none dark:bg-[hsl(var(--svc))]">ถัดไป →</Button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-[hsl(var(--svc))]">ขั้น 2 จาก 3</p>
          <h2 className="font-manrope text-lg font-bold text-foreground">เจอปัญหานี้บ่อยแค่ไหน และมีใครเจอด้วย?</h2>
          <p className="-mt-1 mb-1 text-sm text-muted-foreground">ไม่บังคับตอบทั้งสองข้อ แต่ช่วย IT จัดลำดับความสำคัญได้มาก</p>

          <Field label="เจอบ่อยแค่ไหน" hint="ไม่บังคับ">
            <Input value={frequency} onChange={(e) => onFrequencyChange(e.target.value)} placeholder="เช่น เกือบทุกวัน, สัปดาห์ละ 2-3 ครั้ง" />
          </Field>

          <Field label="ตอนนี้ทำอย่างไรแทน" hint="ไม่บังคับ">
            <Input value={workaround} onChange={(e) => onWorkaroundChange(e.target.value)} placeholder="เช่น โทรเตือนคนไข้เอง, จดในสมุด" />
          </Field>

          <div className="mt-1 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={onBack} className="min-w-0">← กลับ</Button>
            <Button type="button" variant="primary" onClick={onNext}
              className="min-w-0 flex-1 bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))] dark:bg-none dark:bg-[hsl(var(--svc))]">ถัดไป →</Button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-[hsl(var(--svc))]">ขั้น 3 จาก 3</p>
          <h2 className="font-manrope text-lg font-bold text-foreground">คุณคือใคร?</h2>
          <p className="-mt-1 mb-1 text-sm text-muted-foreground">บังคับกรอก — ใช้กันการเสนอ/โหวตซ้ำ และให้ IT ติดต่อกลับได้ถ้าจำเป็น</p>

          <div id="f-reporterName">
            <Field label="ชื่อผู้เสนอ" error={errors.reporterName}>
              <Combobox value={identity?.fullName ?? ""} onChange={pickReporter} options={employees.map((e) => e.fullName)} allowCreate={false} placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…" openDirection="down" />
            </Field>
          </div>

          <div className="mt-1 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={onBack} className="min-w-0">← กลับ</Button>
            <Button type="button" variant="primary" loading={submitting} onClick={onSubmit}
              className="min-w-0 flex-1 bg-[hsl(var(--svc))] text-[hsl(var(--svc-ink))] dark:bg-none dark:bg-[hsl(var(--svc))]">ส่งไอเดีย</Button>
          </div>
        </>
      )}

      {guardDialog}
    </div>
  );
}
