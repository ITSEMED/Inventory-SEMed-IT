/**
 * แพ็กเกจเสริมของลิขสิทธิ์ (SoftwareLicenseAddon) และสิทธิ์/ราคารวมของแผนหนึ่ง — สูตรแหล่งเดียว
 * pure TS (ไม่ import prisma) ใช้ได้ทั้งหน้าทะเบียน หน้ารายละเอียด รายงานตรวจ และเทสต์
 *
 * แพ็กเสริมชนิด "seats" บวกที่นั่งเข้าแผนที่ผูก ใช้ร่วมกัน (ไม่แยกโควต้าเหมือนแผนย่อย)
 * ราคาต่อที่นั่งของแผนที่มีแพ็กเสริม = ค่าต่อปีรวม ÷ สิทธิ์รวม (ผู้ใช้ตัดสิน 2569-10-28 — ไม่รู้ว่าใครนั่งแพ็กไหน)
 * ยอดเงินทุกตัวเป็น "ก่อน VAT" — ราคาที่กรอกแบบรวม VAT ถูกหารออกด้วย exVat()
 * วันที่เป็นข้อความ yyyy-mm-dd (เทียบแบบข้อความได้)
 */
import { annualCost, costBase, exVat, type CostInput } from "./annual-cost";

export type AddonKind = "seats" | "other";
export type AddonCycle = "free" | "once" | "annual" | "monthly";
export type AddonPriceMode = "flat" | "unit";

export type AddonRow = {
  id: number;
  licenseId: number;
  name: string;
  kind: AddonKind;
  quantity: number | null;
  unit: string | null;
  billingCycle: AddonCycle;
  priceMode: AddonPriceMode;
  price: number | null;
  priceIncludesVat: boolean;
  startISO: string | null;
  /** วันหมดอายุของแพ็กเสริมเอง (ใช้เมื่อ followMainExpiry = false) */
  expiryISO: string | null;
  followMainExpiry: boolean;
  notes: string | null;
};

export const ADDON_CYCLE_TH: Record<AddonCycle, string> = { free: "ไม่มีค่าใช้จ่าย", once: "ครั้งเดียว", annual: "รายปี", monthly: "รายเดือน" };

/** ยอดต่อหนึ่งรอบบิล ก่อน VAT · 0 = ไม่มีค่าใช้จ่ายหรือไม่รู้ราคา */
export function addonBase(a: Pick<AddonRow, "billingCycle" | "priceMode" | "price" | "quantity" | "priceIncludesVat">): number {
  if (a.billingCycle === "free" || a.price == null) return 0;
  const raw = a.priceMode === "unit" ? a.price * (a.quantity ?? 0) : a.price;
  return exVat(raw, a.priceIncludesVat);
}
/** ค่าต่อปีก่อน VAT · null = ไม่ใช่ค่าใช้จ่ายรายปี (ฟรี/จ่ายครั้งเดียว/ไม่รู้ราคา) */
export function addonYearly(a: Parameters<typeof addonBase>[0]): number | null {
  const base = addonBase(a);
  if (!base) return null;
  return a.billingCycle === "monthly" ? base * 12 : a.billingCycle === "annual" ? base : null;
}
/** จ่ายครั้งเดียวก่อน VAT · null = ไม่ใช่ */
export function addonOneTime(a: Parameters<typeof addonBase>[0]): number | null {
  const base = addonBase(a);
  return a.billingCycle === "once" && base ? base : null;
}
/** วันหมดอายุที่มีผลจริง · null = ไม่มีวันหมดอายุ */
export const addonEndISO = (a: Pick<AddonRow, "followMainExpiry" | "expiryISO">, mainEndISO: string | null) => (a.followMainExpiry ? mainEndISO : a.expiryISO);
/** ยังมีผลอยู่ — หมดอายุแล้วไม่นับที่นั่ง/ค่าใช้จ่าย (แพ็กที่หมดพร้อมแผนหลัก แผนหลักหมดเมื่อไรก็หมดด้วย) */
export function addonActive(a: Pick<AddonRow, "followMainExpiry" | "expiryISO">, mainEndISO: string | null, todayISO: string): boolean {
  const end = addonEndISO(a, mainEndISO);
  return end == null || end >= todayISO;
}

export type PlanCostInput = CostInput & {
  /** วันหมดอายุของแผน yyyy-mm-dd */
  endISO: string | null;
  addons: AddonRow[];
};

export type PlanCost = {
  /** สิทธิ์รวม (แผน + แพ็กเสริมที่ยังมีผล) · null = ไม่ได้ระบุจำนวนสิทธิ์ */
  total: number | null;
  /** สิทธิ์ของแผนเอง (ไม่รวมแพ็กเสริม) */
  baseTotal: number | null;
  /** ที่นั่งที่แพ็กเสริมเพิ่มให้ */
  extraSeats: number;
  /** ค่าต่อปีรวมก่อน VAT · null = ไม่มีค่าใช้จ่ายรายปี */
  yearly: number | null;
  /** ค่าต่อปีของแผนเอง */
  baseYearly: number | null;
  /** ค่าต่อปีของแพ็กเสริมรวมกัน */
  addonYearly: number | null;
  /** จ่ายครั้งเดียวรวม (ซื้อขาด + แพ็กเสริมแบบครั้งเดียว) */
  oneTime: number | null;
  /** ราคาต่อที่นั่งต่อปี ใช้คิดค่าใช้จ่ายรายแผนก */
  perSeatYear: number | null;
  /** แพ็กเสริมที่ยังมีผล */
  active: AddonRow[];
};

const sumOrNull = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) : null;
};

export function planCost(p: PlanCostInput, todayISO: string): PlanCost {
  const active = p.addons.filter((a) => addonActive(a, p.endISO, todayISO));
  const extraSeats = active.reduce((s, a) => s + (a.kind === "seats" ? a.quantity ?? 0 : 0), 0);
  const baseTotal = p.totalSeats ?? null;
  const total = baseTotal == null && extraSeats === 0 ? null : (baseTotal ?? 0) + extraSeats;
  const baseYearly = annualCost(p);
  const addonYearlySum = sumOrNull(active.map(addonYearly));
  const yearly = sumOrNull([baseYearly, addonYearlySum]);
  const baseOneTime = p.billingCycle === "perpetual" ? costBase(p) || null : null;
  const oneTime = sumOrNull([baseOneTime, ...active.map(addonOneTime)]);

  let perSeatYear: number | null;
  if (active.length > 0) {
    perSeatYear = yearly != null && total ? yearly / total : null;
  } else {
    // ไม่มีแพ็กเสริม: ราคาต่อที่นั่งที่กรอก หรือราคาเหมา ÷ จำนวนที่นั่ง (สูตรเดิมของหน้าทะเบียน)
    const per = p.pricePerSeat != null ? Number(p.pricePerSeat) : p.purchasePrice != null && p.totalSeats ? Number(p.purchasePrice) / p.totalSeats : null;
    const perEx = per == null ? null : exVat(per, p.includesVat);
    perSeatYear = perEx == null ? null : p.billingCycle === "monthly" ? perEx * 12 : p.billingCycle === "annual" ? perEx : null;
  }
  return { total, baseTotal, extraSeats, yearly, baseYearly, addonYearly: addonYearlySum, oneTime, perSeatYear, active };
}

/** สิทธิ์รวมของแผน (ที่นั่งของแผน + แพ็กเสริมเพิ่มที่นั่งที่ยังมีผล) — สำหรับจุดที่ไม่ต้องการราคา (รายงานตรวจ โควต้าคีย์ สุขภาพข้อมูล) */
export const entitledWithAddons = (totalSeats: number | null, endISO: string | null, addons: AddonRow[], todayISO: string) =>
  planCost({ pricePerSeat: null, totalSeats, purchasePrice: null, billingCycle: null, endISO, addons }, todayISO).total;

/** แถวจาก Prisma (Decimal/Date) → AddonRow (ตัวเลข/ข้อความ ส่งลง client ได้) — @db.Date เก็บเที่ยงคืน UTC ตัดส่วนวันที่ได้ตรง ๆ */
export function toAddonRow(r: {
  id: number; licenseId: number; name: string; kind: string; quantity: number | null; unit: string | null; billingCycle: string;
  priceMode: string; price: { toString(): string } | null; priceIncludesVat: boolean; startDate: Date | null; expiryDate: Date | null;
  followMainExpiry: boolean; notes: string | null;
}): AddonRow {
  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  return {
    id: r.id, licenseId: r.licenseId, name: r.name,
    kind: r.kind === "seats" ? "seats" : "other",
    quantity: r.quantity, unit: r.unit,
    billingCycle: (["free", "once", "annual", "monthly"] as const).find((c) => c === r.billingCycle) ?? "free",
    priceMode: r.priceMode === "unit" ? "unit" : "flat",
    price: r.price != null ? Number(r.price.toString()) : null,
    priceIncludesVat: r.priceIncludesVat,
    startISO: iso(r.startDate), expiryISO: iso(r.expiryDate), followMainExpiry: r.followMainExpiry, notes: r.notes,
  };
}

/** ป้ายสั้นของแพ็กเสริม เช่น "+10 ที่นั่ง" · "25 ช่องทาง" · null = ไม่ได้ระบุจำนวน */
export function addonTag(a: Pick<AddonRow, "kind" | "quantity" | "unit">): string | null {
  if (a.quantity == null) return null;
  return a.kind === "seats" ? `+${a.quantity} ที่นั่ง` : `${a.quantity}${a.unit ? ` ${a.unit}` : ""}`;
}
