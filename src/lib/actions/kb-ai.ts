"use server";

import { requireCap } from "./_session";
import { geminiGenerate } from "@/lib/gemini";
import { buildGroundedKbPrompt } from "@/lib/kb-ai-prompt";

export type KbAiDraftInput = {
  /** ผู้ใช้กรอก เช่น "กระดาษติด", "error E-04" */
  topic: string;
  fileMimeType: string;
  /** base64 ไม่มี "data:...;base64," นำหน้า */
  fileBase64: string;
};

export type KbAiDraftResult =
  | { success: true; draft: { title: string; summary: string; contentMd: string; grounded: boolean; groundingNote: string | null } }
  | { success: false; error: string };

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 15 * 1024 * 1024;

/**
 * สร้างร่างบทความ KB จากคู่มืออุปกรณ์ที่แนบมา — ผลลัพธ์เป็นแค่ "ร่าง" ไปโผล่ในฟอร์มเขียนบทความ
 * ให้คนตรวจ/แก้/กดบันทึกเองเสมอ ไม่มีการเขียนลง DB จากฟังก์ชันนี้เลย (ดู kb-ai-prompt.ts
 * สำหรับกติกาที่บังคับให้ AI อ้างอิงจากเอกสารเท่านั้น ห้ามเดาขั้นตอนแก้ฮาร์ดแวร์เอง)
 */
export async function generateKbDraftFromDoc(input: KbAiDraftInput): Promise<KbAiDraftResult> {
  await requireCap("kb:create"); // สิทธิ์เดียวกับเขียนบทความ — สร้างร่างเป็นสิทธิ์ย่อยของสิทธิ์นี้

  if (!process.env.GEMINI_API_KEY) return { success: false, error: "ยังไม่ได้ตั้งค่า Gemini API" };

  const topic = input.topic.trim();
  if (!topic) return { success: false, error: "กรุณากรอกหัวข้อ/อาการ" };

  if (!ALLOWED_MIME.has(input.fileMimeType)) {
    return { success: false, error: "รองรับเฉพาะไฟล์ PDF หรือรูปภาพ (JPG/PNG/WEBP)" };
  }

  // base64 ≈ 4/3 ของขนาดไฟล์จริง — cap ที่ 15MB (ต่ำกว่า inline data limit ของ Gemini ~20MB
  // และ bodySizeLimit ของ server actions 25mb ใน next.config อยู่แล้ว)
  const approxBytes = (input.fileBase64.length * 3) / 4;
  if (approxBytes > MAX_FILE_BYTES) return { success: false, error: "ไฟล์ใหญ่เกิน 15MB กรุณาบีบอัดหรือแยกไฟล์" };

  const { systemInstruction, contents, generationConfig } = buildGroundedKbPrompt({
    topic, fileMimeType: input.fileMimeType, fileBase64: input.fileBase64,
  });

  const res = await geminiGenerate({ systemInstruction, contents, generationConfig });
  if (!res.ok) return { success: false, error: res.error ?? "เรียก AI ไม่สำเร็จ" };

  const text = res.parts?.find((p) => typeof p?.text === "string")?.text;
  if (!text) return { success: false, error: "AI ไม่ได้ตอบข้อมูลกลับมา" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { success: false, error: "AI ตอบรูปแบบไม่ถูกต้อง กรุณาลองใหม่" };
  }

  // parsed เป็น JSON ที่ไม่น่าเชื่อถือ ต้องตรวจรูปร่างเอง แม้จะส่ง responseSchema ไปแล้วก็ตาม
  const p = parsed as Record<string, unknown>;
  if (typeof p.title !== "string" || typeof p.contentMd !== "string") {
    return { success: false, error: "AI ตอบข้อมูลไม่ครบ กรุณาลองใหม่" };
  }

  return {
    success: true,
    draft: {
      title: p.title.slice(0, 200),
      summary: typeof p.summary === "string" ? p.summary.slice(0, 500) : "",
      contentMd: p.contentMd,
      grounded: p.grounded !== false,
      groundingNote: typeof p.groundingNote === "string" ? p.groundingNote : null,
    },
  };
}
