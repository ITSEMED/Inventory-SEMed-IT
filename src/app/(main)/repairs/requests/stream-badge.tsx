import { cn } from "@/lib/utils";
import { ACCENT } from "./shared";

/** stream ของ IT คืองานส่วนใหญ่บนบอร์ด = ค่าเริ่มต้นที่ไม่ต้องติดป้าย — ป้ายมีค่าเฉพาะตอนแยก non-IT ออกมา */
const IT_SUPPORT_CODE = "it_support";

const toneOf = (accent: string) => ACCENT[accent] ?? ACCENT.neutral;

/**
 * ป้ายบอกประเภทคำร้อง (HIS/CRM) — **ไม่แสดงให้ it_support** ตามที่ตกลงกับผู้ใช้ (2569-09-05 grilling)
 *
 * สีมาจาก RequestStream.accent (ตั้งได้ที่ /settings/request-streams ใช้ ACCENT map เดียวกับ
 * สถานะคำร้อง) — ไม่ hardcode สีเอง กันชนกับสีความเร่งด่วน/สถานะที่อยู่บนการ์ดเดียวกันแล้ว
 *
 * ใช้กับที่ที่มีบรรทัดเดียวให้วาง (แถวในโหมดรายการ, หัวเรื่องหน้ารายละเอียด, คิวมอบหมายงาน)
 * — บนการ์ดคัมบังใช้ <StreamStrip> แทน เพราะมีพื้นที่หัวการ์ดเต็มความกว้างให้ใช้
 */
export function StreamBadge({ code, accent }: { code: string; accent: string }) {
  if (code === IT_SUPPORT_CODE) return null;
  const a = toneOf(accent);
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-2xs font-bold uppercase tracking-wide", a.tint, a.text)}>
      {code}
    </span>
  );
}

/**
 * แถบหัวการ์ดคัมบังบอกประเภทคำร้อง — เต็มความกว้างชิดขอบการ์ด (ผ่าน prop topBanner ของ <KanbanCard>)
 *
 * ทำไมต้องเป็นแถบ ไม่ใช่ป้ายเล็กในแถวหัวการ์ดเหมือนเดิม (ผู้ใช้ทัก 2569-09-05 ว่า "มองยาก"):
 *  1. แถวหัวการ์ดมีของแย่งพื้นที่อยู่แล้ว (เลขที่ใบ + ความเร่งด่วน + สถานะ + ลูกศร) ป้ายที่ 5 ทำให้
 *     เลขที่ใบถูกบีบจนแตก 3 บรรทัดและป้ายความเร่งด่วนโดนตัดขาดที่ขอบการ์ด (บั๊กจริงที่เจอพร้อมกัน)
 *  2. ตากวาดคัมบังจะไล่ "ขอบบน+ขอบซ้าย" ของการ์ดเป็นหลัก — ขอบซ้ายถูกความเร่งด่วนจองไว้แล้ว
 *     (accentBar) หมวดงานจึงควรได้ขอบบนซึ่งเป็นคนละมิติกัน ไม่แย่งความหมายกัน
 *  3. โชว์ "ชื่อเต็ม" ของ stream ได้ (ระบบ HIS / ระบบ CRM) ไม่ใช่โค้ดย่อที่ต้องแปลในหัวเอง
 */
export function StreamStrip({ code, name, accent }: { code: string; name: string; accent: string }) {
  if (code === IT_SUPPORT_CODE) return null;
  const a = toneOf(accent);
  return (
    <div className={cn("flex items-center gap-1.5 border-b px-3 py-1", a.tint)}>
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", a.dot)} aria-hidden="true" />
      <span className={cn("truncate text-2xs font-bold tracking-wide", a.text)}>{name}</span>
    </div>
  );
}

/** สีตัวอักษรของ "เลขที่ใบ" ตามประเภทคำร้อง — IT คงเขียว primary เหมือนเดิม ที่เหลือใช้สีของ stream
 *  ให้เลขที่ใบเองก็บอกหมวดได้ (มีประโยชน์ในโหมดรายการที่ไม่มีแถบหัวการ์ด) */
export function streamNumberTone(code: string, accent: string) {
  return code === IT_SUPPORT_CODE ? "text-primary" : toneOf(accent).text;
}
