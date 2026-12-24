import "server-only";
import sharp from "sharp";
import { sanitizeReading, type PhotoReading } from "./vision.pure";

/**
 * อ่านรูปถ่ายการเบิก Tablet ด้วย Claude (Messages API ตรง ไม่ใช้ SDK — เหมือน Gemini/FCM ของระบบ)
 * ผลลัพธ์เป็นแค่ "ข้อมูลเสนอ" ให้คนตรวจแล้วกดยืนยันเองเสมอ ไม่มีการเขียน DB จากไฟล์นี้
 */
const ENDPOINT = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-5-5";
const TOOL = "report_checkout_photo";

export function isTabletVisionConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/** ย่อให้ด้านยาวไม่เกิน 2000px (ป้ายเลขเล็ก ต้องไม่ย่อมากเกินไป) แปลงเป็น JPEG · เคารพ EXIF */
export async function prepareVisionImage(buf: Buffer): Promise<string> {
  const out = await sharp(buf).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return out.toString("base64");
}

const SYSTEM = `คุณช่วยอ่านรูปถ่ายอุปกรณ์ Tablet ที่เตรียมเบิกให้บริษัทภายนอก ตอบด้วยการเรียกเครื่องมือ ${TOOL} เท่านั้น
กติกา:
- tabletNumbers: เลขบนป้ายสีขาวที่ติดมุมเคส Tablet ทุกเครื่องที่เห็นในทุกรูป (ตัวเลข 1-2 หลัก เช่น 02, 11, 30) ห้ามเดา ห้ามนำเลขอื่นมาปนเช่นเลขบนเครื่องสแกนบาร์โค้ดหรือบนสายชาร์จ
- ป้ายที่เห็นแต่อ่านเลขไม่ออกหรือถูกบัง ให้นับใน unreadable ห้ามเดาเลข
- papers: กระดาษที่เขียนด้วยมือ/พิมพ์วางไว้ แต่ละแผ่นแยกเป็นหนึ่งรายการ ใส่ข้อความตามที่อ่านได้ใน text และจำนวนเครื่องที่ระบุในกระดาษใน declaredCount (ไม่ระบุ = null)
- company: ชื่อบริษัท/หน่วยงานที่เบิก จากกระดาษ (ตัดเลขชุด เช่น (1/4) ออก) ไม่มี = null
- dateText: วันที่บนกระดาษตามที่เขียน เช่น 12/12/69 ไม่มี = null
- notes: ข้อสังเกตสั้นๆ เช่น ภาพเบลอ/ป้ายบางอันถูกบัง (ไม่มี = null)`;

const SCHEMA = {
  type: "object",
  properties: {
    company: { type: ["string", "null"] },
    dateText: { type: ["string", "null"] },
    papers: { type: "array", items: { type: "object", properties: { text: { type: "string" }, declaredCount: { type: ["integer", "null"] } }, required: ["text", "declaredCount"] } },
    tabletNumbers: { type: "array", items: { type: "string" } },
    unreadable: { type: "integer" },
    notes: { type: ["string", "null"] },
  },
  required: ["company", "dateText", "papers", "tabletNumbers", "unreadable", "notes"],
};

export async function readCheckoutPhotos(imagesBase64Jpeg: string[]): Promise<{ ok: true; reading: PhotoReading } | { ok: false; error: string }> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return { ok: false, error: "ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY" };
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(55_000),
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM,
        tools: [{ name: TOOL, description: "ส่งผลที่อ่านได้จากรูปถ่ายการเบิก Tablet", input_schema: SCHEMA }],
        // โมเดลรุ่นนี้ไม่รองรับ tool_choice แบบบังคับ (type "tool"/"any") — ใช้ auto แล้วให้ SYSTEM สั่งให้เรียกเครื่องมือ
        tool_choice: { type: "auto" },
        messages: [{
          role: "user",
          content: [
            ...imagesBase64Jpeg.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
            { type: "text", text: `รูปทั้งหมดนี้เป็นการเบิกชุดเดียวกัน (${imagesBase64Jpeg.length} รูป) อ่านเลขป้ายทุกเครื่องและข้อมูลบนกระดาษ` },
          ],
        }],
      }),
    });
    const j = (await res.json().catch(() => null)) as { content?: { type: string; input?: unknown }[]; error?: { message?: string } } | null;
    if (!res.ok) return { ok: false, error: res.status === 429 ? "ใช้งาน AI ถี่เกินไป กรุณาลองใหม่อีกครั้ง" : `เรียก AI ไม่สำเร็จ (${j?.error?.message ?? `HTTP ${res.status}`})` };
    const block = j?.content?.find((c) => c.type === "tool_use");
    if (!block) return { ok: false, error: "AI ไม่ได้ตอบข้อมูลกลับมา กรุณาลองใหม่" };
    return { ok: true, reading: sanitizeReading(block.input) };
  } catch (e) {
    const err = e as Error;
    return { ok: false, error: err.name === "TimeoutError" ? "AI ตอบช้าเกินไป กรุณาลองใหม่" : `เรียก AI ไม่สำเร็จ: ${err.message}` };
  }
}
