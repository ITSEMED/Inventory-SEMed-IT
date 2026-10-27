/**
 * ประมาณปีที่ซื้อเครื่อง — ใช้ร่วมกันระหว่าง /budget/replacement และ /reports/lifecycle (แหล่งเดียว)
 *
 * ทำไมต้องประมาณ: Asset.dateAdded ของข้อมูลชุดแรกเป็นวันลงทะเบียน ไม่ใช่วันซื้อ (ตรวจ 2569-10-27: คอมมีแค่
 * 51/191 เครื่อง อายุสูงสุด 1.8 ปี) แต่ช่อง CPU ในทะเบียนคอมกรอกไว้เกือบครบ จึงเดาปีจากรุ่น CPU ได้
 * สเปก: docs/superpowers/specs/2026-10-27-replacement-planner-design.md §2
 */

export type AgeSource = "manual" | "bios" | "cpu" | "warranty" | "added";

/** รุ่น Intel Core (เลขรุ่นที่ 2–14) → ปีที่ออกขาย */
const INTEL_CORE_GEN: Record<number, number> = {
  2: 2011, 3: 2012, 4: 2013, 5: 2015, 6: 2015, 7: 2017, 8: 2018, 9: 2019,
  10: 2020, 11: 2021, 12: 2022, 13: 2023, 14: 2024,
};
/** หลักแรกของเลขรุ่น AMD Ryzen → ปี */
const RYZEN_SERIES: Record<number, number> = { 1: 2017, 2: 2018, 3: 2019, 4: 2020, 5: 2021, 6: 2022, 7: 2023, 8: 2024, 9: 2024 };
/** Pentium/Celeron: ตัวอักษรนำหน้า + หลักแรกของเลขรุ่น → ปี ("" = ไม่มีตัวอักษร เช่น 2020M) */
const PENTIUM_CELERON: Record<string, number> = {
  T4: 2009, "2": 2012, G2: 2012, G3: 2014, G4: 2015, G5: 2018, G6: 2020, J3: 2016, J4: 2017, N3: 2015, N4: 2017,
};
const XEON_E3_V: Record<number, number> = { 1: 2011, 2: 2012, 3: 2013, 4: 2014, 5: 2015, 6: 2017 };
/** Xeon Scalable: หลักที่สองของเลขรุ่น (4314 → 3) = รุ่นที่ → ปี */
const XEON_SCALABLE_GEN: Record<number, number> = { 1: 2017, 2: 2019, 3: 2021, 4: 2023, 5: 2024 };
const AMD_A_SERIES: Record<number, number> = { 6: 2013, 7: 2014, 8: 2015, 9: 2016 };

/** ปีที่ CPU รุ่นนั้นออกขาย จากชื่อที่พิมพ์ไว้ในทะเบียน (ตัวพิมพ์/ช่องว่าง/(R)(TM) ไม่เป็นระเบียบ) · แปลงไม่ได้ → null */
export function cpuReleaseYear(text: string | null | undefined): number | null {
  if (!text) return null;
  const s = text.replace(/\((?:R|TM)\)/gi, " ").replace(/\s+/g, " ").trim();
  let m: RegExpMatchArray | null;

  if (/\bCore 2 (?:Duo|Quad)\b/i.test(s)) return 2008;
  if (/\bCore Ultra [579] \d{3}/i.test(s)) return 2024;

  // Intel Core i3/i5/i7/i9 — "i5-1135G7", "i5 13420H", "i3 i3-1115G4"
  m = s.match(/\bi[3579][\s-]+(\d{4,5})[A-Z]{0,2}\d?\b/i) ?? s.match(/\bi[3579]-(\d{4,5})/i);
  if (m) {
    const d = m[1];
    const gen = d.length === 5 || d[0] === "1" ? Number(d.slice(0, 2)) : Number(d[0]);
    return INTEL_CORE_GEN[gen] ?? null;
  }

  m = s.match(/\bRyzen [3579] (\d)\d{3}/i);
  if (m) return RYZEN_SERIES[Number(m[1])] ?? null;

  if (/\bAthlon Silver 3\d{3}/i.test(s)) return 2020;

  m = s.match(/\bA\d{1,2}-(\d)\d{3}\b/i);
  if (m) return AMD_A_SERIES[Number(m[1])] ?? null;

  m = s.match(/\b(?:Pentium|Celeron)(?: Gold| Silver)? ([GJNT]?)(\d)\d{2,3}[A-Z]?\b/i);
  if (m) {
    const prefix = m[1].toUpperCase();
    // Celeron G5xx/G4xx 3 หลัก (Sandy Bridge, 2011) — คนละรุ่นกับ G4xxx 4 หลัก
    if (prefix === "G" && /\b[GJNT]\d{3}\b/i.test(s)) return 2011;
    // Celeron G49xx (Coffee Lake, 2018–19) ขึ้นต้น G4 เหมือน Pentium G4400 (Skylake, 2015)
    if (/\bCeleron G49\d{2}/i.test(s)) return 2019;
    return PENTIUM_CELERON[prefix + m[2]] ?? null;
  }

  m = s.match(/\bXeon E3-\d{4} v(\d)/i);
  if (m) return XEON_E3_V[Number(m[1])] ?? null;

  m = s.match(/\bXeon (?:Bronze|Silver|Gold|Platinum) \d(\d)\d{2}/i);
  if (m) return XEON_SCALABLE_GEN[Number(m[1])] ?? null;

  return null;
}

/** วันที่ BIOS ใหม่กว่าปีของ CPU เกินนี้ = น่าจะอัปเดต BIOS ทีหลัง ไม่ใช่วันผลิตเครื่อง */
const BIOS_AFTER_CPU_MAX_YEARS = 3;
/** BIOS เก่ากว่าปีของ CPU เกินนี้ = เป็นไปไม่ได้จริง (VM รายงานวันที่ BIOS ตายตัว / BIOS ค่าโรงงาน) — ยอมแค่ 1 ปี
 *  เพราะ BIOS ของรุ่นใหม่ออกก่อนวันวางขาย CPU ได้ */
const BIOS_BEFORE_CPU_MAX_YEARS = 1;
/** เครื่องมักถูกซื้อหลังรุ่น CPU ออกขายราว 1 ปี */
const CPU_PURCHASE_LAG_YEARS = 1;

const yearOfISO = (iso: string | null): number | null => {
  const m = iso?.match(/^(\d{4})-/);
  return m ? Number(m[1]) : null;
};

/** ปีที่ซื้อ (ค.ศ.) — ใช้แหล่งแรกที่ได้ค่า: กรอกเอง → BIOS/CPU → วันหมดประกัน − ระยะประกัน → วันรับเข้า */
export function estimatePurchaseYear(i: {
  purchaseYear: number | null;
  biosYear: number | null;
  cpuText: string | null;
  warrantyEndISO: string | null;
  warrantyYears: number;
  dateAddedISO: string | null;
}): { year: number | null; source: AgeSource | null } {
  if (i.purchaseYear != null) return { year: i.purchaseYear, source: "manual" };
  const cpu = cpuReleaseYear(i.cpuText);
  const biosPlausible = i.biosYear != null && (cpu == null || (i.biosYear >= cpu - BIOS_BEFORE_CPU_MAX_YEARS && i.biosYear <= cpu + BIOS_AFTER_CPU_MAX_YEARS));
  if (biosPlausible) return { year: i.biosYear, source: "bios" };
  if (cpu != null) return { year: cpu + CPU_PURCHASE_LAG_YEARS, source: "cpu" };
  const w = yearOfISO(i.warrantyEndISO);
  if (w != null) return { year: w - i.warrantyYears, source: "warranty" };
  const added = yearOfISO(i.dateAddedISO);
  if (added != null) return { year: added, source: "added" };
  return { year: null, source: null };
}

/** อายุ (ปี ทศนิยม) นับจากกลางปีที่ซื้อถึงวันนี้ (yyyy-mm-dd ตามเวลาไทย) · ไม่ติดลบ */
export function ageFromYear(year: number | null, todayISO: string): number | null {
  if (year == null) return null;
  const [y, mo] = todayISO.split("-").map(Number);
  return Math.max(0, y + (mo - 1) / 12 - (year + 0.5));
}
