import type { PmItemKindValue } from "@/lib/pm-item-result";

/**
 * ตรรกะการแสดงผลของหน้าแม่แบบ Checklist (/pm/checklists) — ไม่แตะ Prisma/React · เทสต์ที่ pm-checklists-view.pure.test.ts
 *
 * แม่แบบหนึ่งชุด = ใบตรวจต้นฉบับของชนิดอุปกรณ์ + รอบ (CONTEXT.md "PM Checklist Template") หน้านี้ตอบ 3 เรื่อง:
 * ใบนี้ให้ช่างตรวจอะไร (groupSheet) · ข้อไหนช่างตอบเอง Agent ตรวจให้ หรือต้องวัดค่า (fingerprint) ·
 * แก้แล้วกระทบงานที่มีอยู่ไหม (เวอร์ชัน + จำนวนงานที่ใช้ มาจาก page.tsx ตรง ๆ)
 * หน้าจอ (components/pm/pm-checklists-nx.tsx, template-editor.tsx) ห้ามนับ/จัดกลุ่มเอง ให้เรียกจากที่นี่
 */

export type TemplateItemView = {
  kind: PmItemKindValue;
  label: string;
  unit: string | null;
  /** เกณฑ์ของข้อตัวเลข เป็นข้อความพร้อมแสดง (ว่าง = ไม่ตั้งด้านนั้น) */
  min: string;
  max: string;
  required: boolean;
  ruleKey: string | null;
};

export type TemplateView = {
  id: number;
  code: string;
  name: string;
  description: string;
  deviceType: string;
  cycle: string;
  version: number;
  isActive: boolean;
  /** จำนวนงาน PM (ที่ยังไม่ถูกลบ) ที่สร้างจากแม่แบบนี้ */
  usage: number;
  items: TemplateItemView[];
};

/** ชื่อสั้นของกฎที่ Agent ตรวจให้ — ใช้บนป้ายในใบตรวจ (ชื่อเต็มพร้อมเกณฑ์อยู่ที่ PM_RULE_DEFS ใน pm-auto-check.ts) */
const RULE_SHORT: Record<string, string> = {
  edr_installed: "มี EDR ติดตั้ง",
  disk_free_space: "พื้นที่ดิสก์คงเหลือ",
  os_patch_age: "อายุแพตช์ของระบบ",
  no_blacklisted_software: "ไม่มีซอฟต์แวร์ต้องห้าม",
  hardware_health: "สุขภาพฮาร์ดแวร์",
};
export const ruleShortLabel = (key: string) => RULE_SHORT[key] ?? key;

export const ITEM_KIND_LABEL: Record<Exclude<PmItemKindValue, "section">, string> = {
  passfail: "ผ่าน / ไม่ผ่าน / ไม่เกี่ยว",
  number: "ตัวเลข + เกณฑ์",
  text: "บันทึกข้อความ",
};

/** ข้อตรวจจริง (ไม่นับหัวข้อกลุ่ม) */
export const realItems = <T extends { kind: PmItemKindValue }>(items: T[]) => items.filter((i) => i.kind !== "section");

export type TemplateCounts = { items: number; required: number; sections: number; agent: number; numbers: number; texts: number; self: number };

export function countTemplate(items: Pick<TemplateItemView, "kind" | "required" | "ruleKey">[]): TemplateCounts {
  const real = realItems(items);
  const agent = real.filter((i) => i.ruleKey).length;
  const numbers = real.filter((i) => !i.ruleKey && i.kind === "number").length;
  const texts = real.filter((i) => !i.ruleKey && i.kind === "text").length;
  return {
    items: real.length,
    required: real.filter((i) => i.required).length,
    sections: items.length - real.length,
    agent, numbers, texts,
    self: real.length - agent - numbers - texts,
  };
}

/** ชนิดของช่องในแถบช่อง: self ช่างตอบเอง · agent Agent ตรวจให้ · number วัดค่า มีเกณฑ์ · text ข้อความ */
export type FingerprintCell = { type: "self" | "agent" | "number" | "text"; optional: boolean } | { type: "gap" };

/**
 * แถบช่องของแม่แบบ: 1 ช่อง = 1 ข้อตรวจ ตามลำดับในใบ มีขีดคั่นระหว่างหัวข้อกลุ่ม
 * ข้อที่ผูกกฎของ Agent เป็น "agent" ไม่ว่าชนิดข้อจะเป็นอะไร (สิ่งที่คนอยากรู้คือ ใครเป็นคนตอบ)
 */
export function fingerprint(items: Pick<TemplateItemView, "kind" | "required" | "ruleKey">[]): { cells: FingerprintCell[]; label: string } {
  const cells: FingerprintCell[] = [];
  for (const i of items) {
    if (i.kind === "section") {
      // ไม่ใส่ขีดนำหน้าข้อแรก และไม่ใส่ขีดซ้อนกันเมื่อหัวข้อกลุ่มว่าง
      if (cells.length && cells[cells.length - 1].type !== "gap") cells.push({ type: "gap" });
      continue;
    }
    cells.push({ type: i.ruleKey ? "agent" : i.kind === "number" ? "number" : i.kind === "text" ? "text" : "self", optional: !i.required });
  }
  if (cells.length && cells[cells.length - 1].type === "gap") cells.pop();
  const c = countTemplate(items);
  const parts = [`ช่างตอบเอง ${c.self}`];
  if (c.agent) parts.push(`Agent ตรวจให้ ${c.agent}`);
  if (c.numbers) parts.push(`วัดค่า ${c.numbers}`);
  if (c.texts) parts.push(`ข้อความ ${c.texts}`);
  return { cells, label: `${c.items} ข้อ: ${parts.join(" · ")}` };
}

export type SheetItem = TemplateItemView & { no: number };
export type SheetGroup = { title: string | null; items: SheetItem[] };

/** จัดข้อตรวจเป็นกลุ่มตามหัวข้อ (ข้อก่อนหัวข้อแรกอยู่ในกลุ่มที่ไม่มีชื่อ) เลขข้อนับต่อเนื่องทั้งใบ ไม่นับหัวข้อ */
export function groupSheet(items: TemplateItemView[]): SheetGroup[] {
  const groups: SheetGroup[] = [];
  let no = 0;
  for (const i of items) {
    if (i.kind === "section") {
      groups.push({ title: i.label, items: [] });
      continue;
    }
    if (!groups.length) groups.push({ title: null, items: [] });
    groups[groups.length - 1].items.push({ ...i, no: ++no });
  }
  return groups;
}

/** "เกณฑ์ 18–27 °C" — ด้านที่ไม่ตั้งแสดงเป็น — */
export function rangeText(i: Pick<TemplateItemView, "min" | "max" | "unit">): string {
  return `เกณฑ์ ${i.min || "—"}–${i.max || "—"}${i.unit ? ` ${i.unit}` : ""}`;
}

export type TemplateFilter = "all" | "yearly" | "monthly" | "agent" | "unused" | "off";
export const TEMPLATE_FILTERS: { key: TemplateFilter; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "yearly", label: "รายปี" },
  { key: "monthly", label: "รายเดือน" },
  { key: "agent", label: "มีข้อที่ Agent ตรวจให้" },
  { key: "unused", label: "ยังไม่มีงานใช้" },
  { key: "off", label: "ปิดใช้งาน" },
];

export function matchTemplateFilter(t: Pick<TemplateView, "cycle" | "usage" | "isActive" | "items">, f: TemplateFilter): boolean {
  if (f === "yearly" || f === "monthly") return t.cycle === f;
  if (f === "agent") return t.items.some((i) => i.kind !== "section" && i.ruleKey);
  if (f === "unused") return t.usage === 0;
  if (f === "off") return !t.isActive;
  return true;
}

/** ค้นจากรหัส ชื่อ และชื่อชนิดอุปกรณ์ (ไม่สนตัวพิมพ์) — `typeLabel` ส่งมาจากผู้เรียกเพราะป้ายอยู่ที่ pm-types.ts */
export function matchTemplateSearch(t: Pick<TemplateView, "code" | "name">, typeLabel: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || `${t.code} ${t.name} ${typeLabel}`.toLowerCase().includes(q);
}
