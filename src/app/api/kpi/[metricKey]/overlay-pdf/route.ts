import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/actions/_session";
import { renderKpiFormOverlay } from "@/lib/kpi-form-render";

export const runtime = "nodejs";

/** สตรีม PDF ใบ KPI ที่พิมพ์แบบวางค่าทับแม่แบบ FM-MR-16-1 จริง — คืน 404 ถ้ายังไม่ได้ตั้งค่าแม่แบบ
 *  (หน้า /kpi/[metricKey] fallback ไปเสนอ Excel export แทนเมื่อเจอ 404) */
export async function GET(req: Request, { params }: { params: Promise<{ metricKey: string }> }) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const { metricKey } = await params;
  const url = new URL(req.url);
  const year = Number(url.searchParams.get("year"));
  if (!Number.isInteger(year)) return NextResponse.json({ error: "invalid year" }, { status: 400 });

  const bytes = await renderKpiFormOverlay(metricKey, year);
  if (!bytes) return NextResponse.json({ error: "no template configured" }, { status: 404 });

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="FM-MR-16-1 ${metricKey} ${year + 543}.pdf"`,
    },
  });
}
