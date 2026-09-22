import type { Prisma } from "@prisma/client";

/**
 * "ของที่ใช้งานอยู่แต่ตามหาตัวไม่เจอ" — Business Rule 2 (ดู CLAUDE.md)
 *
 * กฎเดิมคือ `status=active AND assignedTo IS NULL` ซึ่งกว้างเกินจริง:
 * Access Point / กล้องวงจรปิด / ทีวี / อุปกรณ์เครือข่าย / Access Control / Software License
 * ไม่มีทางมีเจ้าของเป็นคน มันอยู่บนผนังหรือในแร็ค กฎเดิมทำให้ 343 จาก 931 เครื่องติดธง
 * ซึ่งส่วนใหญ่ไม่ใช่ความผิดพลาด — พอเยอะขนาดนั้นก็ไม่มีใครไล่ตามอยู่ดี
 *
 * นิยามที่ใช้จริง: active แล้ว **ไม่มีทั้ง** เจ้าของ แผนก และสถานที่ → 92 รายการ
 *
 * หมวด 15 (Software License) ถูกตัดออกทั้งหมวด (2569-09-22) — กฎ "ไม่มีทั้ง 3 อย่าง"
 * ยังดักสิทธิ์ซอฟต์แวร์ไว้อยู่ ซึ่งขัดกับรายการข้อแรกของคอมเมนต์นี้เอง (license ไม่มี "ที่อยู่" ทางกายบนโลก
 * แล้วจะมีผู้ถือครอง/แผนก/สถานที่ได้อย่างไร) กดปุ่ม "มอบหมายเจ้าของ" บน /today ก็ไม่มีความหมาย
 * ทะเบียนซอฟต์แวร์จริงขององค์กรอยู่ที่ /software (ตาราง SoftwareLicense) กับ /software/register (ทะเบียน ISO)
 * คนละ entity กันกับ Asset — หมวดนี้จึงไม่มีหน้า /assets/* ของตัวเองเช่นกัน (ดู UNROUTED_CATEGORY_CODES
 * ใน asset-category-routes.ts)
 *
 * ⚠️ ทีวีเก็บสถานที่ไว้ที่ `AssetTvDetail.locationDesc` ไม่ใช่ `Asset.location`
 * ถ้าดูแค่คอลัมน์เดียวจะนับทีวีที่มีข้อมูลครบเข้ามาด้วย (เคยนับเกินไป 19 เครื่องเพราะเรื่องนี้)
 * ตารางย่อยอื่นไม่มีฟิลด์สถานที่ — ตรวจแล้วมีแค่ตัวนี้ตัวเดียว
 *
 * ใช้ร่วมกันระหว่าง src/lib/alerts.ts (หมวด noOwner) กับ
 * src/lib/data-quality/rules/active-no-owner.ts — ห้ามเขียน where ซ้ำที่อื่น
 */
/** หมวด Software License — ไม่ใช่ของที่ตามหาตัวได้ (ดูเหตุผลเต็มที่หัวไฟล์) */
const SOFTWARE_CATEGORY_CODE = "15";

export const UNTRACEABLE_ASSET_WHERE: Prisma.AssetWhereInput = {
  status: "active",
  assignedTo: null,
  departmentId: null,
  OR: [{ location: null }, { location: "" }],
  NOT: { tvDetails: { locationDesc: { not: null } } },
  category: { code: { not: SOFTWARE_CATEGORY_CODE } },
};

/** ข้อความอธิบายที่ใช้ทั้งใน alert และหน้า /health — ให้ผู้ใช้เห็นคำเดียวกันทั้งสองที่ */
export const UNTRACEABLE_ASSET_REASON = "ใช้งานอยู่ แต่ไม่มีทั้งผู้ถือครอง แผนก และสถานที่";
