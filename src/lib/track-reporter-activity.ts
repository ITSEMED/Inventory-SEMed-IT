import "server-only";
import { getTicketConfig } from "@/lib/ticket-config";
import { postDiscord } from "@/lib/notify";

/**
 * แจ้งทีมเมื่อ "ผู้แจ้ง" ลงมือทำอะไรจากหน้าติดตามสาธารณะ (ยืนยันว่าใช้งานได้ / พิมพ์ตอบกลับ)
 *
 * ถ้าไม่มีช่องทางแจ้งกลับ ฟีเจอร์ตอบกลับจะกลายเป็นกล่องข้อความที่ไม่มีใครเปิดอ่าน — ทีมนี้ใช้ Discord
 * จริง จึงยิงเข้าช่องเดิม (สวิตช์เดียวกับคำร้องใหม่ที่ /settings/ticket-system) ส่วนป้ายบนกระดานและ
 * หมวดกระดิ่งเป็นอีก 2 ทางที่ทำแยกไว้
 *
 * ⚠️ ห้ามใส่ trackToken/ลิงก์ติดตามลงข้อความ Discord — รหัสนั้นเปิดดูชื่อ/เบอร์/รูปของผู้แจ้งได้
 * (เหตุผลเดียวกับที่ api/report-issue/route.ts เขียนกำกับไว้)
 */
export async function notifyReporterActivity(input: {
  requestId: number;
  requestNo: string;
  kind: "confirm" | "reply";
  assignedToEmail: string | null;
  /** ข้อความที่ผู้แจ้งพิมพ์ (เฉพาะ kind="reply") */
  body?: string;
  /** stream.code ของคำร้อง (it_support/his/crm/...) — ใช้เลือกห้อง Discord ต่อทีมถ้าตั้งไว้ */
  streamCode?: string;
}): Promise<void> {
  try {
    const cfg = await getTicketConfig();
    if (!cfg.discordEnabled) return;
    const who = input.assignedToEmail ? `\n🙋 ผู้รับผิดชอบ: ${input.assignedToEmail}` : "\n🙋 ยังไม่มอบหมาย";
    const content = input.kind === "confirm"
      ? `✅ **ผู้แจ้งยืนยันว่าใช้งานได้แล้ว** ${input.requestNo}\nรอเจ้าหน้าที่กดปิดงาน${who}`
      : `💬 **ผู้แจ้งตอบกลับ** ${input.requestNo}\n📝 ${(input.body ?? "").slice(0, 300)}${who}`;
    await postDiscord({ content }, input.streamCode);
  } catch {
    // แจ้งเตือนพังต้องไม่ทำให้การกดยืนยัน/ตอบกลับของผู้แจ้งล้มเหลวตาม
  }
}
