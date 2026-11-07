"use client";

import { ServiceDone } from "@/components/public/service-done";
import { ArrowRight, Check, ChevronLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import type { EmployeeOption } from "@/lib/public-form-options";
import { cn } from "@/lib/utils";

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
        remember="idea"
        again={{ label: "ส่งไอเดียอื่นอีก", onClick: onReset }}
      />
    );
  }

  const filled: [string, string][] = [];
  if (systemTag) filled.push(["ระบบ", systemTag === "his" ? "HIS" : systemTag === "crm" ? "CRM" : "อื่น ๆ"]);
  if (title.trim()) filled.push(["ไอเดีย", title.trim()]);
  if (frequency.trim()) filled.push(["เจอบ่อย", frequency.trim()]);
  if (workaround.trim()) filled.push(["ทำแทน", workaround.trim()]);

  return (
    <div className="nxsf-main has-aside">
      <div className="nxsf-form">
      <section className="nxsf-sec">
      {/* แถบ 3 ช่อง = 3 ขั้นของฟอร์ม (ขั้น 0 ดูไอเดียที่มีไม่นับ) */}
      <div className="nxii-step">
        <div className="nxsf-segs" aria-hidden="true">
          {[1, 2, 3].map((n) => <i key={n} className={n < step ? "done" : n === step ? "now" : undefined} />)}
        </div>
        <span>ขั้น <b>{step} จาก 3</b></span>
      </div>
      <input type="text" name="website" value={honeypot} onChange={(e) => onHoneypotChange(e.target.value)} className="absolute -left-[9999px] h-0 w-0 opacity-0" tabIndex={-1} autoComplete="off" aria-hidden />

      {step === 1 && (
        <>
          <div className="nxii-q">
            <h2>อยากให้ระบบไหนทำอะไรเพิ่ม?</h2>
            <p>เล่าเป็นคำพูดปกติได้เลย ไม่ต้องเป็นทางการ</p>
          </div>

          <div id="f-systemTag">
            <Field label="เรื่องนี้เกี่ยวกับระบบไหน" error={errors.systemTag}>
              <div className="nxsf-opts c3" role="radiogroup">
                {([["his", "HIS"], ["crm", "CRM"], ["other", "อื่น ๆ"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={systemTag === key}
                    onClick={() => onSystemTagChange(key)}
                    className={cn("nxsf-opt radio nxsf-pick", systemTag === key && "on")}
                  >
                    <i><Check aria-hidden strokeWidth={3} /></i>
                    <span><b>{label}</b></span>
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

        </>
      )}

      {step === 2 && (
        <>
          <div className="nxii-q">
            <h2>เจอปัญหานี้บ่อยแค่ไหน และมีใครเจอด้วย?</h2>
            <p>ไม่บังคับตอบทั้งสองข้อ แต่ช่วย IT จัดลำดับความสำคัญได้มาก</p>
          </div>

          <Field label="เจอบ่อยแค่ไหน" hint="ไม่บังคับ">
            <Input value={frequency} onChange={(e) => onFrequencyChange(e.target.value)} placeholder="เช่น เกือบทุกวัน, สัปดาห์ละ 2-3 ครั้ง" />
          </Field>

          <Field label="ตอนนี้ทำอย่างไรแทน" hint="ไม่บังคับ">
            <Input value={workaround} onChange={(e) => onWorkaroundChange(e.target.value)} placeholder="เช่น โทรเตือนคนไข้เอง, จดในสมุด" />
          </Field>

        </>
      )}

      {step === 3 && (
        <>
          <div className="nxii-q">
            <h2>คุณคือใคร?</h2>
            <p>บังคับกรอก — ใช้กันการเสนอ/โหวตซ้ำ และให้ IT ติดต่อกลับได้ถ้าจำเป็น</p>
          </div>

          <div id="f-reporterName">
            <Field label="ชื่อผู้เสนอ" error={errors.reporterName}>
              <Combobox value={identity?.fullName ?? ""} onChange={pickReporter} options={employees.map((e) => e.fullName)} allowCreate={false} placeholder="พิมพ์ชื่อเพื่อค้นหาในทะเบียนพนักงาน…" openDirection="down" />
            </Field>
          </div>

        </>
      )}

      </section>

      <div className="nxsf-bar nxii-nav">
        <button type="button" className="nxsf-alt" onClick={step === 1 ? onBackToStep0 : onBack}>
          <ChevronLeft aria-hidden /> กลับ
        </button>
        <button type="button" className="nxsf-send" onClick={step === 3 ? onSubmit : onNext} disabled={submitting} aria-busy={submitting || undefined}>
          {step === 3 ? (submitting ? "กำลังส่ง…" : "ส่งไอเดีย") : "ถัดไป"} <ArrowRight aria-hidden />
        </button>
      </div>
      </div>

      {/* จอกว้าง: สรุปสิ่งที่กรอกในขั้นก่อนหน้า (ค่าที่กรอกอยู่ครบเมื่อกดกลับ) */}
      <aside className="nxsf-aside">
        <section className="nxsf-next">
          <h2>ที่คุณเล่ามาแล้ว</h2>
          {filled.length > 0 ? (
            <dl className="nxsf-kv">
              {filled.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="nxii-said">{v}</dd></div>)}
            </dl>
          ) : (
            <p className="nxsf-help">ยังไม่ได้กรอก ค่าที่กรอกจะอยู่ครบเมื่อกดกลับ</p>
          )}
        </section>
      </aside>
      {guardDialog}
    </div>
  );
}
