import { cn } from "@/lib/utils";
import { ACCENT } from "./shared";

/**
 * ป้ายบอกประเภทคำร้อง (HIS/CRM) — **ไม่แสดงให้ it_support** ตามที่ตกลงกับผู้ใช้ (2569-09-05 grilling)
 * เพราะ IT คืองานส่วนใหญ่บนบอร์ดอยู่แล้ว ป้ายมีประโยชน์เฉพาะตอนแยก non-IT ออกมาให้เห็นชัด ไม่ใช่ทุกใบ
 *
 * สีมาจาก RequestStream.accent (ตั้งได้ที่ /settings/request-streams ใช้ ACCENT map เดียวกับ
 * สถานะคำร้อง) — ไม่ hardcode สีเอง กันชนกับสีความเร่งด่วน/สถานะที่อยู่บนการ์ดเดียวกันแล้ว
 */
export function StreamBadge({ code, accent }: { code: string; accent: string }) {
  if (code === "it_support") return null;
  const a = ACCENT[accent] ?? ACCENT.neutral;
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-2xs font-bold uppercase tracking-wide", a.tint, a.text)}>
      {code}
    </span>
  );
}
