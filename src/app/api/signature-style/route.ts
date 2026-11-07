import { getSignatureStyle } from "@/lib/signature-style-read";

/**
 * ค่าการปรับเส้นลายเซ็น (ความเนียน + เส้นหนาบาง) ให้กล่องเซ็นทุกจุดใช้ — รวมฟอร์มสาธารณะที่ไม่มี session
 * จึงอยู่ใน allowlist ของ src/proxy.ts · อ่านอย่างเดียว ค่าไม่ใช่ความลับ (สองค่าเท่านั้น)
 * ไม่ cache: แอดมินแก้ค่าแล้วกล่องเซ็นที่เปิดหน้าใหม่ต้องได้ค่าใหม่ทันที
 */
export async function GET() {
  const style = await getSignatureStyle();
  return Response.json(style, { headers: { "Cache-Control": "no-store" } });
}
