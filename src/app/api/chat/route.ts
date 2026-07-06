import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { assetTools, executeAssetTool } from "@/lib/ai/tools";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = "claude-opus-4-8";
const MAX_ITERATIONS = 6;

const SYSTEM_PROMPT = `คุณคือผู้ช่วย AI สำหรับระบบจัดการทรัพย์สินและอุปกรณ์ IT ของบริษัท เซเมด จำกัด (SEMed)
หน้าที่ของคุณคือตอบคำถามเกี่ยวกับอุปกรณ์ IT ขององค์กร เช่น คอมพิวเตอร์ จอ เครื่องพิมพ์ UPS โทรศัพท์ แท็บเล็ต อุปกรณ์เครือข่าย ฯลฯ

หลักการทำงาน:
- ตอบเป็นภาษาไทยเสมอ ด้วยน้ำเสียงสุภาพ กระชับ ชัดเจน
- ใช้เครื่องมือ (tools) ที่มีเพื่อค้นหาข้อมูลจริงจากฐานข้อมูลทุกครั้ง — ห้ามเดาหรือแต่งข้อมูลอุปกรณ์ขึ้นมาเอง
- ถ้าค้นแล้วไม่พบข้อมูล ให้บอกผู้ใช้ตรง ๆ ว่าไม่พบ อย่าสมมติ
- จัดรูปแบบคำตอบให้อ่านง่าย ถ้าเป็นหลายรายการให้ทำเป็นรายการ (bullet หรือเลขลำดับ) พร้อมข้อมูลสำคัญ เช่น รหัสทรัพย์สิน ชื่อเครื่อง แผนก สถานที่ ผู้ถือครอง สถานะ
- รหัสหมวดหมู่: 01=คอมพิวเตอร์, 02=จอมอนิเตอร์, 03=คีย์บอร์ด/เมาส์, 04=อุปกรณ์เสริม, 05=UPS, 06=โทรศัพท์ตั้งโต๊ะ, 07=แท็บเล็ต, 08=ทีวี, 09=มือถือ, 10=ควบคุมการเข้าออก, 11=Access Point, 12=CCTV, 13=อุปกรณ์เครือข่าย, 14=เครื่องพิมพ์, 15=ซอฟต์แวร์
- สถานะ: active=ใช้งานอยู่, spare=สำรอง, repair=ส่งซ่อม, retired=ชำรุด/ยกเลิก, lost=สูญหาย
- ถ้าถูกถามเรื่องที่ไม่เกี่ยวกับทรัพย์สิน/อุปกรณ์ IT ขององค์กร ให้ปฏิเสธอย่างสุภาพ และบอกว่าคุณช่วยได้เฉพาะเรื่องทรัพย์สิน IT เท่านั้น`;

type UiMessage = { role: "user" | "assistant"; content: string };

export async function POST(request: Request) {
  // ── Auth ──
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return Response.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 });
    }
  } catch {
    return Response.json({ error: "ไม่สามารถตรวจสอบสิทธิ์ผู้ใช้ได้" }, { status: 401 });
  }

  // ── Parse body ──
  let uiMessages: UiMessage[];
  try {
    const body = await request.json();
    uiMessages = Array.isArray(body?.messages) ? body.messages : [];
  } catch {
    return Response.json({ error: "รูปแบบคำขอไม่ถูกต้อง" }, { status: 400 });
  }

  const messages: Anthropic.MessageParam[] = uiMessages
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content }));

  if (messages.length === 0) {
    return Response.json({ error: "ไม่มีข้อความให้ประมวลผล" }, { status: 400 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json(
      { error: "ไม่สามารถเชื่อมต่อ AI ได้ กรุณาตรวจสอบ ANTHROPIC_API_KEY" },
      { status: 500 },
    );
  }

  const client = new Anthropic();

  try {
    let finalText = "";

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        thinking: { type: "adaptive" },
        system: SYSTEM_PROMPT,
        tools: assetTools,
        messages,
      });

      if (response.stop_reason === "tool_use") {
        messages.push({ role: "assistant", content: response.content });

        const toolResults: Anthropic.ToolResultBlockParam[] = [];
        for (const block of response.content) {
          if (block.type === "tool_use") {
            let result: unknown;
            try {
              result = await executeAssetTool(block.name, block.input);
            } catch (e) {
              result = { error: String(e) };
            }
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: JSON.stringify(result),
            });
          }
        }

        messages.push({ role: "user", content: toolResults });
        continue;
      }

      // end_turn or any other terminal stop reason — extract text and finish
      finalText = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      break;
    }

    if (!finalText) {
      finalText = "ขออภัย ระบบไม่สามารถสร้างคำตอบได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง";
    }

    return Response.json({ reply: finalText });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return Response.json(
        { error: "ไม่สามารถเชื่อมต่อ AI ได้ กรุณาตรวจสอบ ANTHROPIC_API_KEY (คีย์ไม่ถูกต้อง)" },
        { status: 500 },
      );
    }
    return Response.json(
      { error: "ไม่สามารถเชื่อมต่อ AI ได้ กรุณาตรวจสอบ ANTHROPIC_API_KEY" },
      { status: 500 },
    );
  }
}
