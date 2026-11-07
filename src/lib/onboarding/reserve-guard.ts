import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Prisma.TransactionClient | PrismaClient;

/**
 * ด่านกลาง: เครื่องที่จองไว้ให้พนักงานใหม่ (OnboardingReservation) จ่าย/คืนให้คนอื่นไม่ได้
 * จนกว่าจะกด "ส่งมอบแล้ว" หรือยกเลิกแผน · จ่ายให้คนที่จองไว้เองได้ (คือการส่งมอบก่อนวัน)
 * เรียกจากทุกจุดที่ตั้งผู้ถือครองเครื่อง: issueAsset + correctMovement (actions/assets.ts), รับคืนจากซ่อมพร้อมผู้รับ
 * (actions/repairs.ts), ใบยืม createLoanDirect + markLoanPickedUp (actions/loans.ts), ฟอร์มยืมสาธารณะ (api/loan-request)
 * — ใบยืมไม่ผูกผู้ยืมกับ Employee จึงส่ง toEmployeeId = null ตอนสร้างใบ (= เครื่องที่จองไว้ยืมไม่ได้เลย)
 * คืน null = ผ่าน · ข้อความ = เหตุผลที่ปฏิเสธ
 */
export async function reservationBlockedReason(db: Db, assetId: number, toEmployeeId: number | null | undefined): Promise<string | null> {
  const r = await db.onboardingReservation.findUnique({
    where: { assetId },
    select: { plan: { select: { employeeId: true, startDate: true, employee: { select: { fullName: true } } } } },
  });
  if (!r) return null;
  if (toEmployeeId != null && toEmployeeId === r.plan.employeeId) return null;
  const d = r.plan.startDate.toISOString().slice(0, 10);
  return `เครื่องนี้จองไว้ให้พนักงานใหม่ ${r.plan.employee.fullName} (เริ่มงาน ${d}) — ยกเลิกการจองที่ ตั้งค่า › พนักงาน ก่อน`;
}
