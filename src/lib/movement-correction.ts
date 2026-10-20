import type { MovementType, AssetStatus } from "@prisma/client";

/**
 * ตรรกะของการ "แก้รายการเคลื่อนย้ายที่คีย์ผิด" — pure ทั้งไฟล์ ไม่มี Prisma ไม่มี IO
 *
 * วิธีที่เลือก: **ยกเลิก + ลงรายการใหม่ (void + supersession)** ไม่ใช่แก้ทับ ไม่ใช่ลงกลับรายการ
 * - แก้ทับไม่ได้ เพราะ audit trail ที่แก้ทับได้เงียบ ๆ ไม่ใช่ audit trail (ระบบนี้เป็นหลักฐาน ISO)
 * - ลงกลับรายการไม่ได้ เพราะ movement คือการเปลี่ยนสถานะ ไม่ใช่จำนวนที่บวกลบกันได้
 *   "จ่ายออกติดลบ" ไม่มีความหมาย และได้ 3 แถวต่อ 1 ความผิดพลาด ซึ่งคือความเปื้อนที่คนบ่นอยู่
 */

export const MOVEMENT_CORRECTION_WARNING =
  "แก้ประวัติแล้ว แต่สถานะปัจจุบันของอุปกรณ์มาจากรายการที่ใหม่กว่า จึงไม่ถูกเปลี่ยน";

/** `movementType` ส่งมาเมื่อมี — แถว "ย้ายที่ตั้ง" (relocate) ไม่กำหนดสถานะ/ผู้ถือ จึงไม่นับเป็นรายการที่กำหนดสถานะปัจจุบัน */
export type MovementOrderRow = { id: number; movementDate: Date; voidedAt: Date | null; movementType?: MovementType };

const definesState = (m: { movementType?: MovementType }) => m.movementType !== "relocate" && m.movementType !== "recode";

/**
 * รายการนี้เป็นรายการล่าสุดที่ยังไม่ถูกยกเลิกของอุปกรณ์นั้นหรือเปล่า
 *
 * ใช้ตัดสินว่าการแก้ครั้งนี้ควรคำนวณ `Asset.status/assignedTo/departmentId/location` ใหม่ไหม
 * ถ้ามีรายการที่ใหม่กว่า แปลว่าสถานะปัจจุบันมาจากรายการนั้น การไปเขียนทับจะทำให้ข้อมูลย้อนยุค
 */
export function isLatestLiveMovement(movementId: number, all: MovementOrderRow[]): boolean {
  const live = all.filter((m) => m.voidedAt == null && definesState(m));
  if (live.length === 0) return false;
  const latest = live.reduce((a, b) => {
    const t = b.movementDate.getTime() - a.movementDate.getTime();
    return t > 0 || (t === 0 && b.id > a.id) ? b : a;
  });
  return latest.id === movementId;
}

export type MovementFacts = {
  movementType: MovementType;
  toEmployeeId?: number | null;
  toDepartmentId?: number | null;
  toLocation?: string | null;
};

/** แถวประวัติเต็ม ๆ เท่าที่ต้องใช้คำนวณสถานะย้อนหลัง */
export type MovementRow = MovementOrderRow & MovementFacts;

/**
 * หา "รายการที่ยังอยู่และใหม่ที่สุด" หลังจากตัดรายการที่จะลบออกไปแล้ว
 *
 * ใช้ตอน**ลบจริง** (ข้อมูลทดสอบของแอดมิน) ซึ่งต่างจาก void: void เก็บแถวไว้เป็นหลักฐาน
 * แต่ลบจริงทำให้แถวหายไปเลย ถ้าแถวที่ลบเป็นตัวที่กำหนดสถานะปัจจุบันอยู่ ต้องย้อนสถานะ
 * ของอุปกรณ์กลับไปตามรายการก่อนหน้า ไม่งั้นเครื่องจะค้างสถานะที่ไม่มีที่มาอีกต่อไป
 *
 * คืน null เมื่อไม่เหลือรายการใดเลย (ผู้เรียกต้องตัดสินใจเองว่าจะให้สถานะอะไร)
 */
export function latestLiveAfterRemoval(removedId: number, all: MovementRow[]): MovementRow | null {
  const live = all.filter((m) => m.id !== removedId && m.voidedAt == null && definesState(m));
  if (live.length === 0) return null;
  return live.reduce((a, b) => {
    const t = b.movementDate.getTime() - a.movementDate.getTime();
    return t > 0 || (t === 0 && b.id > a.id) ? b : a;
  });
}

export type AssetStatePatch = {
  status: AssetStatus;
  assignedTo: number | null;
  departmentId: number | null;
  location: string | null;
};

/**
 * สถานะที่อุปกรณ์ควรเป็นหลังรายการนี้ — สะท้อนพฤติกรรมของ issueAsset/returnAsset ฯลฯ
 * ที่ src/lib/actions/assets.ts (ต่างกันตรงที่ตัวนี้ไม่มีการ merge กับค่าเดิม เพราะเป็นการ "ลงใหม่ให้ถูก")
 */
export function assetStateFromMovement(m: MovementFacts): AssetStatePatch {
  const to = {
    assignedTo: m.toEmployeeId ?? null,
    departmentId: m.toDepartmentId ?? null,
    location: m.toLocation ?? null,
  };
  switch (m.movementType) {
    case "assign":
    case "transfer":
      return { status: "active", ...to };
    case "repair_in":
      return { status: "active", ...to };
    case "return":
    case "receive":
      return { status: "spare", assignedTo: null, departmentId: to.departmentId, location: to.location };
    case "repair_out":
      return { status: "repair", ...to };
    case "retire":
      return { status: "retired", ...to };
    case "lost":
      return { status: "lost", ...to };
    case "transfer_out":
      return { status: "transferred", assignedTo: null, departmentId: to.departmentId, location: to.location };
    case "relocate":
    case "recode":
      // ย้ายที่ตั้งไม่บอกสถานะ — ผู้เรียกกรองแถวนี้ออกก่อนแล้ว (definesState) ถึงตรงนี้คือใช้ผิด
      throw new Error("รายการย้ายที่ตั้ง/เปลี่ยนรหัสไม่ได้กำหนดสถานะของอุปกรณ์");
  }
}
