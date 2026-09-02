import "server-only";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { drawOverlayText, drawVerticalLine, embedOverlayFont, type OverlayPlacement } from "@/lib/pdf-overlay";
import { loadKpiYear, type KpiMetricYear } from "@/lib/kpi/load";
import { formatKpiValue } from "@/lib/kpi/compute";
import { DYNAMIC_SPLIT_FIELD_KEYS } from "@/lib/kpi-form-fields";
import type { KpiCadence } from "@/lib/kpi/definitions";

/**
 * พิมพ์ใบ KPI แบบวางค่าทับแม่แบบ FM-MR-16-1 จริง (แนว Crystal Reports เดียวกับ FM-IT-01/09/10)
 * ใบเดียวใช้ได้ทุก KPI — ไม่มีแม่แบบต่อข้อ เพราะกระดาษของทุก KPI หน้าตาเดียวกันเป๊ะ
 * คืน null ถ้ายังไม่ได้อัปโหลด/วางตำแหน่งช่องไว้ ให้ผู้เรียก fallback ไปใช้ Excel export แทน
 */
/**
 * เก็บสำเนา PDF ทุกครั้งที่พิมพ์ — ไม่ทับของเดิม (พิมพ์ซ้ำหลังแก้ตัวเลข = คนละฉบับ ต้องดูย้อนหลังได้ว่า
 * ฉบับที่ส่ง QMR ไปตอนนั้นหน้าตาเป็นยังไง) ล้มเหลวเงียบๆ ได้ — การเก็บสำเนาไม่ควรทำให้พิมพ์ไม่ได้เลย
 */
export async function archiveKpiPrintPdf(metricKey: string, year: number, bytes: Uint8Array, printedByEmail: string | null): Promise<void> {
  try {
    const metric = await prisma.kpiMetric.findUnique({ where: { key: metricKey }, select: { id: true } });
    if (!metric) return;
    const admin = createAdminClient();
    const path = `kpi-print-archives/${metricKey}/${year}/${Date.now()}.pdf`;
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, Buffer.from(bytes), { contentType: "application/pdf" });
    if (error) return;
    await prisma.kpiPrintArchive.create({ data: { metricId: metric.id, periodYear: year, filePath: path, printedByEmail } });
  } catch {
    // เก็บสำเนาไม่สำเร็จ — ไม่ throw กัน route ที่เรียกใช้ตอบ error ทั้งที่พิมพ์ได้จริง
  }
}

export async function renderKpiFormOverlay(metricKey: string, year: number): Promise<Uint8Array | null> {
  const template = await prisma.kpiFormTemplate.findFirst({ include: { fields: true } });
  if (!template || template.fields.length === 0) return null;

  const data = await loadKpiYear(year, { metricKey });
  const entry = data.metrics[0];
  if (!entry) return null;

  const admin = createAdminClient();
  const { data: file, error } = await admin.storage.from(MEDIA_BUCKET).download(template.pdfPath);
  if (error || !file) return null;

  const pdfDoc = await PDFDocument.load(await file.arrayBuffer());
  const font = await embedOverlayFont(pdfDoc);
  const page = pdfDoc.getPages()[0];
  const pageHeight = template.pageHeight;

  for (const f of template.fields) {
    if (f.rowCount > 1) {
      drawRepeatingRow(page, font, pageHeight, f, entry);
    } else if (f.fieldKey === "total_input_values") {
      drawDynamicSplitColumn(page, font, pageHeight, f, entry.metric.inputs, entry.summary.inputs);
    } else if (f.fieldKey === "total_kpi_value") {
      drawOverlayText(page, font, pageHeight, entry.summary.value == null ? "" : formatKpiValue(entry.summary.value, entry.metric.unit), f);
    } else {
      const text = resolveStaticFieldValue(f.fieldKey, entry.metric, year);
      drawOverlayText(page, font, pageHeight, text, f);
    }
  }

  return pdfDoc.save();
}

/** ช่องหัวใบ/checkbox/บล็อกลงชื่อ — ค่าเดียวต่อใบ ไม่ผูกกับงวดไหน */
function resolveStaticFieldValue(fieldKey: string, metric: KpiMetricYear["metric"], year: number): string {
  switch (fieldKey) {
    case "header_year": return String(year + 543);
    case "header_objective": return metric.objective ?? "";
    case "header_indicator": return metric.indicator ?? "";
    case "header_target_text": return metric.targetText ?? "";
    case "header_formula": return metric.formula ?? "";
    case "header_verifier_name": return metric.verifierName ?? "";
    case "cadence_monthly_mark": return metric.cadence === "monthly" ? "X" : "";
    case "cadence_quarterly_mark": return metric.cadence === "quarterly" ? "X" : "";
    case "cadence_yearly_mark": return metric.cadence === "yearly" ? "X" : "";
    case "cadence_other_mark": return ""; // ระบบยังไม่มีรอบ "อื่นๆ" — เผื่อไว้ในกระดาษเฉยๆ
    case "cadence_other_text": return "";
    case "approver_name": return metric.approverName ?? "";
    case "approver_title": return metric.approverTitle ?? "";
    // ผู้รายงานเป็น จนท.ไอทีคนไหนก็ได้ ไม่ผูกกับ KpiMetric — คำว่า "ตำแหน่ง" ไม่ใส่ซ้ำเพราะกระดาษพิมพ์
    // คำนี้ไว้ก่อนแล้ว (ต่างจาก export-sheet.ts/Excel ที่ไม่มีข้อความพิมพ์ไว้ล่วงหน้า จึงต้องมีคำเต็ม)
    case "reporter_position": return "จนท.เทคโนโลยีสารสนเทศ";
    default: return "";
  }
}

/**
 * งวดรายไตรมาส/รายปีพิมพ์ลงแถวเดือนสุดท้ายของงวดนั้น (Q1->มี.ค., Q2->มิ.ย., ... ปี->ธ.ค.) — ยังไม่เคย
 * เห็นตัวอย่างกระดาษที่กรอกจริงของ KPI รอบไม่ใช่รายเดือน จึงเลือกกติกาที่ตรงไปตรงมาที่สุดไว้ก่อน
 * ปรับได้ทีหลังถ้าเจอตัวอย่างจริงที่วางต่างจากนี้
 */
function monthRowForPeriod(period: { month: number }, cadence: KpiCadence): number {
  if (cadence === "monthly") return period.month;
  if (cadence === "quarterly") return period.month * 3;
  return 12;
}

/** วาดคอลัมน์ที่ตั้ง rowCount>1 — คำนวณตำแหน่ง y ของแต่ละเดือนจาก placement แถวมกราคม (rowCount ที่ 1) */
function drawRepeatingRow(
  page: Parameters<typeof drawOverlayText>[0],
  font: Parameters<typeof drawOverlayText>[1],
  pageHeight: number,
  f: OverlayPlacement & { fieldKey: string; rowCount: number; rowHeight: number },
  entry: KpiMetricYear
): void {
  for (const period of entry.periods) {
    if (!period.effective) continue;
    const row = monthRowForPeriod(period.period, entry.metric.cadence);
    if (row < 1 || row > f.rowCount) continue;
    const rowPlacement: OverlayPlacement = { ...f, y: f.y + (row - 1) * f.rowHeight };

    if (DYNAMIC_SPLIT_FIELD_KEYS.has(f.fieldKey)) {
      drawDynamicSplitColumn(page, font, pageHeight, rowPlacement, entry.metric.inputs, period.inputs);
      continue;
    }

    let text = "";
    switch (f.fieldKey) {
      case "col_kpi_value":
        text = period.value == null ? "" : formatKpiValue(period.value, entry.metric.unit);
        break;
      case "col_verifier_name": text = period.note?.verifierName ?? ""; break;
      case "col_reason_not_met": text = period.note?.reasonNotMet ?? ""; break;
      case "col_root_cause": text = period.note?.rootCause ?? ""; break;
      case "col_corrective_action": text = period.note?.correctiveAction ?? ""; break;
      case "col_owner": text = period.note?.owner ?? ""; break;
      case "col_fix_status": text = period.note?.fixStatus ?? ""; break;
      case "col_remark": text = period.note?.remark ?? ""; break;
      default: text = "";
    }
    drawOverlayText(page, font, pageHeight, text, rowPlacement);
  }
}

/**
 * คอลัมน์กว้าง "ค่าข้อมูลที่ใช้คำนวณ" ไม่มีเส้นแบ่งย่อยพิมพ์ไว้บนกระดาษ (ตั้งใจ — ใบเดียวใช้ได้ทุก KPI
 * ที่มีจำนวนช่องย่อยไม่เท่ากัน 2-3 ช่อง) แบ่งพื้นที่เท่าๆ กันตามจำนวน KpiMetricInput ของ KPI ข้อนั้น
 * วาดเส้นแบ่ง + ป้ายชื่อช่องเล็กๆ ด้านบน + ค่าด้านล่างในแต่ละช่องย่อย
 */
function drawDynamicSplitColumn(
  page: Parameters<typeof drawOverlayText>[0],
  font: Parameters<typeof drawOverlayText>[1],
  pageHeight: number,
  p: OverlayPlacement,
  inputs: { key: string; label: string }[],
  values: Record<string, number | null>
): void {
  const n = inputs.length;
  if (n === 0) return;
  const colWidth = p.width / n;
  const labelHeight = p.height * 0.4;
  const valueHeight = p.height - labelHeight;
  for (let i = 0; i < n; i++) {
    const subX = p.x + i * colWidth;
    const val = values[inputs[i].key];
    drawOverlayText(page, font, pageHeight, inputs[i].label, {
      x: subX + 2, y: p.y, width: colWidth - 4, height: labelHeight,
      fontSize: Math.max(5, p.fontSize * 0.6), align: "center",
    });
    drawOverlayText(page, font, pageHeight, val == null ? "—" : String(val), {
      x: subX + 2, y: p.y + labelHeight, width: colWidth - 4, height: valueHeight,
      fontSize: p.fontSize, align: "center",
    });
    if (i > 0) drawVerticalLine(page, pageHeight, subX, p.y, p.height);
  }
}
