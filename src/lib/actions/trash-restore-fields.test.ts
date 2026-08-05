import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";

/**
 * กู้อุปกรณ์จากถังขยะ (restoreAssetSnapshot ใน trash.ts) เขียน mapping ทีละฟิลด์ด้วยมือจาก
 * snapshot JSON กลับเข้า tx.asset.create({ data: {...} }) — ตอนเขียนตอนแรกใช้เวลาไล่ทุกคอลัมน์
 * ของ Asset ทีละตัว แต่ไม่มีอะไรบังคับให้อัปเดต mapping นี้เวลามีคนเพิ่มคอลัมน์ใหม่ใน schema
 * (เช่น phase หน้าเพิ่ม `xxxId` ใน Asset แต่ลืมแตะ trash.ts) — คอลัมน์นั้นจะถูก snapshot ไว้ถูกต้อง
 * ตอนลบ แต่หายไปเงียบ ๆ ตอนกู้คืนโดยไม่มี error ใด ๆ เตือน
 *
 * เทสต์นี้ไม่ import trash.ts ตรง ๆ (เป็น "use server" เขียน DB จริง ต้องมี DB ต่ออยู่ — ขัดกับนโยบาย
 * read-only-on-prod ของทีมนี้) แต่อ่านซอร์สเป็นข้อความแล้วเทียบรายชื่อคอลัมน์จริงของ Asset (จาก Prisma
 * DMMF ที่ `prisma generate` สร้างไว้แล้ว ไม่ต้องต่อ DB) กับสิ่งที่ปรากฏใน mapping — แนวเดียวกับ
 * ui-conventions.test.ts ที่สแกนซอร์สแทนการรันจริง
 */

const TRASH_TS = path.join(__dirname, "trash.ts");
const source = fs.readFileSync(TRASH_TS, "utf8");

// ตัดโค้ดมาเฉพาะฟังก์ชัน restoreAssetSnapshot — กันไม่ให้ field ชื่อเดียวกันที่ถูกกล่าวถึงที่อื่นในไฟล์
// (เช่นใน listTrash) ทำให้เทสต์ผ่านทั้งที่ restore จริงไม่ได้ทำ
const fnStart = source.indexOf("async function restoreAssetSnapshot");
const fnEnd = source.indexOf("\nexport async function restoreItem");
assert.ok(fnStart >= 0 && fnEnd > fnStart, "หาฟังก์ชัน restoreAssetSnapshot ใน trash.ts ไม่เจอ — โครงสร้างไฟล์เปลี่ยนไปมาก ต้องปรับเทสต์นี้ด้วยมือ");
const restoreFn = source.slice(fnStart, fnEnd);

// คอลัมน์ที่ "จงใจไม่กู้คืน" — guard ยืนยันแล้วว่าว่างอยู่ก่อนลบเสมอ (ดูคอมเมนต์ในฟังก์ชันจริง)
// เพิ่มชื่อในนี้ได้ถ้ามีคอลัมน์ใหม่ที่ตัดสินใจไม่กู้คืนโดยตั้งใจ แต่ต้องมีเหตุผลกำกับ ไม่ใช่แค่ลืม
const DELIBERATELY_EXCLUDED = new Set(["assignedTo", "parentAssetId", "floorRoomId", "pmPublicToken"]);
// คอลัมน์ที่ DB จัดการเอง ไม่มีทางอยู่ใน snapshot payload ที่มีความหมายให้กู้คืนตรง ๆ
const DB_MANAGED = new Set(["id", "createdAt", "updatedAt"]);

const assetModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "Asset");

test("Asset ทุกคอลัมน์ (ยกเว้นที่ตกลงไม่กู้คืน) ต้องมีอยู่ใน mapping ของ restoreAssetSnapshot", () => {
  assert.ok(assetModel, "หา model Asset ใน Prisma DMMF ไม่เจอ — รัน `npx prisma generate` หรือยัง");
  const required = assetModel!.fields
    .filter((f) => (f.kind === "scalar" || f.kind === "enum"))
    .map((f) => f.name)
    .filter((name) => !DB_MANAGED.has(name) && !DELIBERATELY_EXCLUDED.has(name));

  // categoryId ไม่ได้เขียนตรง ๆ (ต้อง resolve จาก category code ก่อน) — เขียนเป็น categoryId: category.id
  // ยังคงชื่อ "categoryId" ให้ค้นเจอในซอร์สอยู่ดี จึงไม่ต้อง special-case

  const missing = required.filter((name) => !new RegExp(`\\b${name}\\s*:`).test(restoreFn));

  assert.deepEqual(
    missing, [],
    `คอลัมน์ Asset ต่อไปนี้หายไปจาก mapping ตอนกู้คืนจากถังขยะ (มีอยู่ใน snapshot แต่จะไม่ถูกเขียนกลับ):\n  ${missing.join(", ")}\n` +
    `แก้โดยเพิ่มคอลัมน์นี้ใน tx.asset.create({ data: {...} }) ของ restoreAssetSnapshot (src/lib/actions/trash.ts) ` +
    `หรือถ้าตั้งใจไม่กู้คืนจริง ๆ ให้เพิ่มชื่อใน DELIBERATELY_EXCLUDED ของเทสต์นี้พร้อมเหตุผล`,
  );
});
