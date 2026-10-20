import { NextResponse } from "next/server";
import { requireCap } from "@/lib/actions/_session";
import { renderPmFormOverlay, archivePmPrintPdf } from "@/lib/pm-form-render";

export const runtime = "nodejs";

/** สตรีม PDF ใบบันทึกผล PM ที่พิมพ์แบบวางค่าทับแม่แบบจริง — คืน 404 ถ้ายังไม่ได้ตั้งค่าแม่แบบ
 *  (มิเรอร์ /api/kpi/[metricKey]/overlay-pdf ทุกประการ) เก็บสำเนาทุกครั้งที่พิมพ์สำเร็จ */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  let email: string | null = null;
  try {
    email = (await requireCap("pm:view")).email;
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const { id } = await params;
  const scheduleId = Number(id);
  if (!Number.isInteger(scheduleId)) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  let bytes: Awaited<ReturnType<typeof renderPmFormOverlay>>;
  try {
    bytes = await renderPmFormOverlay(scheduleId, email);
  } catch {
    // ป้องกัน error จาก Storage/font หลุดออกไปเป็น 500 stack trace ดิบ (เหมือน KPI route)
    return NextResponse.json({ error: "สร้าง PDF ไม่สำเร็จ" }, { status: 500 });
  }
  if (!bytes) return NextResponse.json({ error: "no template configured" }, { status: 404 });

  try {
    await archivePmPrintPdf(scheduleId, bytes, email);
  } catch {
    // เก็บสำเนาไม่สำเร็จไม่ควรบล็อกไม่ให้ผู้ใช้ได้ไฟล์ PDF ที่ render สำเร็จแล้วในมือ
  }

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="PM-${scheduleId}.pdf"`,
    },
  });
}
