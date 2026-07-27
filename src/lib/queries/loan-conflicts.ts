import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasLoanConflict } from "@/lib/utils/loan-overlap";

const ACTIVE_STATUSES = ["requested", "approved", "picked_up"] as const;

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * เครื่องนี้ถูกจองซ้อนทับกับช่วงวันที่ขอไหม (เทียบเฉพาะการจองที่ยัง active — ไม่รวม returned/cancelled)
 * รับ `db` แยกจาก prisma global ได้ (ส่ง tx เข้ามา) — caller ที่ต้องกันจองซ้อนแบบ atomic (เช็ค+สร้างพร้อมกัน)
 * ต้องเรียกผ่าน prisma.$transaction(..., {isolationLevel: Serializable}) ไม่งั้นสองคำขอพร้อมกันจะแซงกันได้
 * (เช็คแล้วผ่านทั้งคู่ ก่อนจะ insert ทั้งคู่ — race condition คลาสสิก)
 */
export async function assetHasLoanConflict(db: Db, assetId: number, startDate: Date, endDate: Date, excludeLoanId?: number): Promise<boolean> {
  const existing = await db.assetLoan.findMany({
    where: { assetId, status: { in: [...ACTIVE_STATUSES] }, id: excludeLoanId ? { not: excludeLoanId } : undefined },
    select: { startDate: true, endDate: true },
  });
  return hasLoanConflict({ startDate, endDate }, existing);
}

/** สรุปช่วงที่เครื่องติดจองอยู่ (ถ้ามี) — ใช้โชว์ใน dropdown เลือกเครื่องยืม */
export async function getLoanableAssetsWithBookings() {
  const assets = await prisma.asset.findMany({
    where: { isLoanable: true },
    select: {
      id: true, assetId: true, deviceName: true, brand: true,
      loans: {
        where: { status: { in: [...ACTIVE_STATUSES] } },
        select: { endDate: true, purpose: true },
        orderBy: { endDate: "asc" },
      },
    },
    orderBy: { assetId: "asc" },
  });
  const now = new Date();
  return assets.map((a) => {
    const current = a.loans.find((l) => l.endDate >= now);
    return {
      id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "",
      bookedUntil: current ? current.endDate.toISOString() : null,
      bookedPurpose: current ? current.purpose : null,
    };
  });
}
