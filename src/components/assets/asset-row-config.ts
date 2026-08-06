import type { AssetRow } from "./asset-list-table";
import { TH_TIME_ZONE } from "@/lib/utils";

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
/** ครบกำหนดภายใน N วัน (หรือเลยแล้ว) */
const dueWithin = (d: string | Date | null | undefined, days: number): boolean => {
  if (!d) return false;
  const t = new Date(d).getTime();
  return Number.isFinite(t) && t < Date.now() + days * 86400000;
};

/** คลังกฎ "ต้องดูแล" ที่ใช้ซ้ำได้ทุกหมวด */
export const CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr" | "batteryDue", CareRule> = {
  warrantyExpired: { key: "warrantyExpired", label: "ประกันหมดอายุ", tone: "red",    match: (r) => isExpired(r.warrantyEnd) },
  noEdr:           { key: "noEdr",           label: "ไม่มี EDR",     tone: "orange", match: (r) => r.edrInstalled === false },
  unassigned:      { key: "unassigned",      label: "ยังไม่ผูกผู้ใช้", tone: "slate",  match: (r) => !r.assignedEmployee },
  inRepair:        { key: "inRepair",        label: "กำลังซ่อม",     tone: "amber",  match: (r) => r.status === "repair" },
  batteryDue:      { key: "batteryDue",      label: "แบตครบกำหนด",   tone: "orange", match: (r) => dueWithin(r.upsNextBattery, 30) },
};

export function careCounts(rows: AssetRow[], rules: CareRule[]): Record<string, number> {
  const c: Record<string, number> = Object.fromEntries(rules.map((x) => [x.key, 0]));
  for (const r of rows) for (const rule of rules) if (rule.match(r)) c[rule.key]++;
  return c;
}

/** helper สร้างชิปจากค่าที่มี (ตัด null/ว่างทิ้ง) */
const chip = (label: string | null | undefined, tone: ChipTone = "neutral"): Chip | null =>
  label ? { label, tone } : null;
const chips = (...xs: (Chip | null)[]): Chip[] => xs.filter((x): x is Chip => x !== null);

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

  monitor: {
    typeBadge: (r) => r.screenSize ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.parentAsset ? `→ ${r.parentAsset.assetId}` : null)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  peripheral: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  accessory: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  ups: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.serialNo), chip(r.upsNextBattery ? `แบตครบ ${fmtDate(r.upsNextBattery)}` : null, dueWithin(r.upsNextBattery, 30) ? "bad" : "neutral")),
    care: [CARE.warrantyExpired, CARE.batteryDue, CARE.inRepair],
  },

  mobile: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => chips(chip(r.phoneNumber), chip(r.simPackage), chip(r.imei ? `IMEI ${r.imei}` : null)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  phone: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deskPhoneNumber ? `โต๊ะ ${r.deskPhoneNumber}` : null), chip(r.deviceName)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  tablet: {
    typeBadge: (r) => r.numberLabel ?? null,
    chips: (r) => chips(chip(r.phoneNumber), chip(r.imei ? `IMEI ${r.imei}` : null)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  // อุปกรณ์โครงสร้างพื้นฐาน — ไม่มีผู้ถือครองรายคน จึงไม่ใส่ care "ยังไม่ผูกผู้ใช้"
  accesscontrol: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.label), chip(r.ipAddress ? `IP ${r.ipAddress}` : null), chip(r.deviceNumber != null ? `#${r.deviceNumber}` : null)),
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  network: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.ipAddress ? `IP ${r.ipAddress}` : null)),
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  ap: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.ipAddress ? `IP ${r.ipAddress}` : null)),
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  generic: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },
};

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
