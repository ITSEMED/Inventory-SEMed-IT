import { thTodayDate } from "@/lib/utils";
import "server-only";

import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { planUnassign, UNASSIGN_STOCK_LOCATION } from "./unassign-plan";
import { assertNotProtectedUser } from "@/lib/roles";

/**
 * คืนอุปกรณ์ที่พนักงานถืออยู่เข้าคลังอัตโนมัติ (บันทึก movement "return" ต่อชิ้น) แล้วค่อย soft-delete
 * พนักงาน — จุดเดียวที่ใช้ร่วมกันทั้งลบพนักงานเดี่ยวจากหน้าตั้งค่า และ bulk import
 * (เดิมบล็อกการลบถ้ายังถือของอยู่ ผู้ใช้ขอให้เปลี่ยนเป็นคืนอัตโนมัติแทนการบล็อก)
 *
 * ชิ้นที่อยู่ระหว่างซ่อม/ปลดระวาง/สูญหาย ปลดแค่ผู้ถือครอง ไม่ตีกลับเป็น spare (ดู unassign-plan.ts)
 * ผู้เรียกที่ห่อด้วย $transaction ต้องใส่ { timeout: 60_000, maxWait: 15_000 } — คนหนึ่งถือได้หลายสิบชิ้น
 *
 * ⚠️ เหตุผลที่อยู่ไฟล์นี้ ไม่ใช่ actions/masterdata.ts: ทุก `export` ในไฟล์ `"use server"`
 * กลายเป็น RPC endpoint ที่เรียกจากเบราว์เซอร์ได้ ฟังก์ชันนี้ไม่มี guard ของตัวเอง (ผู้เรียก
 * เป็นคนตรวจสิทธิ์) จึงต้องอยู่นอกไฟล์ action — `import "server-only"` กันไม่ให้หลุดไปฝั่ง client ด้วย
 * ⚠️ ผู้เรียกต้องล้างแคชหน้าอุปกรณ์เอง (updateTag(PAGE_CACHE_TAGS.assets)) หลังทรานแซกชันจบ
 */
export async function unassignAndSoftDeleteEmployee(
  tx: Prisma.TransactionClient | typeof prisma,
  id: number,
  performedByEmail: string | null
): Promise<void> {
  // ทางเดียวของการลบพนักงาน (หน้าตั้งค่า · ลบหลายคน · นำเข้า · ใบยกเลิกสิทธิ์) — ระเบียนของ Super admin ลบไม่ได้
  await assertNotProtectedUser(tx, { employeeId: id }, performedByEmail, { ownerToo: true });
  const held = await tx.asset.findMany({
    where: { assignedTo: id },
    select: { id: true, status: true, departmentId: true, location: true },
  });
  for (const a of held) {
    const { toStock } = planUnassign(a.status);
    // ชิ้นที่ไม่ได้กลับคลังไม่ลง movement "return" — ชนิดนี้แปลว่า "กลับเข้าคลัง (spare)" และตัวแก้ประวัติ
    // (movement-correction.ts) จะคำนวณสถานะเครื่องกลับเป็น spare จากแถวนี้ ทั้งที่เครื่องยังอยู่ร้านซ่อม
    if (toStock) {
      await tx.assetMovement.create({
        data: {
          assetId: a.id,
          movementType: "return",
          fromEmployeeId: id,
          fromDepartmentId: a.departmentId,
          fromLocation: a.location,
          toLocation: UNASSIGN_STOCK_LOCATION,
          movementDate: thTodayDate(),
          performedByEmail,
          notes: "คืนอัตโนมัติเพราะพนักงานลาออก",
        },
      });
    }
    await tx.asset.update({
      where: { id: a.id },
      data: toStock
        ? { assignedTo: null, assignedDate: null, status: "spare", location: UNASSIGN_STOCK_LOCATION }
        : { assignedTo: null, assignedDate: null },
    });
  }
  // soft-delete: ซ่อน + ปิดใช้งาน (ให้ picker ที่กรอง isActive ตัดออกด้วย) — กู้คืนได้จากถังขยะ
  await tx.employee.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
}
