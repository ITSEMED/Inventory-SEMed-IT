/**
 * ย้ายที่ตั้งภายในองค์กร (สาขา/จุดติดตั้ง) — ตรรกะล้วน ไม่มี Prisma/IO
 *
 * เครื่องประจำคลินิกส่วนใหญ่ไม่มีคนถือ รู้แค่ว่าอยู่สาขาไหน จุดไหน (เคาน์เตอร์ลงทะเบียน ห้องหมอ ห้องแลป)
 * เดิมแก้ช่อง "สาขา"/"ที่ตั้ง" ในฟอร์มแก้ไขแล้วไม่เหลือร่องรอยเลย ทั้งในประวัติของเครื่องและ audit log
 * จึงลงเป็น movement ชนิด `relocate` — แยกจาก `transfer` (เปลี่ยนผู้ถือ) เพราะหลายจุดอ่าน `transfer`
 * เป็นการเปลี่ยนคนถือ (ช่วงการใช้งาน, ชื่อผู้เบิกที่พิมพ์เอง) และแยกจาก `transfer_out` (โอนออกนอกองค์กร)
 */

/** asset_movements.from_location / to_location เป็น VarChar(100) */
const LOCATION_MAX = 100;

const clean = (v: string | null | undefined): string | null => {
  const s = (v ?? "").trim();
  return s ? s : null;
};

/** "สาขา · จุดติดตั้ง" — ส่วนที่ไม่มีค่าไม่ใส่ · ไม่มีทั้งคู่ = null */
export function placeText(siteName: string | null | undefined, location: string | null | undefined): string | null {
  const s = [clean(siteName), clean(location)].filter(Boolean).join(" · ");
  return s ? s.slice(0, LOCATION_MAX) : null;
}

export type RelocationSide = { siteId: number | null; siteName: string | null; location: string | null };

/**
 * รายการ movement ที่ต้องลงเมื่อสาขาหรือจุดติดตั้งเปลี่ยน — null เมื่อไม่มีอะไรย้าย
 * (ต่างกันแค่ช่องว่างหัวท้ายไม่นับว่าย้าย)
 */
export function relocationMovement(before: RelocationSide, after: RelocationSide): { fromLocation: string | null; toLocation: string | null; notes: string } | null {
  const siteChanged = before.siteId !== after.siteId;
  const locChanged = clean(before.location) !== clean(after.location);
  if (!siteChanged && !locChanged) return null;
  const notes = siteChanged
    ? `ย้ายสาขา: ${clean(before.siteName) ?? "(ไม่ระบุ)"} → ${clean(after.siteName) ?? "(ไม่ระบุ)"}`
    : `ย้ายจุดติดตั้ง: ${clean(before.location) ?? "(ไม่ระบุ)"} → ${clean(after.location) ?? "(ไม่ระบุ)"}`;
  return {
    fromLocation: placeText(before.siteName, before.location),
    toLocation: placeText(after.siteName, after.location),
    notes,
  };
}
