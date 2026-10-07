import { thTodayDate } from "@/lib/utils";
import "server-only";

import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";

/**
 * คืนอุปกรณ์ที่พนักงานถืออยู่เข้าคลังอัตโนมัติ (บันทึก movement "return" ต่อชิ้น) แล้วค่อย soft-delete
 * พนักงาน — จุดเดียวที่ใช้ร่วมกันทั้งลบพนักงานเดี่ยวจากหน้าตั้งค่า และ bulk import
 * (เดิมบล็อกการลบถ้ายังถือของอยู่ ผู้ใช้ขอให้เปลี่ยนเป็นคืนอัตโนมัติแทนการบล็อก)
 *
 * ⚠️ เหตุผลที่อยู่ไฟล์นี้ ไม่ใช่ actions/masterdata.ts: ทุก `export` ในไฟล์ `"use server"`
 * กลายเป็น RPC endpoint ที่เรียกจากเบราว์เซอร์ได้ ฟังก์ชันนี้ไม่มี guard ของตัวเอง (ผู้เรียก
 * เป็นคนตรวจสิทธิ์) จึงต้องอยู่นอกไฟล์ action — `import "server-only"` กันไม่ให้หลุดไปฝั่ง client ด้วย
 */
export async function unassignAndSoftDeleteEmployee(
  tx: Prisma.TransactionClient | typeof prisma,
  id: number,
  performedByEmail: string | null
): Promise<void> {
  const held = await tx.asset.findMany({
    where: { assignedTo: id },
    select: { id: true, departmentId: true, location: true },
  });
  for (const a of held) {
    await tx.assetMovement.create({
      data: {
        assetId: a.id,
        movementType: "return",
        fromEmployeeId: id,
        fromDepartmentId: a.departmentId,
        fromLocation: a.location,
        toLocation: "คลัง IT",
        movementDate: thTodayDate(),
        performedByEmail,
        notes: "คืนอัตโนมัติเพราะพนักงานลาออก",
      },
    });
  }
  if (held.length > 0) {
    await tx.asset.updateMany({
      where: { assignedTo: id },
      data: { assignedTo: null, assignedDate: null, status: "spare" },
    });
  }
  // soft-delete: ซ่อน + ปิดใช้งาน (ให้ picker ที่กรอง isActive ตัดออกด้วย) — กู้คืนได้จากถังขยะ
  await tx.employee.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
}
