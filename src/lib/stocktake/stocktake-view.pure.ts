/**
 * ตรรกะของหน้าตรวจนับทรัพย์สินประจำปี (ธีม nx แบบ A "เส้นทางเดินนับ" — docs/mockups/stocktake-nx-minimal.html)
 * แกนของหน้าคือ "จุดที่ต้องไป" = ที่ตั้งในทะเบียน (Asset.location) ไม่ใช่สาขา เพราะเกือบทุกเครื่องอยู่สาขาเดียว
 * ไฟล์นี้นับและจัดกลุ่มอย่างเดียว — กฎว่าตำแหน่งตรงหรือไม่ตรงตัดสินที่ recordScan (lib/actions/stocktake.ts) ที่เดียว
 */

/** ป้ายของกลุ่มเครื่องที่ทะเบียนยังไม่มีที่ตั้ง */
export const PLACE_UNSET_LABEL = "ยังไม่ระบุที่ตั้งในทะเบียน";

/** ค่าที่กรอกไว้แทนความว่าง — ไม่นับเป็นที่ตั้ง */
const BLANK_PLACE = new Set(["", "-", "n/a", "na"]);

/** ที่ตั้งในทะเบียนในรูปที่ใช้จัดกลุ่ม · null = ยังไม่ระบุ (ว่าง, "-", "N/A") — trim อย่างเดียวให้ตรงกับที่ recordScan เทียบ */
export function placeKeyOf(location: string | null | undefined): string | null {
  const v = location?.trim() ?? "";
  return BLANK_PLACE.has(v.toLowerCase()) ? null : v;
}

export type StocktakePlace = {
  /** null = กลุ่มที่ทะเบียนยังไม่ระบุที่ตั้ง */
  key: string | null;
  label: string;
  expected: number;
  counted: number;
  /** ในจำนวนที่นับแล้ว มีกี่เครื่องที่ตำแหน่งไม่ตรงกับทะเบียน */
  mismatch: number;
};

/** จุดที่ต้องไป เรียงจากจำนวนเครื่องมากไปน้อย กลุ่มที่ยังไม่ระบุที่ตั้งอยู่ท้ายเสมอ */
export function buildPlaces(
  assets: { id: number; location: string | null }[],
  countedIds: Iterable<number>,
  mismatchIds: Iterable<number>,
): StocktakePlace[] {
  const counted = new Set(countedIds);
  const mismatch = new Set(mismatchIds);
  const map = new Map<string, StocktakePlace>();
  for (const a of assets) {
    const key = placeKeyOf(a.location);
    const id = key ?? "\u0000";
    const p = map.get(id) ?? { key, label: key ?? PLACE_UNSET_LABEL, expected: 0, counted: 0, mismatch: 0 };
    p.expected += 1;
    if (counted.has(a.id)) {
      p.counted += 1;
      if (mismatch.has(a.id)) p.mismatch += 1;
    }
    map.set(id, p);
  }
  return [...map.values()].sort((a, b) =>
    (a.key === null ? 1 : 0) - (b.key === null ? 1 : 0) || b.expected - a.expected || a.label.localeCompare(b.label, "th"),
  );
}

/** ร้อยละที่นับแล้ว (ปัดเป็นจำนวนเต็ม) · ไม่มีเครื่องให้นับ = 0 */
export function countedPercent(counted: number, expected: number): number {
  return expected > 0 ? Math.round((counted / expected) * 100) : 0;
}

/** แถวตรงกับจุดที่เลือกหรือไม่ — เทียบด้วย placeKeyOf ทั้งสองฝั่ง */
export function isAtPlace(location: string | null | undefined, placeKey: string | null): boolean {
  return placeKeyOf(location) === placeKey;
}

/** จุดที่ยังนับไม่ครบ — ใช้เป็นปุ่มเลือกจุดในหน้าเดินนับ (ไม่รวมกลุ่มที่ยังไม่ระบุที่ตั้ง เพราะเลือกแล้วไม่ได้ชื่อจุด) */
export function placesLeft(places: StocktakePlace[]): StocktakePlace[] {
  return places.filter((p) => p.key !== null && p.counted < p.expected);
}
