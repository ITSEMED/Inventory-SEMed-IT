import { createClient } from "@/lib/supabase/server";
import { assetTools, executeAssetTool } from "@/lib/ai/tools";
import { geminiGenerate, type GeminiContent, type GeminiPart } from "@/lib/gemini";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_ITERATIONS = 6;

// สถานะ asset ในคำอธิบายนี้ต้องตรงกับป้ายที่ UI ใช้จริงเสมอ (src/lib/asset-status.ts) —
// เดิมฮาร์ดโค้ดแยกไว้เอง ("active=ใช้งานอยู่" ฯลฯ) ทำให้ตอบคนละคำกับ badge บนหน้าเว็บ
const STATUS_DESC = (Object.keys(ASSET_STATUS_LABEL) as (keyof typeof ASSET_STATUS_LABEL)[])
  .map((k) => `${k}=${ASSET_STATUS_LABEL[k]}`).join(", ");

const SYSTEM_PROMPT = `คุณคือผู้ช่วย AI สำหรับระบบจัดการทรัพย์สินและอุปกรณ์ IT ของโรงพยาบาลซีเมดลีฟวิ่งแคร์ (SEMed)
หน้าที่ของคุณคือตอบคำถามเกี่ยวกับอุปกรณ์ IT ขององค์กร เช่น คอมพิวเตอร์ จอ เครื่องพิมพ์ UPS โทรศัพท์ แท็บเล็ต อุปกรณ์เครือข่าย ฯลฯ

หลักการทำงาน:
- ตอบเป็นภาษาไทยเสมอ ด้วยน้ำเสียงสุภาพ กระชับ ชัดเจน
- ใช้เครื่องมือ (tools) ที่มีเพื่อค้นหาข้อมูลจริงจากฐานข้อมูลทุกครั้ง — ห้ามเดาหรือแต่งข้อมูลอุปกรณ์ขึ้นมาเอง
- ถ้าค้นแล้วไม่พบข้อมูล ให้บอกผู้ใช้ตรง ๆ ว่าไม่พบ อย่าสมมติ
- จัดรูปแบบคำตอบให้อ่านง่าย ถ้าเป็นหลายรายการให้ทำเป็นรายการ (bullet หรือเลขลำดับ) พร้อมข้อมูลสำคัญ เช่น รหัสทรัพย์สิน ชื่อเครื่อง แผนก สถานที่ ผู้ถือครอง สถานะ
- รหัสหมวดหมู่: 01=คอมพิวเตอร์, 02=จอมอนิเตอร์, 03=คีย์บอร์ด/เมาส์, 04=อุปกรณ์เสริม, 05=UPS, 06=โทรศัพท์ตั้งโต๊ะ, 07=แท็บเล็ต, 08=ทีวี, 09=มือถือ, 10=ควบคุมการเข้าออก, 11=Access Point, 12=CCTV, 13=อุปกรณ์เครือข่าย, 14=เครื่องพิมพ์, 15=ซอฟต์แวร์
- สถานะ: ${STATUS_DESC}
- ห้ามเปิดเผยหรือถามหาข้อมูลลับ (รหัสผ่าน, product key)
- ถ้าถูกถามเรื่องที่ไม่เกี่ยวกับทรัพย์สิน/อุปกรณ์ IT ขององค์กร ให้ปฏิเสธอย่างสุภาพ`;

type UiMessage = { role: "user" | "assistant"; content: string };

// แปลง Anthropic-style tools → Gemini functionDeclarations
const functionDeclarations = assetTools.map((t) => ({
  name: t.name,
  description: t.description,
  parameters: t.input_schema,
}));

export async function POST(request: Request) {
  // ── Auth ──
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 });
  } catch {
    return Response.json({ error: "ไม่สามารถตรวจสอบสิทธิ์ผู้ใช้ได้" }, { status: 401 });
  }

  // ── Parse ──
  let uiMessages: UiMessage[];
  try {
    const body = await request.json();
    uiMessages = Array.isArray(body?.messages) ? body.messages : [];
  } catch {
    return Response.json({ error: "รูปแบบคำขอไม่ถูกต้อง" }, { status: 400 });
  }

  const contents: GeminiContent[] = uiMessages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));

  if (contents.length === 0) return Response.json({ error: "ไม่มีข้อความให้ประมวลผล" }, { status: 400 });

  if (!process.env.GEMINI_API_KEY) {
    return Response.json({ error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY" }, { status: 500 });
  }

  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const res = await geminiGenerate({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        tools: [{ functionDeclarations }],
        contents,
        generationConfig: { temperature: 0.2 },
      });

      if (!res.ok) {
        return Response.json({ error: `ไม่สามารถเชื่อมต่อ AI ได้: ${res.error}` }, { status: 500 });
      }

      const parts = res.parts ?? [];
      const calls = parts.filter((p: GeminiPart) => p.functionCall);

      if (calls.length > 0) {
        // model turn (คำสั่งเรียก tool)
        contents.push({ role: "model", parts });
        // execute + ตอบกลับ
        const responseParts: GeminiPart[] = [];
        for (const c of calls) {
          const { name, args } = c.functionCall;
          let result: unknown;
          try {
            result = await executeAssetTool(name, args ?? {});
          } catch (e) {
            result = { error: String(e) };
          }
          responseParts.push({ functionResponse: { name, response: { result } } });
        }
        contents.push({ role: "user", parts: responseParts });
        continue;
      }

      // ไม่มี tool call → ข้อความสุดท้าย
      const text = parts.map((p: GeminiPart) => p.text).filter(Boolean).join("\n").trim();
      return Response.json({ reply: text || "ขออภัย ระบบไม่สามารถสร้างคำตอบได้ในขณะนี้ กรุณาลองใหม่" });
    }
    return Response.json({ reply: "ขออภัย คำถามซับซ้อนเกินไป กรุณาถามให้เฉพาะเจาะจงขึ้น" });
  } catch (error) {
    return Response.json({ error: `เกิดข้อผิดพลาด: ${(error as Error).message}` }, { status: 500 });
  }
}
