/**
 * Design token ชุดเดียวของ PDF ทั้งระบบ — สี/สเปซ/ชื่อองค์กร
 * เดิมค่าพวกนี้กระจายเป็น hex ซ้ำในหลายไฟล์ (report-document, form-document ต่างชุดกันด้วยซ้ำ)
 * และชื่อองค์กรก็ไม่ตรงกัน (report-specs.ts ใช้ "SEMed" แต่อีก ~13 หน้าพิมพ์เต็มว่า
 * "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT") — รวมไว้ที่นี่ที่เดียว แก้ที่เดียวมีผลทุกจุด
 */

/** ชื่อองค์กรที่ใช้พิมพ์บนเอกสารทุกฉบับ */
export const ORG = "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT";

/**
 * ค่าเดิมเป๊ะจาก report-document.tsx — ห้ามเปลี่ยนตัวเลข มิฉะนั้นรายงานที่ยังไม่อัปเกรด (28 จุดเรียกใช้)
 * จะหน้าตาเปลี่ยนไปทั้งที่ไม่ได้ตั้งใจแก้
 */
export const REPORT_COLOR = {
  accent: "#0891b2",
  ink: "#1f2937",
  muted: "#6b7280",
  line: "#e2e8f0",
  zebra: "#f8fafc",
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

function mixHex(a: string, b: string, t: number): string {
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
export const CHART_CATEGORICAL_COLOR = ["#0891b2", "#0d9488", "#6366f1", "#f59e0b", "#ef4444", "#8b5cf6", "#84cc16", "#ec4899"];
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
