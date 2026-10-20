import { NextResponse } from "next/server";
import { requireCap } from "@/lib/actions/_session";
import { renderKpiFormOverlay, archiveKpiPrintPdf } from "@/lib/kpi-form-render";

export const runtime = "nodejs";

/** สตรีม PDF ใบ KPI ที่พิมพ์แบบวางค่าทับแม่แบบ FM-MR-16-1 จริง — คืน 404 ถ้ายังไม่ได้ตั้งค่าแม่แบบ
 *  (หน้า /kpi/[metricKey] fallback ไปเสนอ Excel export แทนเมื่อเจอ 404) เก็บสำเนาทุกครั้งที่พิมพ์สำเร็จ */
export async function GET(req: Request, { params }: { params: Promise<{ metricKey: string }> }) {
  let email: string | null = null;
  try {
    email = (await requireCap("kpi:view")).email;
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const { metricKey } = await params;
  const url = new URL(req.url);
  const year = Number(url.searchParams.get("year"));
  if (!Number.isInteger(year)) return NextResponse.json({ error: "invalid year" }, { status: 400 });

  let bytes: Awaited<ReturnType<typeof renderKpiFormOverlay>>;
  try {
    bytes = await renderKpiFormOverlay(metricKey, year);
  } catch {
    // เดิมไม่มี try/catch ตรงนี้เลย — error จาก Storage/font (ไม่ใช่แค่ "ยังไม่ได้ตั้งค่าแม่แบบ" ที่
    // คืน null ปกติด้านล่าง) จะหลุดออกไปเป็น 500 stack trace ดิบในแท็บใหม่ที่ผู้ใช้เห็นตรงๆ
    return NextResponse.json({ error: "สร้าง PDF ไม่สำเร็จ ลองส่งออก Excel แทน" }, { status: 500 });
  }
  if (!bytes) return NextResponse.json({ error: "no template configured" }, { status: 404 });

  try {
    await archiveKpiPrintPdf(metricKey, year, bytes, email);
  } catch {
    // เก็บสำเนาไม่สำเร็จไม่ควรบล็อกไม่ให้ผู้ใช้ได้ไฟล์ PDF ที่ render สำเร็จแล้วในมือ — ปล่อยผ่านไปส่ง
    // ไฟล์ตามปกติ (แค่ไม่มีประวัติการพิมพ์ครั้งนี้ในตาราง ซึ่งเป็นผลข้างเคียงที่ยอมรับได้)
  }

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="FM-MR-16-1 ${metricKey} ${year + 543}.pdf"`,
    },
  });
}
