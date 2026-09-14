"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { EmployeeOption } from "@/lib/public-form-options";
import { ImprovementIdeaListing, type PublicIdeaRow } from "./improvement-idea-listing";
import { ImprovementIdeaForm, type IdeaFormErrors } from "./improvement-idea-form";

/**
 * Wizard 4 หน้าจอ (Variant C ของต้นแบบ artifact 3919374a-... — ผู้ใช้ยืนยันรอบ 2569-09-14 ว่าของเดิม
 * "browse เสมอ + เลื่อนจอลงไปหาฟอร์มที่โผล่มา" ไม่ตรงกับที่ตกลงไว้ ต้องเป็น wizard ทีละขั้นจริง มี
 * progress bar + ปุ่มกลับ/ถัดไปสลับ "จอ" ทีละจอ ไม่ใช่แค่ scroll ไปหาฟอร์ม):
 *   ขั้น 0 = ค้นหา/สนับสนุนไอเดียเดิม (ImprovementIdeaListing) — ไม่มี progress bar
 *   ขั้น 1 = เลือกระบบ + สรุป + รายละเอียด
 *   ขั้น 2 = เจอบ่อยแค่ไหน/ทำอย่างไรแทน (ไม่บังคับทั้งคู่)
 *   ขั้น 3 = เลือกตัวตนผู้เสนอ + ส่ง
 *   result ไม่ null = หน้าสำเร็จ (แสดงแทนทุกขั้น ไม่ว่า step จะเป็นอะไร)
 *
 * เจ้าของ field state ของขั้น 1-3 ทั้งหมดอยู่ที่นี่ (ImprovementIdeaForm เป็น presentational ล้วน รับ
 * ทุกอย่างผ่าน props) เหมือนกับที่ `identity` เคยถูกยกขึ้นมาไว้ที่นี่แล้วก่อนหน้านี้ — เหตุผลเดียวกัน:
 * ให้มีเจ้าของ state จุดเดียวสำหรับสิ่งที่ต้องอยู่รอดข้ามการสลับขั้น (กลับไปขั้น 1 แล้วค่าที่กรอกไว้ต้อง
 * ไม่หาย)
 */

type SystemTag = "" | "his" | "crm" | "other";

export function ImprovementIdeasClient({ ideas, employees }: { ideas: PublicIdeaRow[]; employees: EmployeeOption[] }) {
  const [identity, setIdentityState] = useState<EmployeeOption | null>(null);
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // ฟิลด์ขั้น 1
  const [systemTag, setSystemTag] = useState<SystemTag>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // ฟิลด์ขั้น 2 (ไม่บังคับ)
  const [frequency, setFrequency] = useState("");
  const [workaround, setWorkaround] = useState("");
  // ขั้น 3 ใช้ identity ตรงๆ ไม่มี state แยก

  const [errors, setErrors] = useState<IdeaFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [result, setResult] = useState<{ ideaNo: string; trackToken: string | null } | null>(null);

  // ⚠️ ตั้งใจ "ไม่จำตัวตนข้ามการเปิดหน้าเลยสักครั้ง" (แก้ 2569-09-14 หลังผู้ใช้เจอจริงบน production ว่า
  // เครื่อง/เบราว์เซอร์ที่ใช้ร่วมกันหลายคนเปิดมาแล้วเห็นชื่อคนก่อนหน้าค้างอยู่ — เสี่ยงกดสนับสนุน/เสนอ
  // ไอเดียในนามคนอื่นโดยไม่ตั้งใจถ้าไม่สังเกต) เดิมมี `idea-identity-storage.ts` จำผ่าน localStorage
  // ไม่มีวันหมดอายุ ลบไฟล์นั้นทิ้งไปแล้ว เหลือแค่ล้างคีย์เก่าทิ้งครั้งเดียวตรงนี้กันของที่เคยบันทึกไว้ก่อน
  // หน้านี้แก้ค้างอยู่ในเบราว์เซอร์คนอื่นต่อไปเงียบๆ — ทุกคนต้องเลือกชื่อใหม่ทุกครั้งที่เปิดหน้า
  useEffect(() => {
    try {
      localStorage.removeItem("improvement-idea-supporter-v1");
    } catch {
      /* localStorage อาจถูกบล็อก (private mode) — ไม่มีอะไรต้องล้างก็ไม่เป็นไร */
    }
  }, []);

  // เลื่อนขึ้นบนสุดของกล่องทุกครั้งที่เปลี่ยนขั้น (เทียบเท่า window.scrollTo({top:0}) ของต้นแบบตอนสลับจอ)
  useEffect(() => {
    containerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // ตั้งใจไม่บันทึกลง localStorage อีกต่อไป — identity มีอายุแค่ระหว่างเปิดหน้านี้ครั้งเดียวเท่านั้น
  // (ยังแชร์ระหว่างขั้น 0/สนับสนุน กับขั้น 3/เสนอไอเดียใหม่ในหน้าเดียวกันได้ตามปกติ แค่ไม่ข้ามการเปิดหน้า)
  function setIdentity(emp: EmployeeOption | null) {
    setIdentityState(emp);
  }

  function goNext1() {
    const next: IdeaFormErrors = {};
    if (!systemTag) next.systemTag = "กรุณาเลือกระบบที่เกี่ยวข้อง";
    if (!title.trim()) next.title = "กรุณาสรุปไอเดียของท่าน";
    if (!description.trim()) next.description = "กรุณาเล่ารายละเอียด";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const first = document.getElementById(`f-${Object.keys(next)[0]}`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setStep(2);
  }

  function goNext2() {
    setErrors({});
    setStep(3);
  }

  async function submit() {
    const reporterName = identity?.fullName ?? "";
    const reporterEmployeeId = identity?.id ?? null;
    const next: IdeaFormErrors = {};
    if (!reporterName.trim() || reporterEmployeeId == null) next.reporterName = "กรุณาเลือกชื่อจากทะเบียนพนักงาน";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const first = document.getElementById(`f-${Object.keys(next)[0]}`);
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/improvement-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reporterName, reporterEmployeeId, systemTag, title, description,
          frequency, workaround, website: honeypot,
        }),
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

  function reset() {
    setResult(null);
    setStep(0);
    setSystemTag("");
    setTitle("");
    setDescription("");
    setFrequency("");
    setWorkaround("");
    setErrors({});
    setHoneypot("");
    // identity ตั้งใจไม่ล้าง — ผู้ใช้เพิ่งพิสูจน์ตัวตนไปหมาดๆ ให้เสนอไอเดียถัดไปได้เลยไม่ต้องเลือกซ้ำ
  }

  return (
    <div ref={containerRef}>
      {step === 0 && !result && (
        <ImprovementIdeaListing
          ideas={ideas}
          employees={employees}
          identity={identity}
          onIdentityChange={setIdentity}
          onRequestOpenForm={() => setStep(1)}
        />
      )}

      {(step > 0 || result) && (
        <ImprovementIdeaForm
          step={step}
          result={result}
          employees={employees}
          identity={identity}
          onIdentityChange={setIdentity}
          systemTag={systemTag} onSystemTagChange={setSystemTag}
          title={title} onTitleChange={setTitle}
          description={description} onDescriptionChange={setDescription}
          frequency={frequency} onFrequencyChange={setFrequency}
          workaround={workaround} onWorkaroundChange={setWorkaround}
          errors={errors}
          submitting={submitting}
          honeypot={honeypot} onHoneypotChange={setHoneypot}
          onBackToStep0={() => setStep(0)}
          onBack={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))}
          onNext={step === 1 ? goNext1 : goNext2}
          onSubmit={submit}
          onReset={reset}
        />
      )}
    </div>
  );
}
