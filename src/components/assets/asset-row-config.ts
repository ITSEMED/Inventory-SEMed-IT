import type { AssetRow } from "./asset-list-table";

export type ChipTone = "neutral" | "good" | "bad";
export type Chip = { label: string; tone: ChipTone };
export type CareTone = "red" | "orange" | "slate" | "amber";
export type CareRule = { key: string; label: string; tone: CareTone; match: (r: AssetRow) => boolean };
export type RowConfig = {
  typeBadge?: (r: AssetRow) => string | null;
  chips: (r: AssetRow) => Chip[];
  care: CareRule[];
};

/** variant ของ asset-list-table — นิยามซ้ำเป็น string union ที่นี่เพื่อเลี่ยง import วน */
export type RowVariant =
  | "computer" | "monitor" | "peripheral" | "accessory" | "ups"
  | "mobile" | "phone" | "tablet" | "accesscontrol" | "network" | "ap" | "generic";

const isExpired = (d: string | Date | null | undefined): boolean => {
  if (!d) return false;
  const t = new Date(d).getTime();
  return Number.isFinite(t) && t < Date.now();
};

/** คลังกฎ "ต้องดูแล" ที่ใช้ซ้ำได้ทุกหมวด (รอบสองหยิบจากตรงนี้) */
export const CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr", CareRule> = {
  warrantyExpired: { key: "warrantyExpired", label: "ประกันหมดอายุ", tone: "red",    match: (r) => isExpired(r.warrantyEnd) },
  noEdr:           { key: "noEdr",           label: "ไม่มี EDR",     tone: "orange", match: (r) => r.edrInstalled === false },
  unassigned:      { key: "unassigned",      label: "ยังไม่ผูกผู้ใช้", tone: "slate",  match: (r) => !r.assignedEmployee },
  inRepair:        { key: "inRepair",        label: "กำลังซ่อม",     tone: "amber",  match: (r) => r.status === "repair" },
};

export function careCounts(rows: AssetRow[], rules: CareRule[]): Record<string, number> {
  const c: Record<string, number> = Object.fromEntries(rules.map((x) => [x.key, 0]));
  for (const r of rows) for (const rule of rules) if (rule.match(r)) c[rule.key]++;
  return c;
}

export const ROW_CONFIG: Partial<Record<RowVariant, RowConfig>> = {
  computer: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => {
      const out: Chip[] = [];
      if (r.deviceName) out.push({ label: r.deviceName, tone: "neutral" });
      if (r.osLicenseType) out.push({ label: `OS ${r.osLicenseType}`, tone: "neutral" });
      if (r.edrInstalled === true) out.push({ label: "EDR", tone: "good" });
      else if (r.edrInstalled === false) out.push({ label: "ไม่มี EDR", tone: "bad" });
      return out;
    },
    care: [CARE.warrantyExpired, CARE.noEdr, CARE.unassigned, CARE.inRepair],
  },
};
