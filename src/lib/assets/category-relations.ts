import "server-only";

/**
 * ตารางรายละเอียดของอุปกรณ์ผูกกับ "หมวด" แบบ 1:1 — คอมพิวเตอร์ไม่มีวันมี mobileDetails
 *
 * Prisma ไม่ JOIN relation แต่ยิงเป็น query แยก "หนึ่งอันต่อหนึ่ง relation" แล้วเย็บใน JS
 * → ทุก relation ที่ใส่มา = อีก 1 round-trip + payload ที่ส่งต่อไป client
 * การดึงทุกตารางทุกหมวดจึงได้ null เปล่า ๆ เป็นส่วนใหญ่ ทั้งที่รู้ล่วงหน้าได้ว่าหมวดไหนใช้อะไร
 *
 * ไฟล์นี้เป็นแหล่งเดียวของ mapping นั้น ใช้ร่วมกันทั้งหน้ารายการ (assets-query.ts)
 * และหน้ารายละเอียด (assets/item/[assetId]/page.tsx) — เดิมหน้ารายการทำถูกอยู่แล้ว
 * แต่หน้ารายละเอียดดึงครบ 7 ตารางทุกเครื่อง เสีย 6 query ต่อการเปิดดูหนึ่งครั้ง
 */
export const CATEGORY_RELATIONS = {
  computerSpecs: ["01"],
  upsDetails: ["05"],
  mobileDetails: ["07", "09"],
  /**
   * ต้องตรงกับหมวดที่ฟอร์มมีส่วน "เครือข่าย" (assetFieldFlags: showIp/showLogin/showHik) — เทสต์ asset-field-flags.test.ts บังคับ
   * เดิมมีแค่ 10/11/13: หน้าเครื่องพิมพ์/คอม/กล้อง/โทรศัพท์ไม่โหลด IP หน้าต่าง "แก้ไข" เปิดมาช่องว่าง
   * แล้วบันทึกทับ IP เดิมเป็นค่าว่าง (ผู้ใช้เจอกับเครื่องพิมพ์ 14075, 2569-10-26)
   */
  networkDetails: ["01", "06", "07", "09", "10", "11", "12", "13", "14"],
  phoneDetails: ["06"],
  printerDetails: ["14"],
  tvDetails: ["08"],
  /**
   * จอที่ผูกกับคอม — ฟีเจอร์เฉพาะตารางคอมพิวเตอร์ (โชว์ "จอที่ผูก" ในแถวคอม)
   * ไม่ใช่การผูกอุปกรณ์ทั่วไป (นั่นคือ parentAsset ซึ่งผูกได้ทุกหมวด) — อย่าขยายให้หมวดอื่นใช้
   * ด้วยเข้าใจผิดว่าเป็นเรื่องเดียวกัน
   */
  linkedChildren: ["01"],
  /** ชิ้นส่วน (RAM/SSD/การ์ดจอ) — มีเฉพาะเครื่องคอมพิวเตอร์ */
  components: ["01"],
  /** ประวัติเปลี่ยนแบต — เฉพาะ UPS */
  upsBatteryReplacements: ["05"],
  /** ประวัติเปลี่ยนหมึก — เฉพาะเครื่องพิมพ์ */
  printerTonerReplacements: ["14"],
} as const satisfies Record<string, readonly string[]>;

export type CategoryRelation = keyof typeof CATEGORY_RELATIONS;

/** หมวดนี้ต้องใช้ relation นี้ไหม */
export function needsRelation(rel: CategoryRelation, code: string): boolean {
  return (CATEGORY_RELATIONS[rel] as readonly string[]).includes(code);
}
