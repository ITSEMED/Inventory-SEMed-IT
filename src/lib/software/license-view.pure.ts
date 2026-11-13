/**
 * ตรรกะของหน้าทะเบียนลิขสิทธิ์ `/software` (แบบ "ใบสิทธิ์") — pure TS ไม่ import prisma/server เพื่อให้เทสต์ได้
 * และให้ทั้งฝั่ง server (ประกอบข้อมูล) กับ client (กรอง/วาดแกนเวลา) เรียกชุดเดียวกัน
 *
 * ลิขสิทธิ์ 1 ใบ = สิทธิ์ที่ซื้อมา มี 3 แกน: กี่ที่นั่ง (แยกตามแผน) · มีผลตั้งแต่วันไหนถึงวันไหน · คีย์/ผู้ขาย
 * วันที่ทั้งหมดเป็นข้อความ yyyy-mm-dd และคิดแบบ UTC ล้วน — ผลไม่ขึ้นกับเขตเวลาของเครื่องที่รัน
 */

export type LicensePlan = {
  id: number;
  /** ชื่อแผน/รุ่น เช่น "Basic" · ใบที่มีแผนเดียวและไม่ได้ระบุรุ่นใช้ "ที่นั่ง" */
  name: string;
  used: number;
  /** null = ไม่ได้ระบุจำนวนสิทธิ์ · รวมที่นั่งจากแพ็กเสริมแล้ว (lib/software/addons.pure.ts) */
  total: number | null;
  /** สิทธิ์ของแผนเอง ไม่รวมแพ็กเสริม — ไม่ส่ง = ไม่มีแพ็กเสริม (ใช้วาดเส้นแบ่งในแถบสิทธิ์) */
  baseTotal?: number | null;
  /** ราคาต่อที่นั่งต่อปี (รายเดือนคูณ 12 แล้ว) · null = ไม่รู้ หรือซื้อขาด */
  perSeatYear: number | null;
};

export type LicenseCore = {
  id: number;
  cancelled: boolean;
  /** วันเริ่มสิทธิ์ (วันที่ซื้อ) yyyy-mm-dd */
  startISO: string | null;
  /** วันหมดอายุ yyyy-mm-dd · null = ไม่มีวันหมดอายุ (ซื้อขาด) */
  endISO: string | null;
  /** จำนวนวันถึงวันหมดอายุ คิดฝั่ง server ตามเวลาไทย · ติดลบ = หมดอายุแล้ว */
  daysToExpiry: number | null;
  /** ใกล้หมดอายุ = เหลือไม่เกินกี่วัน — policy.alertWindows.license (/settings/policies) ใส่ตอนสร้างฝั่ง server */
  expiringWindowDays: number;
  plans: LicensePlan[];
  /** ค่าลิขสิทธิ์ต่อปีรวมทุกแผน · null = ไม่มีค่าใช้จ่ายรายปี */
  yearly: number | null;
};

export type LicenseFilter = "all" | "over" | "expired" | "expiring" | "cancelled";
export type LicenseVerdictKind = "cancelled" | "expired" | "over" | "expiring" | "ok";

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

export const usedSeats = (l: LicenseCore) => sum(l.plans, (p) => p.used);
/** สิทธิ์รวม — null เมื่อไม่มีแผนไหนระบุจำนวนสิทธิ์เลย */
export function entitledSeats(l: LicenseCore): number | null {
  const known = l.plans.filter((p) => p.total != null);
  return known.length ? sum(known, (p) => p.total ?? 0) : null;
}
/** ใช้เกินสิทธิ์กี่ที่นั่ง (นับรายแผน — แผนหนึ่งว่างชดเชยอีกแผนที่เกินไม่ได้) */
export const overBy = (l: LicenseCore) => sum(l.plans, (p) => (p.total != null ? Math.max(0, p.used - p.total) : 0));
export const freeSeats = (l: LicenseCore) => sum(l.plans, (p) => (p.total != null ? Math.max(0, p.total - p.used) : 0));

export const isExpired = (l: LicenseCore) => !l.cancelled && l.daysToExpiry != null && l.daysToExpiry < 0;
export const isExpiring = (l: LicenseCore) => !l.cancelled && l.daysToExpiry != null && l.daysToExpiry >= 0 && l.daysToExpiry <= l.expiringWindowDays;
export const isOver = (l: LicenseCore) => !l.cancelled && overBy(l) > 0;

export function matchesLicenseFilter(l: LicenseCore, mode: LicenseFilter): boolean {
  if (mode === "cancelled") return l.cancelled;
  if (mode === "over") return isOver(l);
  if (mode === "expired") return isExpired(l);
  if (mode === "expiring") return isExpiring(l);
  return true;
}

/** สถานะสิทธิ์ของใบ — เรียงตามความร้ายแรง: หมดอายุ > ใช้เกินสิทธิ์ > ใกล้หมดอายุ > อยู่ในสิทธิ์ */
export function licenseVerdict(l: LicenseCore): { kind: LicenseVerdictKind; label: string } {
  if (l.cancelled) return { kind: "cancelled", label: "ยกเลิกการใช้งานแล้ว" };
  if (isExpired(l)) return { kind: "expired", label: `สิทธิ์หมดอายุแล้ว ${-(l.daysToExpiry ?? 0)} วัน` };
  if (isOver(l)) return { kind: "over", label: `ใช้เกินสิทธิ์ ${overBy(l)} ที่นั่ง` };
  if (isExpiring(l)) return { kind: "expiring", label: "อยู่ในสิทธิ์ · ใกล้หมดอายุ" };
  return { kind: "ok", label: "อยู่ในสิทธิ์" };
}

export type LicenseSummary = {
  /** ใบที่ยังใช้งาน (ไม่นับที่ยกเลิก) */
  active: number;
  /** ใบที่อยู่ในสิทธิ์และยังไม่หมดอายุ */
  inRights: number;
  over: number;
  expired: number;
  expiring: number;
  /** วันที่เหลือถึงการต่ออายุครั้งถัดไป · null = ไม่มีใบที่มีวันหมดอายุข้างหน้า */
  nextRenewalDays: number | null;
  yearlyTotal: number;
  used: number;
  entitled: number;
  free: number;
  /** มูลค่าต่อปีของสิทธิ์ที่ซื้อแล้วยังว่าง (เฉพาะใบที่จ่ายรายรอบ) */
  freeCostYear: number;
};

/** สรุปของทั้งทะเบียน — ใบที่ยกเลิกแล้วไม่นับในยอดใด ๆ */
export function summarizeLicenses(all: LicenseCore[]): LicenseSummary {
  const act = all.filter((l) => !l.cancelled);
  const bad = act.filter((l) => isExpired(l) || isOver(l));
  const ahead = act.map((l) => l.daysToExpiry).filter((d): d is number => d != null && d >= 0);
  return {
    active: act.length,
    inRights: act.length - bad.length,
    over: act.filter(isOver).length,
    expired: act.filter(isExpired).length,
    expiring: act.filter(isExpiring).length,
    nextRenewalDays: ahead.length ? Math.min(...ahead) : null,
    yearlyTotal: sum(act, (l) => l.yearly ?? 0),
    used: sum(act, usedSeats),
    entitled: sum(act, (l) => entitledSeats(l) ?? 0),
    free: sum(act, freeSeats),
    freeCostYear: sum(act, (l) => sum(l.plans, (p) => (p.total != null && p.perSeatYear != null ? Math.max(0, p.total - p.used) * p.perSeatYear : 0))),
  };
}

// ── แกนเวลาของอายุสิทธิ์ ──

const DAY = 86_400_000;
const TH_MONTH_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const ms = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** "2027-04-02" → "2 เม.ย. 70" (ป้ายสั้นบนแกนเวลา) */
export function shortThaiDate(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${TH_MONTH_SHORT[Number(iso.slice(5, 7)) - 1]} ${String(Number(iso.slice(0, 4)) + 543).slice(2)}`;
}

export type TermWindow = { startMs: number; endMs: number; todayPct: number; ticks: { pct: number; label: string }[] };

/**
 * ช่วงเวลาที่แกนอายุสิทธิ์แสดง: จากวันเริ่มสิทธิ์ที่เก่าสุด (ย้อนไม่เกิน 400 วัน อย่างน้อย 90 วัน) ถึงวันหมดอายุที่ไกลสุด
 * (อย่างน้อย 120 วันข้างหน้า) · ขีดเดือนวางให้ได้ไม่เกิน ~7 ป้าย (อย่างน้อยทุก 2 เดือน) ป้ายจะได้ไม่ทับกันในการ์ดแคบ
 */
export function termWindow(all: Pick<LicenseCore, "startISO" | "endISO">[], todayISO: string): TermWindow {
  const today = ms(todayISO);
  const dated = all.filter((l) => l.endISO);
  const starts = dated.filter((l) => l.startISO).map((l) => ms(l.startISO as string));
  const ends = dated.map((l) => ms(l.endISO as string));
  const startMs = Math.max(Math.min(...starts, today - 90 * DAY), today - 400 * DAY);
  const endMs = Math.max(...ends, today + 120 * DAY);
  const span = endMs - startMs;
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - startMs) / span) * 100));
  const step = Math.max(2, Math.ceil(span / DAY / 30.4 / 7));
  const ticks: TermWindow["ticks"] = [];
  const first = new Date(startMs);
  let y = first.getUTCFullYear();
  let m = first.getUTCMonth() + 1; // เดือนถัดจากเดือนที่ช่วงเริ่ม
  for (let k = 0; ; k++, m++) {
    if (m > 11) { m = 0; y++; }
    const t = Date.UTC(y, m, 1);
    if (t >= endMs) break;
    if (k % step === 0) ticks.push({ pct: pct(t), label: `${TH_MONTH_SHORT[m]} ${String(y + 543).slice(2)}` });
  }
  return { startMs, endMs, todayPct: pct(today), ticks };
}

export type TermBar = {
  /** ตำแหน่งซ้ายและความกว้างของแถบ เป็น % ของแกน */
  left: number;
  width: number;
  /** ส่วนที่ยังเหลือ เป็น % ของความกว้างแถบ (ชิดขวา) · 0 = หมดอายุแล้วหรือไม่มีวันหมดอายุ */
  remainPct: number;
  expired: boolean;
  /** ไม่มีวันหมดอายุ — แถบยาวถึงสุดแกนแบบจางหาย */
  open: boolean;
};

export function termBar(l: Pick<LicenseCore, "startISO" | "endISO">, w: TermWindow, todayISO: string): TermBar {
  const span = w.endMs - w.startMs;
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - w.startMs) / span) * 100));
  const left = l.startISO ? pct(ms(l.startISO)) : 0;
  if (!l.endISO) return { left, width: 100 - left, remainPct: 0, expired: false, open: true };
  const end = pct(ms(l.endISO));
  const width = Math.max(0, end - left);
  const expired = ms(l.endISO) < ms(todayISO);
  const remainPct = expired || width === 0 ? 0 : Math.max(0, Math.min(100, ((end - w.todayPct) / width) * 100));
  return { left, width, remainPct, expired, open: false };
}

/** อายุสิทธิ์ผ่านไปแล้วกี่ % (สำหรับแถบอายุในใบ) · null = วาดไม่ได้ (ไม่มีวันเริ่มหรือวันหมดอายุ) */
export function termElapsedPct(l: Pick<LicenseCore, "startISO" | "endISO">, todayISO: string): number | null {
  if (!l.startISO || !l.endISO) return null;
  const s = ms(l.startISO);
  const e = ms(l.endISO);
  if (e <= s) return null;
  return Math.max(0, Math.min(100, ((ms(todayISO) - s) / (e - s)) * 100));
}

// ── รวมแผนย่อยเข้ากับใบแม่ ──

/**
 * รวมป้าย "ฐานที่ใช้นับที่นั่ง" ของหลายแผนเป็นข้อความเดียว — คำขึ้นต้นที่ซ้ำกันเขียนครั้งเดียว
 * ["พนักงานที่ใช้ M365 Basic", "พนักงานที่ใช้ M365 Standard"] → "พนักงานที่ใช้ M365 Basic / Standard"
 */
export function joinSeatBases(labels: string[]): string | null {
  const uniq = [...new Set(labels.map((s) => s.trim()).filter(Boolean))];
  if (uniq.length === 0) return null;
  if (uniq.length === 1) return uniq[0];
  const words = uniq.map((s) => s.split(" "));
  let n = 0;
  while (words.every((w) => w.length > n + 1 && w[n] === words[0][n])) n++;
  if (n === 0) return uniq.join(" · ");
  return `${words[0].slice(0, n).join(" ")} ${words.map((w) => w.slice(n).join(" ")).join(" / ")}`;
}

/**
 * ลิขสิทธิ์ที่ซื้อหลายแผนในซับสคริปชันเดียว (เช่น M365 Basic + Standard) แสดงเป็นใบเดียว แผนย่อยเป็นแถวในใบ
 * คืนลำดับเดิมของใบแม่ · แผนย่อยที่หาใบแม่ไม่เจอ (ใบแม่ถูกลบ) ขึ้นเป็นใบเดี่ยว ไม่หายไปจากทะเบียน
 */
export function groupLicensePlans<T extends { id: number; parentLicenseId: number | null }>(rows: T[]): { parent: T; children: T[] }[] {
  const ids = new Set(rows.map((r) => r.id));
  return rows
    .filter((r) => r.parentLicenseId == null || !ids.has(r.parentLicenseId))
    .map((parent) => ({ parent, children: rows.filter((c) => c.parentLicenseId === parent.id) }));
}

// ── บัญชีที่นั่งรายแผนก (หน้ารายละเอียดของใบ /software/[id]) ──

export const NO_DEPT_LABEL = "ไม่ระบุแผนก";

export type LedgerSeat = {
  kind: "employee" | "computer" | "manual";
  label: string;
  /** บรรทัดรองใต้ชื่อ — เครื่อง: ผู้ใช้ · ที่ตั้ง · ที่นั่งที่บันทึกมือ: หมายเหตุ */
  detail: string | null;
  dept: string | null;
  manualId?: number;
};
export type LedgerPlanInput = { name: string; total: number | null; perSeatYear: number | null; seats: LedgerSeat[] };

export type LedgerHolder = { label: string; detail: string | null; plan: number; manualId?: number };
export type LedgerRow = {
  key: string;
  name: string;
  /** จำนวนที่นั่งต่อแผน เรียงตามลำดับแผนของใบ */
  counts: number[];
  total: number;
  /** ค่าใช้จ่ายต่อปีของแถวนี้ · null = มีแผนที่ไม่รู้ราคาต่อที่นั่ง */
  costYear: number | null;
  holders: LedgerHolder[];
};
export type SeatLedger = {
  /** แผนกที่ถือที่นั่ง เรียงจากมากไปน้อย */
  rows: LedgerRow[];
  /** ที่นั่งที่บันทึกมือ (เมลกลาง ฯลฯ) — ไม่มีแผนก จึงเป็นแถวของตัวเอง · null = ไม่มี */
  manual: LedgerRow | null;
  /** สิทธิ์ที่ซื้อแล้วยังว่าง ต่อแผน */
  free: number[];
  freeTotal: number;
  freeCostYear: number | null;
  /** ใช้เกินสิทธิ์รวมกี่ที่นั่ง (นับรายแผน) */
  overBy: number;
  used: number;
  /** สิทธิ์รวม · null = มีแผนที่ไม่ได้ระบุจำนวนสิทธิ์ (ปิดบัญชีเทียบกับสิทธิ์ไม่ได้) */
  entitled: number | null;
};

function cost(counts: number[], plans: LedgerPlanInput[]): number | null {
  let total = 0;
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    const per = plans[i].perSeatYear;
    if (per == null) return null;
    total += counts[i] * per;
  }
  return total;
}

/**
 * สิทธิ์ที่ซื้อมาไปอยู่ที่แผนกไหนเท่าไร — 1 แถว = 1 แผนก · ปิดบัญชีด้วยที่นั่งที่ยังว่าง
 * (ใช้อยู่ + ยังว่าง = สิทธิ์ที่ซื้อ เมื่อไม่มีแผนไหนใช้เกินสิทธิ์)
 */
export function buildSeatLedger(plans: LedgerPlanInput[]): SeatLedger {
  const zero = () => plans.map(() => 0);
  const byDept = new Map<string, LedgerRow>();
  const manual: LedgerRow = { key: "__manual", name: "ที่นั่งที่บันทึกมือ", counts: zero(), total: 0, costYear: 0, holders: [] };
  plans.forEach((p, pi) => {
    for (const s of p.seats) {
      const holder: LedgerHolder = { label: s.label, detail: s.detail, plan: pi, ...(s.manualId != null ? { manualId: s.manualId } : {}) };
      if (s.kind === "manual") { manual.counts[pi]++; manual.total++; manual.holders.push(holder); continue; }
      const name = s.dept?.trim() || NO_DEPT_LABEL;
      let row = byDept.get(name);
      if (!row) { row = { key: name, name, counts: zero(), total: 0, costYear: 0, holders: [] }; byDept.set(name, row); }
      row.counts[pi]++; row.total++; row.holders.push(holder);
    }
  });
  const rows = [...byDept.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "th"));
  for (const r of [...rows, manual]) r.costYear = cost(r.counts, plans);
  const free = plans.map((p) => (p.total != null ? Math.max(0, p.total - p.seats.length) : 0));
  return {
    rows,
    manual: manual.total ? manual : null,
    free,
    freeTotal: free.reduce((s, n) => s + n, 0),
    freeCostYear: cost(free, plans),
    overBy: plans.reduce((s, p) => s + (p.total != null ? Math.max(0, p.seats.length - p.total) : 0), 0),
    used: plans.reduce((s, p) => s + p.seats.length, 0),
    entitled: plans.every((p) => p.total != null) ? plans.reduce((s, p) => s + (p.total ?? 0), 0) : null,
  };
}
