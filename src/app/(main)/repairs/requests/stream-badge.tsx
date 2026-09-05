import { cn } from "@/lib/utils";
import { ACCENT } from "./shared";

/** stream ของ IT คืองานส่วนใหญ่บนบอร์ด = ค่าเริ่มต้นที่ไม่ต้องติดป้าย — ป้ายมีค่าเฉพาะตอนแยก non-IT ออกมา */
const IT_SUPPORT_CODE = "it_support";

/**
 * **จุดสีของ stream ใช้แยก HIS ออกจาก CRM เท่านั้น ไม่ใช่ภาษาหลักของป้าย**
 *
 * เดิมป้าย stream ทาสีทั้งกรอบ/พื้น/ตัวอักษรด้วย ACCENT ตัวเดียวกับที่คอลัมน์สถานะและความเร่งด่วนใช้
 * (ดูคำเตือนเหนือ ACCENT ใน shared.ts) — บนการ์ดใบเดียวกันจึงมีสีฟ้าที่แปลว่า "ระบบ HIS" กับสีฟ้าที่
 * แปลว่า "ส่งซ่อมอยู่" พร้อมกัน ตอนนี้ป้ายใช้ **พื้นเทากลาง + ตัวอักษรหนา** เป็นภาษาหลัก (แยกด้วยรูปทรง)
 * แล้วเหลือ accent ไว้แค่จุดกลม 6px ซึ่งเล็กพอที่จะไม่แย่งความหมายกับสีสถานะที่ทาเป็นพื้นที่ใหญ่
 */
const dotOf = (accent: string) => (ACCENT[accent] ?? ACCENT.neutral).dot;

/**
 * ป้ายบอกประเภทคำร้อง (HIS/CRM) — **ไม่แสดงให้ it_support** ตามที่ตกลงกับผู้ใช้ (2569-09-05 grilling)
 *
 * ใช้กับที่ที่มีบรรทัดเดียวให้วาง (แถวในโหมดรายการ, หัวเรื่องหน้ารายละเอียด, คิวมอบหมายงาน)
 * — บนการ์ดคัมบังใช้ <StreamStrip> แทน เพราะมีพื้นที่หัวการ์ดเต็มความกว้างให้ใช้
 *
 * โชว์ `code` ย่อเพราะช่องในตารางแคบ แต่แนบชื่อเต็มที่แอดมินตั้งเองไว้ใน title/aria-label เสมอ
 * (เดิมชื่อที่ตั้งที่ /settings/request-streams ไม่เคยโผล่ในโหมดตารางเลย)
 */
export function StreamBadge({ code, name, accent }: { code: string; name?: string; accent: string }) {
  if (code === IT_SUPPORT_CODE) return null;
  const full = name ?? code;
  return (
    <span title={full} aria-label={`ประเภทคำร้อง: ${full}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-muted px-1.5 py-0.5 text-2xs font-bold uppercase tracking-wide text-foreground">
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotOf(accent))} />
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
  return (
    <div className="flex items-center gap-1.5 border-b border-border-strong bg-muted px-3 py-1">
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotOf(accent))} aria-hidden="true" />
      <span className="truncate text-2xs font-bold tracking-wide text-foreground">{name}</span>
    </div>
  );
}

/** สีตัวอักษรของ "เลขที่ใบ" ตามประเภทคำร้อง
 *  IT คงเขียว primary เหมือนเดิม · non-IT ใช้สีตัวอักษรปกติ (ไม่ใช่สีของ stream) เพราะเลขที่ใบขึ้นต้นด้วย
 *  HIS-/CRM- อยู่แล้ว จึงบอกหมวดได้ด้วยตัวมันเอง ไม่ต้องยืมเฉดสีที่สถานะจองไว้มาใช้ซ้ำ */
export function streamNumberTone(code: string) {
  return code === IT_SUPPORT_CODE ? "text-primary" : "text-foreground";
}
