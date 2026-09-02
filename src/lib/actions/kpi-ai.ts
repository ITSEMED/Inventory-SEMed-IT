"use server";

import { requireCap } from "./_session";
import { geminiGenerate } from "@/lib/gemini";
import { buildKpiNoteDraftPrompt, type KpiNoteDraftContext } from "@/lib/kpi-ai-prompt";

export type KpiNoteDraftResult =
  | { success: true; draft: { reasonNotMet: string; rootCause: string; correctiveAction: string } }
  | { success: false; error: string };

/**
 * ร่างข้อความ "สาเหตุ/การวิเคราะห์/การแก้ไข" ของงวด KPI ด้วย Gemini — คืนแค่ "ร่าง" ให้ไปเติมในฟอร์ม
 * เขียนคำอธิบาย ผู้ใช้ต้องตรวจ/แก้/กดบันทึกเองเสมอ ไม่มีการเขียนลง DB จากฟังก์ชันนี้เลย
 * (ดู kpi-ai-prompt.ts สำหรับกติกาที่บังคับ AI ห้ามเดาสาเหตุที่ไม่มีมูลจากตัวเลข)
 */
export async function generateKpiNoteDraft(ctx: KpiNoteDraftContext): Promise<KpiNoteDraftResult> {
  await requireCap("kpi:write"); // สิทธิ์เดียวกับกรอกผล KPI — ร่างข้อความเป็นสิทธิ์ย่อยของสิทธิ์นี้

  if (!process.env.GEMINI_API_KEY) return { success: false, error: "ยังไม่ได้ตั้งค่า Gemini API" };

  const { systemInstruction, contents, generationConfig } = buildKpiNoteDraftPrompt(ctx);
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

  const p = parsed as Record<string, unknown>;
  if (typeof p.reasonNotMet !== "string" || typeof p.rootCause !== "string" || typeof p.correctiveAction !== "string") {
    return { success: false, error: "AI ตอบข้อมูลไม่ครบ กรุณาลองใหม่" };
  }

  return {
    success: true,
    draft: {
      reasonNotMet: p.reasonNotMet.slice(0, 1000),
      rootCause: p.rootCause.slice(0, 1000),
      correctiveAction: p.correctiveAction.slice(0, 1000),
    },
  };
}

/** ปุ่ม "ร่างด้วย AI" ควรโผล่ไหม — ไม่มี GEMINI_API_KEY = ปุ่มไม่โผล่เลย ไม่ใช่กดแล้ว error */
export async function isKpiAiEnabled(): Promise<boolean> {
  return Boolean(process.env.GEMINI_API_KEY);
}
