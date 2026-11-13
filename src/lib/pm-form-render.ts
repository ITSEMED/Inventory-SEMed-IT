import "server-only";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { drawOverlayText, embedOverlayFont, type OverlayPlacement } from "@/lib/pdf-overlay";
import { currentFiscalYearBE, formatDate, formatDateTime } from "@/lib/utils";
import { PM_TYPE_MAP } from "@/lib/pm-types";
import { PM_ROW_FIELD_KEYS, pmRowFieldText, type PmPrintItem } from "@/lib/pm-form-fields";
import { evaluateClose, type PmItemKindValue, type PmItemResultValue } from "@/lib/pm-item-result";
import type { PmDeviceType } from "@prisma/client";

/**
 * พิมพ์ใบบันทึกผล PM แบบวางค่าทับแม่แบบจริง (แนว Crystal Reports เดียวกับ FM-IT-01/09/10 และ
 * FM-MR-16-1) — ใบเดียวใช้ได้ทุกประเภทงาน PM มิเรอร์ renderKpiFormOverlay ทุกประการ ต่างกันแค่ไม่มี
 * dynamic-split column (checklist วาดเป็นแถวซ้ำธรรมดา ไม่ต้องแบ่งคอลัมน์ย่อย)
 * คืน null ถ้ายังไม่ได้อัปโหลด/วางตำแหน่งช่องไว้ ให้ผู้เรียก fallback เป็นข้อความแจ้งเตือนแทน
 */

export async function archivePmPrintPdf(scheduleId: number, bytes: Uint8Array, printedByEmail: string | null): Promise<void> {
  try {
    const admin = createAdminClient();
    const path = `pm-print-archives/${scheduleId}/${Date.now()}.pdf`;
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, Buffer.from(bytes), { contentType: "application/pdf" });
    if (error) return;
    await prisma.pmPrintArchive.create({ data: { scheduleId, filePath: path, printedByEmail } });
  } catch {
    // เก็บสำเนาไม่สำเร็จ — ไม่ throw กัน route ที่เรียกใช้ตอบ error ทั้งที่พิมพ์ได้จริง
  }
}

export async function renderPmFormOverlay(scheduleId: number, printedByEmail: string | null): Promise<Uint8Array | null> {
  const template = await prisma.pmFormTemplate.findFirst({ include: { fields: true } });
  if (!template || template.fields.length === 0) return null;

  const task = await prisma.pmSchedule.findUnique({
    where: { id: scheduleId },
    include: {
      checklistItems: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, label: true, checked: true, kind: true, required: true, result: true, valueNumber: true, valueText: true, unit: true, note: true },
      },
      assignedTo: { select: { fullName: true } },
      batch: { select: { batchNo: true, fiscalYear: true, department: { select: { name: true } } } },
    },
  });
  if (!task) return null;

  const admin = createAdminClient();
  const { data: file, error } = await admin.storage.from(MEDIA_BUCKET).download(template.pdfPath);
  if (error || !file) return null;

  const pdfDoc = await PDFDocument.load(await file.arrayBuffer());
  const font = await embedOverlayFont(pdfDoc);
  const page = pdfDoc.getPages()[0];
  const pageHeight = template.pageHeight;

  const printItems: PmPrintItem[] = task.checklistItems.map((c) => ({
    label: c.label,
    kind: c.kind,
    checked: c.checked,
    result: c.result,
    valueNumber: c.valueNumber == null ? null : Number(c.valueNumber),
    valueText: c.valueText,
    unit: c.unit,
    note: c.note,
  }));
  // ผลรวมคำนวณจากรายข้อด้วยตัวเดียวกับที่ใช้ตอนปิดงาน (completePmSchedule) — ไม่ใช่แค่ "ปิดงานแล้ว"
  const overall = task.completedDate
    ? evaluateClose(
        task.checklistItems.map((c) => ({
          id: c.id,
          label: c.label,
          kind: c.kind as PmItemKindValue,
          required: c.required,
          result: (c.result as PmItemResultValue | null) ?? (c.kind === "passfail" && c.checked ? "pass" : null),
          valueText: c.valueText,
          note: c.note,
        }))
      ).overall
    : "";

  // ปีงบ ต.ค.–ก.ย. ตามเวลาไทย — สูตรเดิม (getMonth() < 9 ? -1) ได้ปีย้อนหลัง 1 ปีทั้งปี
  const fiscalYear = task.batch?.fiscalYear ?? currentFiscalYearBE(new Date(task.dueDate));

  for (const f of template.fields) {
    if (f.rowCount > 1 && (PM_ROW_FIELD_KEYS as readonly string[]).includes(f.fieldKey)) {
      drawChecklistRows(page, font, pageHeight, f, printItems);
      continue;
    }
    const text = resolveStaticFieldValue(f.fieldKey, task, fiscalYear, printedByEmail, overall);
    drawOverlayText(page, font, pageHeight, text, f);
  }

  return pdfDoc.save();
}

type PmScheduleForRender = {
  pmNo: string; deviceType: PmDeviceType; deviceName: string; location: string | null;
  dueDate: Date; completedDate: Date | null; notes: string | null; closedByEmail: string | null;
  assignedTo: { fullName: string } | null;
  batch: { batchNo: string; department: { name: string } | null } | null;
};

/** ช่องหัวใบ/บล็อกพิมพ์ — ค่าเดียวต่อใบ ไม่ผูกกับ checklist item ไหน
 *  หมายเหตุ: "result" ไม่ได้เก็บลง PmSchedule เอง — คำนวณจากผลรายข้อด้วย evaluateClose (ตัวเดียวกับตอนปิดงาน
 *  และตรงกับที่เขียนลง AssetInspection ผ่าน writeInspectionFromPm) ว่างถ้างานยังไม่ปิด */
function resolveStaticFieldValue(fieldKey: string, task: PmScheduleForRender, fiscalYear: number, printedByEmail: string | null, overall: string): string {
  switch (fieldKey) {
    case "pm_no": return task.pmNo;
    case "batch_no": return task.batch?.batchNo ?? "-";
    case "device_type_label": return PM_TYPE_MAP[task.deviceType]?.categoryCode ? `${PM_TYPE_MAP[task.deviceType].categoryCode} · ${task.deviceType}` : task.deviceType;
    case "device_name": return task.deviceName;
    case "location": return task.location ?? "";
    case "department_name": return task.batch?.department?.name ?? "";
    case "assigned_to_name": return task.assignedTo?.fullName ?? "";
    case "fiscal_year": return String(fiscalYear);
    case "due_date": return formatDate(task.dueDate);
    case "completed_date": return task.completedDate ? formatDate(task.completedDate) : "";
    case "result": return overall;
    case "notes": return task.notes ?? "";
    case "closed_by_email": return task.closedByEmail ?? "";
    case "printed_by_name": return printedByEmail ?? "";
    case "printed_at": return formatDateTime(new Date());
    default: return "";
  }
}

/** วาดช่องกลุ่ม "row" (รายการ/ผล/ค่า/หมายเหตุ) เป็นแถวซ้ำ — คำนวณตำแหน่ง y ของแต่ละแถวจาก placement แถวแรก
 *  เหมือน drawRepeatingRow ของ KPI แต่ไม่มี dynamic-split ข้อความของแต่ละช่องมาจาก pmRowFieldText (pm-form-fields.ts)
 *  — ห้ามใช้ตัวอักษร Unicode checkbox/checkmark (ฟอนต์ Sarabun ไม่มีกลีฟนี้ ดูบทเรียนเดียวกับ access-form-fields.ts) */
function drawChecklistRows(
  page: Parameters<typeof drawOverlayText>[0],
  font: Parameters<typeof drawOverlayText>[1],
  pageHeight: number,
  f: OverlayPlacement & { fieldKey: string; rowCount: number; rowHeight: number },
  items: PmPrintItem[]
): void {
  const n = Math.min(items.length, f.rowCount);
  for (let i = 0; i < n; i++) {
    const text = pmRowFieldText(f.fieldKey, items[i]);
    if (!text) continue;
    const rowPlacement: OverlayPlacement = { ...f, y: f.y + i * f.rowHeight };
    drawOverlayText(page, font, pageHeight, text, rowPlacement);
  }
}
