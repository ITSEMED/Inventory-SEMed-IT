/**
 * Design token ชุดเดียวของ PDF ทั้งระบบ — สี/สเปซ/ชื่อองค์กร
 * เดิมค่าพวกนี้กระจายเป็น hex ซ้ำในหลายไฟล์ (report-document, form-document ต่างชุดกันด้วยซ้ำ)
 * และชื่อองค์กรก็ไม่ตรงกัน (report-specs.ts ใช้ "SEMed" แต่อีก ~13 หน้าพิมพ์เต็มว่า
 * "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT") — รวมไว้ที่นี่ที่เดียว แก้ที่เดียวมีผลทุกจุด
 */

/**
 * ชื่อองค์กรที่ใช้พิมพ์บนเอกสารทุกฉบับ — ผู้ใช้เลือก 2569-10-18 ให้ทุกเอกสารใช้ชื่อเดียว
 * (เดิมมี 6 แบบ: "ระบบทรัพย์สิน IT", "แผนก…", "IT Report Builder", "Software Audit / ISO 9001",
 * "บริษัท เซเมด จำกัด" ฯลฯ) · ห้ามเขียนชื่อองค์กรเองในไฟล์รายงาน/แบบฟอร์ม ให้ import จากที่นี่
 * ยกเว้น 3 เอกสารที่พิมพ์ทับกระดาษต้นฉบับ (FM-IT-01/09/10, FM-MR-16-1, ใบผล PM) ซึ่งชื่ออยู่บนกระดาษแล้ว
 */
export const ORG_NAME = "โรงพยาบาลซีเมดลีฟวิ่งแคร์";
export const ORG_UNIT = "ฝ่ายเทคโนโลยีสารสนเทศ";
export const ORG = `${ORG_NAME} · ${ORG_UNIT}`;

/**
 * 2569-08-21: เปลี่ยนธีมทั้งชุดตาม template ใหม่ (Claude Design handoff — "Inventory Report.dc.html")
 * จากฟ้า/cyan เดิมเป็นเขียว SEMed — ตั้งใจเปลี่ยนทุกจุดที่เรียก REPORT_COLOR (28 จุด) พร้อมกัน
 * เพราะเป็น design token ศูนย์กลางที่มีไว้ให้ "แก้ที่เดียวมีผลทุกจุด" ตามคอมเมนต์ด้านบนของไฟล์นี้
 */
export const REPORT_COLOR = {
  accent: "#2f7d4e",
  ink: "#17251d",
  muted: "#5f7268",
  line: "#e3ebe4",
  zebra: "#f5f9f5",
} as const;

/** โหมดประหยัดหมึก — ไล่เฉดเทาล้วน ไม่มีสีสัน ใช้พิมพ์ขาวดำแล้วยังอ่านลำดับชั้นได้ */
export const REPORT_INK_SAVER = {
  accent: "#374151",
  ink: "#1f2937",
  muted: "#6b7280",
  line: "#d1d5db",
  zebra: "#f3f4f6",
} as const;

export type ReportPalette = { accent: string; ink: string; muted: string; line: string; zebra: string };

export function resolveReportPalette(inkSaver?: boolean): ReportPalette {
  return inkSaver ? REPORT_INK_SAVER : REPORT_COLOR;
}

/** ค่าเดิมเป๊ะจาก form-document.tsx — เอกสารทางการ (ใบส่งมอบ/RMA) คนละพาเลตต์กับรายงานโดยตั้งใจ */
export const FORM_COLOR = {
  ink: "#111827",
  muted: "#4b5563",
  line: "#9ca3af",
  headBg: "#f3f4f6",
  labelBg: "#f9fafb",
} as const;

export const FORM_INK_SAVER = {
  ink: "#111827",
  muted: "#4b5563",
  line: "#9ca3af",
  headBg: "#f3f4f6",
  labelBg: "#f9fafb",
} as const;

export function resolveFormPalette(inkSaver?: boolean) {
  // ฟอร์มเป็นขาว-ดำอยู่แล้วโดยดีไซน์ (ไม่มีสีสันให้ประหยัด) — สลับพาเลตต์ไว้เผื่ออนาคต ตอนนี้ค่าเหมือนกัน
  return inkSaver ? FORM_INK_SAVER : FORM_COLOR;
}

export type FormAccentPalette = { accent: string; accentDark: string; accentSoft: string; accentLine: string };

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: number[]): string {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** ผสมสี a เข้ากับ b ตามสัดส่วน t (0-1) — เดิม private ของ resolveFormAccent เท่านั้น เพิ่ม export
 *  ให้ pdf-charts.tsx เรียกใช้ derive เฉด "แผน" (อ่อนกว่า) จาก accent ตัวเดียวกับ "ผลจริง" ได้ */
export function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}

/**
 * ธีมสี "accent" ต่อเอกสาร — ฟอร์มส่วนใหญ่ยังขาว-ดำตามเดิม (ไม่ส่ง accent มา = null = ไม่เปลี่ยนอะไร)
 * ใบที่อยากให้มีสีประจำเอกสาร (เช่นใบเบิก = เขียว) ส่ง accent hex เดียว แล้ว derive เฉด dark/soft/line
 * ให้เอง (สูตรเดียวกับที่ต้นแบบดีไซน์ใช้ — mix กับดำ 42% ให้ dark, กับขาว 90%/66% ให้ soft/line)
 */
export function resolveFormAccent(accentHex?: string): FormAccentPalette | null {
  if (!accentHex) return null;
  return {
    accent: accentHex,
    accentDark: mixHex(accentHex, "#000000", 0.42),
    accentSoft: mixHex(accentHex, "#ffffff", 0.90),
    accentLine: mixHex(accentHex, "#ffffff", 0.66),
  };
}

/**
 * ชุดสีจัดหมวด (categorical) สำหรับกราฟหลายส่วน (Donut/StackedBar/RankedBars)
 * ไล่จาก accent หลักไปโทนใกล้เคียง อ่านแยกกันได้ทั้งจอสีและพิมพ์ขาวดำ (ต่างความสว่างชัดเจน)
 */
export const CHART_CATEGORICAL_COLOR = ["#1f5133", "#2f7d4e", "#4a9d5f", "#71b56a", "#9ccf86", "#8dc63f", "#c9a94a", "#7d9b86"];
export const CHART_CATEGORICAL_INK = ["#111827", "#374151", "#6b7280", "#9ca3af", "#d1d5db", "#1f2937", "#4b5563", "#e5e7eb"];

export function resolveChartCategorical(inkSaver?: boolean) {
  return inkSaver ? CHART_CATEGORICAL_INK : CHART_CATEGORICAL_COLOR;
}

/** สีตามน้ำหนักความสำคัญ — ใช้กับ KPI delta และ callout */
export const TONE_COLOR = {
  ok: { fg: "#15803d", bg: "#f0fdf4", border: "#bbf7d0" },
  warn: { fg: "#b45309", bg: "#fffbeb", border: "#fde68a" },
  critical: { fg: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
} as const;

export const TONE_INK_SAVER = {
  ok: { fg: "#1f2937", bg: "#f9fafb", border: "#d1d5db" },
  warn: { fg: "#1f2937", bg: "#f3f4f6", border: "#9ca3af" },
  critical: { fg: "#111827", bg: "#e5e7eb", border: "#6b7280" },
} as const;

export function resolveTonePalette(inkSaver?: boolean) {
  return inkSaver ? TONE_INK_SAVER : TONE_COLOR;
}

export type Tone = "ok" | "warn" | "critical";

/** path โลโก้กลาง (public/semed-logo.png) ให้ทุกเทมเพลตอ้างอิงที่เดียว */
export const LOGO_SRC = "/semed-logo.png";
