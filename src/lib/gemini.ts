import "server-only";

/**
 * Minimal Google Gemini REST client (no SDK) with free-tier model fallback.
 * Supports function-calling — pass `tools` + multi-turn `contents`.
 */
const MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash-lite"];
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** ตั้งค่า Gemini ไว้แล้วหรือยัง — ใช้ตัดสินว่าปุ่มที่พึ่ง AI ควรโผล่ไหม (ไม่มีคีย์ = ปุ่มไม่โผล่เลย
 * ไม่ใช่กดแล้ว error) อยู่ไฟล์นี้ไม่ใช่ actions/kpi-ai.ts เพราะทุก export ในไฟล์ `"use server"`
 * กลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ และค่านี้ไม่มี guard ของตัวเอง */
export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type GeminiPart = any;
export type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

export async function geminiGenerate(body: {
  systemInstruction?: { parts: { text: string }[] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools?: any[];
  contents: GeminiContent[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  generationConfig?: any;
}): Promise<{ ok: boolean; parts?: GeminiPart[]; error?: string; status?: number }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return { ok: false, error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY" };

  let lastErr = "", lastStatus = 0;
  for (const model of MODELS) {
    try {
      const r = await fetch(`${ENDPOINT}/${model}:generateContent?key=${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (r.ok) return { ok: true, parts: j.candidates?.[0]?.content?.parts ?? [] };
      lastErr = j.error?.message ?? `HTTP ${r.status}`;
      lastStatus = r.status;
      // quota (429) / model-not-found (404) / overload (500,503) → try next model; else stop
      if (![429, 404, 500, 503].includes(r.status)) break;
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  return { ok: false, error: lastErr || "เรียก Gemini ไม่สำเร็จ", status: lastStatus };
}
