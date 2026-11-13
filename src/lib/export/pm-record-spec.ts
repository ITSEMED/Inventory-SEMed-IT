import type { FormSection, FormSignature, FormSpec, FormTableRow } from "./form-document";
import { evaluateClose, summarizeProgress, type PmItemKindValue, type PmItemResultValue } from "@/lib/pm-item-result";
import { formatDate } from "@/lib/utils";

/**
 * ใบบันทึกผล PM ที่ระบบจัดหน้าเอง (react-pdf) — ใช้เมื่อยังไม่ได้อัปโหลดแม่แบบ PDF ต้นฉบับที่ /pm/settings
 * (ถ้ามีแม่แบบที่วางช่องแล้ว หน้า /pm/task/[pmNo]/print ใช้ overlay จาก /api/pm/[id]/overlay-pdf แทน)
 * บริสุทธิ์ (ไม่มี IO) — ผลรวมคิดด้วย evaluateClose ตัวเดียวกับตอนปิดงาน
 * ⚠️ ห้ามใช้อักษร ☑/✓ ฟอนต์ Sarabun ไม่มีกลีฟ
 */

export const PM_RECORD_ACCENT = "#1F5F4A";

export type PmRecordItem = {
  label: string;
  kind: PmItemKindValue;
  required: boolean;
  result: PmItemResultValue | null;
  valueNumber: number | null;
  valueText: string | null;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  note: string | null;
};

export type PmRecordData = {
  pmNo: string;
  status: string;
  deviceName: string;
  assetId: string | null;
  serialNo: string | null;
  location: string | null;
  templateLabel: string | null;
  batchNo: string | null;
  assignedToName: string | null;
  dueDate: Date | string;
  completedDate: Date | string | null;
  closedByName: string | null;
  notes: string | null;
  items: PmRecordItem[];
};

const RESULT_TH: Record<PmItemResultValue, string> = { pass: "ผ่าน", fail: "ไม่ผ่าน", na: "N/A" };
const RESULT_BADGE: Record<PmItemResultValue, { bg: string; fg: string; border: string }> = {
  pass: { bg: "#E8F3EE", fg: "#1F5F4A", border: "#B9D8CA" },
  fail: { bg: "#FBEAEA", fg: "#9B1C1C", border: "#EDC2C2" },
  na: { bg: "#F1F1EF", fg: "#555555", border: "#D6D6D2" },
};

function criteria(i: PmRecordItem): string {
  if (i.kind !== "number") return "";
  const u = i.unit ? ` ${i.unit}` : "";
  if (i.minValue != null && i.maxValue != null) return `${i.minValue}–${i.maxValue}${u}`;
  if (i.minValue != null) return `≥ ${i.minValue}${u}`;
  if (i.maxValue != null) return `≤ ${i.maxValue}${u}`;
  return "";
}

function value(i: PmRecordItem): string {
  if (i.valueNumber != null) return `${i.valueNumber}${i.unit ? ` ${i.unit}` : ""}`;
  return i.valueText?.trim() ?? "";
}

export function buildPmRecordSpec(d: PmRecordData, printedAt: Date): FormSpec {
  const done = d.status === "done";
  const counted = d.items.filter((i) => i.kind !== "section");
  const progress = summarizeProgress(d.items.map((i) => ({ kind: i.kind, required: i.required, result: i.result, valueText: i.valueText })));
  const overall = done
    ? evaluateClose(d.items.map((i, idx) => ({ id: idx, label: i.label, kind: i.kind, required: i.required, result: i.result, valueText: i.valueText, note: i.note }))).overall
    : null;

  const sections: FormSection[] = [
    {
      type: "fields",
      heading: "ข้อมูลงาน",
      pairs: true,
      fields: [
        { label: "อุปกรณ์ / พื้นที่", value: d.deviceName, wide: true },
        { label: "รหัสทรัพย์สิน", value: d.assetId ?? "-" },
        { label: "S/N", value: d.serialNo ?? "-" },
        { label: "สถานที่", value: d.location ?? "-" },
        { label: "รอบ PM", value: d.batchNo ?? "PM เดี่ยว" },
        { label: "แม่แบบ Checklist", value: d.templateLabel ?? "-", wide: true },
        { label: "ผู้รับผิดชอบ", value: d.assignedToName ?? "-" },
        { label: "กำหนดทำ", value: formatDate(d.dueDate) },
        { label: "วันที่ปิดงาน", value: d.completedDate ? formatDate(d.completedDate) : "ยังไม่ปิดงาน" },
        {
          label: "ผลรวม",
          wide: true,
          value: overall
            ? `${overall} · ผ่าน ${progress.pass} · ไม่ผ่าน ${progress.fail} · N/A ${progress.na} จาก ${progress.total} ข้อ`
            : `ยังไม่ปิดงาน · ตอบแล้ว ${progress.answered}/${progress.total} ข้อ`,
        },
        // หมายเหตุอยู่ในกล่องข้อมูลงาน ไม่แยกเป็นส่วนท้าย — ส่วนท้ายถูกดึงไปอยู่กับช่องเซ็น จะดันทั้งคู่ขึ้นหน้าใหม่
        ...(d.notes?.trim() ? [{ label: "หมายเหตุ", value: d.notes.trim(), wide: true }] : []),
      ],
    },
  ];

  let no = 0;
  const rows: FormTableRow[] = d.items.map((i) => {
    if (i.kind === "section") return { no: "", item: { text: i.label, bold: true }, crit: "", val: "", res: "", note: "" };
    no += 1;
    return {
      no: String(no),
      item: i.required ? i.label : { text: i.label, sub: "ไม่บังคับ", subTone: "muted" },
      crit: criteria(i),
      val: value(i),
      res: i.result ? { badge: { label: RESULT_TH[i.result], ...RESULT_BADGE[i.result] } } : "",
      note: i.note?.trim() ?? "",
    };
  });
  const hasCrit = counted.some((i) => criteria(i));
  const hasVal = counted.some((i) => value(i));
  sections.push({
    type: "table",
    heading: `รายการตรวจ (${counted.length} ข้อ)`,
    compact: true,
    columns: [
      { key: "no", label: "ข้อ", width: 26, align: "center" },
      { key: "item", label: "รายการ" },
      ...(hasCrit ? [{ key: "crit", label: "เกณฑ์", width: 70 }] : []),
      ...(hasVal ? [{ key: "val", label: "ค่าที่วัด", width: 70 }] : []),
      { key: "res", label: "ผล", width: 58, align: "center" as const },
      { key: "note", label: "หมายเหตุ / สาเหตุ", width: 130 },
    ],
    rows,
  });


  const signatures: FormSignature[] = [
    { role: "ผู้ปฏิบัติงาน", mode: "blank", nameValue: d.assignedToName ?? undefined },
    { role: "ผู้ตรวจสอบ", mode: "blank" },
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบบันทึกผลการบำรุงรักษาเชิงป้องกัน (PM)",
    formCode: d.pmNo,
    date: formatDate(printedAt),
    logo: true,
    accent: PM_RECORD_ACCENT,
    keepSignaturesWithLastSection: true,
    sections,
    signatures,
    footer: `${d.pmNo} · พิมพ์ ${formatDate(printedAt)} · ฝ่าย IT · พิมพ์จากระบบ SEMed Nexus`,
  };
}
