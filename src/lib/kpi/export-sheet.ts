import type { XlsxAoaSheet } from "@/lib/export/xlsx";
import { formatKpiValue } from "./compute";
import { periodLabel, type KpiCadence, type KpiUnit } from "./definitions";

/**
 * ประกอบใบ KPI หนึ่งใบเป็นชีต Excel ที่หน้าตาเหมือน sheet ต้นฉบับใน FM-MR-16-1
 *
 * ผู้ใช้ต้องเอาไฟล์ไปเก็บบนโฟลเดอร์องค์กร ไฟล์ที่ได้จึงต้อง "เปิดแล้วเหมือนของเดิม" ไม่ใช่ตาราง
 * ข้อมูลดิบ — ถ้าไม่เหมือน ผู้ใช้จะต้องมานั่งจัดรูปแบบเองทุกเดือน ซึ่งคือสิ่งที่โมดูลนี้ตั้งใจตัดทิ้ง
 *
 * เป็นฟังก์ชันบริสุทธิ์ (ไม่แตะ DOM/DB) เพื่อให้ทั้งฝั่ง client กดดาวน์โหลด และเทสต์เรียกตรวจได้
 */

export type ExportPeriod = {
  month: number;
  inputs: Record<string, number | null>;
  value: number | null;
  effective: boolean;
  note: {
    verifierName: string | null;
    reasonNotMet: string | null;
    rootCause: string | null;
    correctiveAction: string | null;
    owner: string | null;
    dueDate: string | null;
    fixStatus: string | null;
    remark: string | null;
  } | null;
};

export type ExportMetric = {
  name: string;
  cadence: KpiCadence;
  unit: KpiUnit;
  objective: string | null;
  indicator: string | null;
  formula: string | null;
  targetText: string | null;
  verifierName: string | null;
  approverName: string | null;
  approverTitle: string | null;
  inputs: { key: string; label: string }[];
};

const CADENCE_MARK = (c: KpiCadence) => ({
  monthly: c === "monthly" ? "X" : " ",
  quarterly: c === "quarterly" ? "X" : " ",
  yearly: c === "yearly" ? "X" : " ",
});

export function buildKpiSheet(input: {
  metric: ExportMetric;
  year: number;
  periods: ExportPeriod[];
  summary: { inputs: Record<string, number | null>; value: number | null };
}): XlsxAoaSheet {
  const { metric, year, periods, summary } = input;
  const mark = CADENCE_MARK(metric.cadence);
  const inputCount = metric.inputs.length;

  const rows: (string | number | null)[][] = [];
  const merges: XlsxAoaSheet["merges"] = [];
  const totalCols = 1 + inputCount + 8;

  const pushMerged = (text: string, cols: number) => {
    const r = rows.length;
    rows.push([text, ...Array(cols - 1).fill(null)]);
    merges.push({ s: { r, c: 0 }, e: { r, c: cols - 1 } });
  };

  pushMerged("ใบบันทึก KPI", totalCols);
  rows.push([" แผนก :", "เทคโนโลยีสารสนเทศ", null, null, "KPI ประจำปี :", year + 543]);
  rows.push(["วัตถุประสงค์ :", metric.objective ?? ""]);
  rows.push(["ดัชนีชี้วัด (KPI) :", metric.indicator ?? "", null, null, "ค่าเป้าหมาย KPI :", metric.targetText ?? ""]);
  rows.push(["วิธีคำนวณ :", metric.formula ?? ""]);
  rows.push([
    "การรายงาน :",
    `[${mark.monthly}] ทุกเดือน  [${mark.quarterly}] ทุกไตรมาส  [${mark.yearly}] ทุกสิ้นปี`,
    null,
    null,
    "ผู้ตรวจสอบ/รับรอง :",
    metric.verifierName ?? "",
  ]);

  // หัวตาราง 2 ชั้นเหมือนกระดาษ: แถวบนคุมกลุ่ม แถวล่างคือชื่อคอลัมน์ย่อย
  const headerRowIndex = rows.length;
  rows.push([
    "เดือน",
    "ค่าข้อมูลที่ใช้คำนวณ",
    ...Array(Math.max(0, inputCount - 1)).fill(null),
    "ค่า KPI",
    "ชื่อผู้ตรวจสอบ/รับรอง",
    "สาเหตุ KPI ไม่ถึงเป้าหมาย",
    "สาเหตุราก",
    "การปรับปรุงแก้ไข",
    "ผู้รับผิดชอบ",
    "สถานะการแก้ไข",
    "หมายเหตุ",
  ]);
  if (inputCount > 1) {
    merges.push({ s: { r: headerRowIndex, c: 1 }, e: { r: headerRowIndex, c: inputCount } });
  }
  rows.push([null, ...metric.inputs.map((i) => i.label)]);

  for (const p of periods) {
    if (!p.effective) continue;
    rows.push([
      periodLabel({ year, month: p.month }, metric.cadence),
      ...metric.inputs.map((i) => p.inputs[i.key] ?? null),
      p.value == null ? null : formatKpiValue(p.value, metric.unit),
      p.note?.verifierName ?? null,
      p.note?.reasonNotMet ?? null,
      p.note?.rootCause ?? null,
      p.note?.correctiveAction ?? null,
      p.note?.owner ?? null,
      p.note?.fixStatus ?? null,
      p.note?.remark ?? null,
    ]);
  }

  const totalsRowIndex = rows.length;
  rows.push([
    "รวม / เฉลี่ย",
    ...metric.inputs.map((i) => summary.inputs[i.key] ?? null),
    summary.value == null ? null : formatKpiValue(summary.value, metric.unit),
  ]);

  rows.push([]);
  pushMerged(
    "หมายเหตุ : ส่งผล KPI ให้ผู้ตรวจสอบ/รับรอง รับทราบผลตามรอบการรายงาน และสรุปผลประจำปี ส่งผู้ช่วย QMR เพื่อรวบรวมส่งผู้บริหาร (QMR) ตอนสิ้นปีต่อไป",
    totalCols
  );
  rows.push([]);
  rows.push([
    "ลงชื่อ.............................................ผู้รายงาน",
    null,
    null,
    "ลงชื่อ............................................ผู้ตรวจสอบ",
    null,
    null,
    "ลงชื่อ............................................ผู้อนุมัติ",
  ]);
  rows.push([
    "(                                              )",
    null,
    null,
    "(                                              )",
    null,
    null,
    metric.approverName ? `(    ${metric.approverName}    )` : "(                                              )",
  ]);
  rows.push(["ตำแหน่ง จนท.เทคโนโลยีสารสนเทศ", null, null, "ตำแหน่ง…………………………………...", null, null, metric.approverTitle ?? ""]);
  rows.push([".........../............/..............", null, null, ".........../............/..............", null, null, ".........../............/.............."]);
  rows.push([]);
  rows.push([null, null, null, null, null, null, "FM-MR-16/2"]);

  return {
    name: metric.name,
    rows,
    merges,
    widths: [16, ...metric.inputs.map(() => 14), 12, 18, 28, 28, 28, 14, 16, 20],
    // สีอ้างอิงจากไฟล์ต้นฉบับจริง — ดูคอมเมนต์เต็มที่ xlsx-styled.ts (ใช้กับ downloadXlsxAoaStyled()
    // เท่านั้น ไม่มีผลกับ downloadXlsxAoa() ธรรมดา)
    headerFillRows: [headerRowIndex, headerRowIndex + 1],
    totalFillRows: [totalsRowIndex],
    borderRows: { start: headerRowIndex, end: totalsRowIndex },
  };
}
