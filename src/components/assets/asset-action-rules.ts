/**
 * กติกาว่า "อุปกรณ์สถานะนี้ทำอะไรได้บ้าง" — แหล่งเดียวของทั้งระบบ
 *
 * แยกออกจาก asset-actions.tsx เพราะตอนอยู่ในคอมโพเนนต์มันเทสต์ไม่ได้เลย และเคยหลุดมาแล้วจริง:
 * เครื่องสถานะ "สำรอง" ไม่มีปุ่มส่งซ่อม/เคลม ทั้งที่ backend เปิดใบซ่อมให้ได้อยู่แล้ว
 * (lookups.ts กรองแค่ `status != "repair"` และ repairs.ts คืนสถานะเป็น spare ให้เองตอนรับกลับ)
 * ผู้ใช้ต้องอ้อมไปหน้างานซ่อมแล้วค้นหาเครื่องเอง
 */
export type AssetActionKey = "issue" | "return" | "transfer" | "repair" | "lost" | "receive" | "reissue" | "retire" | "transferOut" | "takeBack";

export type AssetActionPlan = {
  /** ปุ่มหลัก — โหมดกระชับแสดงเป็นปุ่มจริง (null = สถานะนี้ไม่มี action เลย) */
  lead: AssetActionKey | null;
  /** ที่เหลือ — โหมดกระชับยุบเข้าเมนู "…" โหมดเต็มแสดงเป็นปุ่มต่อจาก lead */
  rest: AssetActionKey[];
};

/**
 * @param status  Asset.status (active/spare/repair/retired/lost/transferred)
 * @param hasUser มี assignedTo อยู่จริงไหม — ไม่ดู status ล้วน เพราะข้อมูล import เก่ามีทั้ง
 *                spare ที่ยังมีคนถือครองอยู่ ถ้าดู status อย่างเดียวจะขึ้นปุ่ม "เบิก" ทั้งที่มีคนใช้
 */
export function planAssetActions(status: string, hasUser: boolean): AssetActionPlan {
  const inStock = status === "spare" && !hasUser;
  const inUse = status === "active" || (status === "spare" && hasUser);

  if (inStock) return { lead: "issue", rest: ["repair", "lost", "retire", "transferOut"] };
  if (inUse) return { lead: "return", rest: ["transfer", "repair", "lost", "retire", "transferOut"] };
  if (status === "repair") return { lead: "receive", rest: ["retire"] };
  // "ยกเลิกใช้งาน" = ชำรุด ซึ่งเป็นเหตุผลหลักที่ต้องส่งซ่อม/เคลม
  // ยังเปิด "แจ้งชำรุด" ค้างไว้แม้ retired อยู่แล้ว — ไว้ย้อนกลับมากรอก/แก้ฟอร์ม disposal ให้เครื่องที่
  // เพิ่งถูกเปลี่ยนสถานะไปตรงๆ (ไม่ผ่านฟอร์มนี้ เช่น import เก่า) ได้โดยไม่ต้องอ้อมไปหน้า /defects
  if (status === "retired") return { lead: "reissue", rest: ["repair", "retire"] };
  // "สูญหาย" ไม่มีส่งซ่อม — ของหายอยู่ ส่งซ่อมไม่ได้ แต่ยังแก้ข้อมูล disposal ย้อนหลังได้เหมือนกัน
  if (status === "lost") return { lead: "reissue", rest: ["retire"] };
  // โอนออกนอกองค์กรแล้ว — เครื่องไม่อยู่ที่เรา ทำได้อย่างเดียวคือรับกลับ (คีย์ผิดเครื่อง หรือผู้รับคืนมา)
  if (status === "transferred") return { lead: "takeBack", rest: ["reissue"] };
  return { lead: null, rest: [] };
}
