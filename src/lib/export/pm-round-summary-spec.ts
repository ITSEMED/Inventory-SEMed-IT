import type { FormSection, FormSignature, FormSpec, FormTableColumn, FormTableRow } from "./form-document";
import { evaluateClose, summarizeProgress } from "@/lib/pm-item-result";
import { formatDate } from "@/lib/utils";
import { PM_RECORD_ACCENT, buildPmRecordSpec, type PmRecordData } from "./pm-record-spec";

/**
 * ใบสรุปรอบ PM (ทั้งรอบ หลายเครื่อง) — react-pdf แนวนอน · บริสุทธิ์ (ไม่มี IO)
 * หน้าแรก: ข้อมูลรอบ → ตารางสรุปรายเครื่อง (ถ้าทุกเครื่องใช้รายการตรวจชุดเดียวกันและไม่เกิน MATRIX_MAX ข้อ
 * = ตารางไขว้ เครื่อง × ข้อ · ไม่งั้นแสดงเป็นจำนวนผ่าน/ไม่ผ่าน/N/A) → ข้อที่ไม่ผ่านและการติดตาม → ช่องเซ็น
 * ผลรวมรายเครื่องคิดด้วย evaluateClose ตัวเดียวกับตอนปิดงาน
 * ⚠️ ห้ามใช้อักษร ☑/✓ ฟอนต์ Sarabun ไม่มีกลีฟ
 */

const MATRIX_MAX = 10;

export type PmRoundTask = PmRecordData & { repairTicketNos?: (string | null)[] };

export type PmRoundData = {
  batchNo: string;
  title: string;
  departmentName: string | null;
  assignedToName: string | null;
  scheduledDate: Date | string;
  fiscalYear: number;
  templateLabel: string | null;
  notes: string | null;
  tasks: PmRoundTask[];
};

const RES_TH = { pass: "ผ่าน", fail: "ไม่ผ่าน", na: "N/A" } as const;
const FAIL = { bg: "#FBEAEA", fg: "#9B1C1C", border: "#EDC2C2" };
const PASS = { bg: "#E8F3EE", fg: "#1F5F4A", border: "#B9D8CA" };
const OPEN = { bg: "#FFF6E0", fg: "#7A4B00", border: "#EBD49A" };

function checklistKey(t: PmRoundTask): string {
  return t.items.filter((i) => i.kind !== "section").map((i) => i.label).join("\u0001");
}

function overallOf(t: PmRoundTask): "ผ่าน" | "ไม่ผ่าน" | null {
  if (t.status !== "done") return null;
  return evaluateClose(t.items.map((i, idx) => ({ id: idx, label: i.label, kind: i.kind, required: i.required, result: i.result, valueText: i.valueText, note: i.note }))).overall;
}

/** withDevices = ต่อท้ายด้วยใบบันทึกผลรายเครื่องทุกเครื่อง (เครื่องละหน้า พร้อมช่องเซ็นของเครื่องนั้น) — สำหรับแฟ้มตรวจ ISO */
export function buildPmRoundSummarySpec(d: PmRoundData, printedAt: Date, opts: { withDevices?: boolean } = {}): FormSpec {
  const tasks = d.tasks;
  const done = tasks.filter((t) => t.status === "done");
  const overall = tasks.map(overallOf);
  const passCount = overall.filter((o) => o === "ผ่าน").length;
  const failCount = overall.filter((o) => o === "ไม่ผ่าน").length;
  const notDone = tasks.length - done.length;
  const completedDates = done.map((t) => t.completedDate).filter(Boolean).map((x) => new Date(x as string | Date).getTime()).sort((a, b) => a - b);

  const keys = new Set(tasks.map(checklistKey));
  const itemLabels = tasks[0]?.items.filter((i) => i.kind !== "section").map((i) => i.label) ?? [];
  const matrix = keys.size === 1 && itemLabels.length > 0 && itemLabels.length <= MATRIX_MAX;

  const sections: FormSection[] = [
    {
      type: "fields",
      heading: "ข้อมูลรอบ PM",
      pairs: true,
      fields: [
        { label: "ชื่อรอบ", value: d.title, wide: true },
        { label: "แผนก", value: d.departmentName ?? "-" },
        { label: "ปีงบประมาณ", value: String(d.fiscalYear) },
        { label: "ผู้รับผิดชอบรอบ", value: d.assignedToName ?? "-" },
        { label: "กำหนดทำ", value: formatDate(d.scheduledDate) },
        { label: "แม่แบบ Checklist", value: d.templateLabel ?? "หลายแม่แบบ" },
        {
          label: "ช่วงที่ตรวจจริง",
          value: completedDates.length
            ? completedDates[0] === completedDates[completedDates.length - 1]
              ? formatDate(new Date(completedDates[0]))
              : `${formatDate(new Date(completedDates[0]))} – ${formatDate(new Date(completedDates[completedDates.length - 1]))}`
            : "ยังไม่ได้ตรวจ",
        },
        {
          label: "สรุปผล",
          value: `ทั้งหมด ${tasks.length} เครื่อง · ผ่าน ${passCount} · ไม่ผ่าน ${failCount} · ยังไม่ตรวจ ${notDone}`
            + (tasks.length ? ` · ตรวจแล้ว ${Math.round((done.length / tasks.length) * 100)}%` : ""),
          wide: true,
        },
        // คำอธิบายหัวคอลัมน์ "ข้อ n" ของตารางไขว้ — บรรทัดเดียวในกล่องนี้ แทนส่วนแยก (ส่วนแยกกินที่จนช่องเซ็นตกหน้า)
        ...(matrix ? [{ label: "รายการตรวจ", value: itemLabels.map((l, i) => `${i + 1}) ${l}`).join("   "), wide: true }] : []),
        ...(d.notes?.trim() ? [{ label: "หมายเหตุ", value: d.notes.trim(), wide: true }] : []),
      ],
    },
  ];

  // ── ตารางสรุปรายเครื่อง ──

  const baseCols: FormTableColumn[] = [
    { key: "no", label: "#", width: 20, align: "center" },
    { key: "pm", label: "เลขที่", width: 52 },
    { key: "dev", label: "เครื่อง / สถานที่" },
    { key: "date", label: "วันที่ตรวจ", width: 76 },
  ];
  const resultCols: FormTableColumn[] = matrix
    ? itemLabels.map((_, i) => ({ key: `i${i}`, label: `ข้อ ${i + 1}`, width: 44, align: "center" as const }))
    : [
      { key: "pass", label: "ผ่าน", width: 40, align: "center" },
      { key: "fail", label: "ไม่ผ่าน", width: 44, align: "center" },
      { key: "na", label: "N/A", width: 36, align: "center" },
    ];
  const cols = [...baseCols, ...resultCols, { key: "ov", label: "ผลรวม", width: 70, align: "center" as const }];

  const rows: FormTableRow[] = tasks.map((t, idx) => {
    const ov = overall[idx];
    const row: FormTableRow = {
      no: String(idx + 1),
      pm: t.pmNo,
      dev: { text: t.deviceName, sub: t.location ?? undefined, subTone: "muted" },
      date: t.completedDate ? formatDate(t.completedDate) : "-",
      ov: { badge: { label: ov ?? "ยังไม่ตรวจ", ...(ov === "ผ่าน" ? PASS : ov === "ไม่ผ่าน" ? FAIL : OPEN) } },
    };
    const counted = t.items.filter((i) => i.kind !== "section");
    if (matrix) {
      counted.forEach((i, k) => {
        row[`i${k}`] = i.result === "fail" ? { text: RES_TH.fail, bold: true } : i.result ? RES_TH[i.result] : i.kind === "text" && i.valueText?.trim() ? "บันทึก" : "-";
      });
    } else {
      const p = summarizeProgress(t.items.map((i) => ({ kind: i.kind, required: i.required, result: i.result, valueText: i.valueText })));
      row.pass = String(p.pass);
      row.fail = p.fail ? { text: String(p.fail), bold: true } : "0";
      row.na = String(p.na);
    }
    return row;
  });
  sections.push({ type: "table", heading: `สรุปรายเครื่อง (${tasks.length} เครื่อง)`, columns: cols, rows, compact: true });

  // ── ข้อที่ไม่ผ่านและการติดตาม ──
  const fails: FormTableRow[] = [];
  for (const t of tasks) {
    let n = 0;
    t.items.forEach((i, k) => {
      if (i.kind === "section") return;
      n += 1;
      if (i.result !== "fail") return;
      const v = i.valueNumber != null ? `${i.valueNumber}${i.unit ? ` ${i.unit}` : ""}` : i.valueText?.trim() ?? "";
      fails.push({
        pm: t.pmNo,
        dev: t.deviceName,
        item: { text: `ข้อ ${n} ${i.label}`, sub: v ? `ค่าที่วัด ${v}` : undefined, subTone: "danger" },
        note: i.note?.trim() || "-",
        fu: t.repairTicketNos?.[k] ?? "-",
      });
    });
  }
  if (fails.length) {
    sections.push({
      type: "table",
      heading: `ข้อที่ไม่ผ่านและการติดตาม (${fails.length} ข้อ)`,
      columns: [
        { key: "pm", label: "เลขที่", width: 52 },
        { key: "dev", label: "เครื่อง", width: 190 },
        { key: "item", label: "ข้อที่ไม่ผ่าน", width: 170 },
        { key: "note", label: "สาเหตุ / สิ่งที่ทำ" },
        { key: "fu", label: "ใบซ่อม", width: 70 },
      ],
      rows: fails,
      compact: true,
    });
  }

  // page 0 = หน้าสรุป (ส่วนสรุปไม่มี pageBreakBefore เลย จึงเป็นหน้าเดียวเชิงตรรกะ แม้ล้นเป็นหลายหน้ากระดาษ)
  const signatures: FormSignature[] = [
    { role: "ผู้รับผิดชอบรอบ", mode: "blank", nameValue: d.assignedToName ?? undefined, page: 0 },
    { role: "ผู้ตรวจสอบ", mode: "blank", page: 0 },
    { role: "หัวหน้าฝ่ายเทคโนโลยีสารสนเทศ", mode: "blank", page: 0 },
  ];

  if (opts.withDevices) {
    tasks.forEach((t, idx) => {
      const rec = buildPmRecordSpec(t, printedAt);
      rec.sections.forEach((sec, k) => {
        if (k !== 0) { sections.push(sec); return; }
        sections.push({ ...sec, heading: `ใบบันทึกผลรายเครื่อง ${t.pmNo} (${idx + 1}/${tasks.length})`, pageBreakBefore: true } as FormSection);
      });
      rec.signatures.forEach((sig) => signatures.push({ ...sig, page: idx + 1 }));
    });
  }

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    // สั้นกว่าใบเดี่ยว — หัวกระดาษนี้ซ้ำบนใบรายเครื่องแนวตั้งด้วย ชื่อยาวกว่านี้ชนชื่อโรงพยาบาล
    title: "ใบสรุปผล PM ประจำรอบ",
    formCode: d.batchNo,
    date: formatDate(printedAt),
    logo: true,
    accent: PM_RECORD_ACCENT,
    orientation: "landscape",
    // หน้าสรุปแนวนอน (ตารางไขว้กว้าง) · ใบรายเครื่องแนวตั้งเหมือนใบเดี่ยว (แนวนอนล้นเป็น 2 หน้าต่อเครื่อง)
    ...(opts.withDevices ? { pageOrientation: ["landscape" as const, ...tasks.map(() => "portrait" as const)] } : {}),
    keepSignaturesWithLastSection: true,
    sections,
    signatures,
    // เลขหน้าท้ายกระดาษนับจากแผ่นจริง (หน้าสรุปล้นได้หลายแผ่น) — ปิดเลขหน้าที่หัวกระดาษซึ่งนับเป็นกลุ่ม
    headerPageCount: false,
    footerLeft: `${d.batchNo} · พิมพ์ ${formatDate(printedAt)}`,
    footerRight: "ฝ่าย IT · SEMed Nexus",
  };
}
