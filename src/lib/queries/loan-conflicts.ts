import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentHold, hasLoanConflict } from "@/lib/utils/loan-overlap";
import { thTodayDate, todayISOInThailand } from "@/lib/utils";
import { upcomingBookings } from "@/lib/loans/booking-ranges.pure";
import { loanDeviceSublabel } from "@/lib/utils/loan-device-label";

const ACTIVE_STATUSES = ["requested", "approved", "picked_up"] as const;

/** สถานะเครื่องที่ยังให้ยืมได้ — ใช้ทั้งฝั่งอ่าน (picker) และฝั่งเขียน (POST /api/loan-request) กันไม่ให้เพี้ยนจากกัน */
export const LOANABLE_ASSET_STATUSES = ["active", "spare"] as const;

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

/**
 * เครื่องที่เปิดให้ยืม พร้อมสรุปช่วงที่ติดจอง — ใช้ในฟอร์มขอยืมสาธารณะ
 *
 * กรอง status ด้วย ไม่ใช่แค่ isLoanable — เครื่องที่ส่งซ่อม/ปลดระวางแล้วแต่ลืมปิดสวิตช์
 * ต้องไม่โผล่ให้พนักงานจอง
 *
 * select category/itemType/imageUrl มาด้วย เพราะฟอร์มต้องบอกให้ได้ว่า "มันคืออะไร"
 * (ดู loanDeviceLabel) ไม่ใช่โชว์แค่รหัสเครื่องกับชื่อที่ IT ตั้งเอง
 */
export async function getLoanableAssetsWithBookings() {
  const assets = await prisma.asset.findMany({
    where: { isLoanable: true, status: { in: [...LOANABLE_ASSET_STATUSES] } },
    select: {
      id: true, assetId: true, deviceName: true, brand: true, series: true,
      screenSize: true, itemType: true, imageUrl: true,
      category: { select: { code: true, nameTh: true } },
      loans: {
        where: { status: { in: [...ACTIVE_STATUSES] } },
        select: { status: true, startDate: true, endDate: true, purpose: true },
        orderBy: { endDate: "asc" },
      },
    },
    orderBy: { assetId: "asc" },
  });
  const today = thTodayDate();
  const todayISO = todayISOInThailand();
  return assets.map((a) => {
    // ป้าย "ติดจองถึง" = ไม่ว่างวันนี้เท่านั้น (ดู currentHold) — การจองล่วงหน้าแสดงแยกเป็นคิวจอง (bookings)
    const current = currentHold(a.loans as { status: "requested" | "approved" | "picked_up"; startDate: Date; endDate: Date; purpose: string }[], today);
    return {
      id: a.id,
      assetId: a.assetId,
      categoryCode: a.category.code,
      categoryNameTh: a.category.nameTh,
      itemType: a.itemType,
      deviceName: a.deviceName,
      sublabel: loanDeviceSublabel({ brand: a.brand, series: a.series, screenSize: a.screenSize, deviceName: a.deviceName }),
      imagePath: a.imageUrl,
      bookedUntil: current ? current.until.toISOString() : null,
      // ช่วงวันที่เท่านั้น ไม่มีชื่อผู้ยืม/เหตุผล — ฟอร์มสาธารณะไม่ต้องล็อกอิน (เดิมส่ง purpose ลงหน้าด้วยทั้งที่ไม่ได้แสดง)
      bookings: upcomingBookings(a.loans, todayISO),
    };
  });
}
