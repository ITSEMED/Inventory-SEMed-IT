import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { todayISOInThailand } from "@/lib/utils";
import { LoanHistoryNxView, type LoanHistoryNxRow } from "@/components/loans/loan-history-nx-view";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const MAX_ROWS = 500;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/**
 * ประวัติการยืม-คืน — ใบที่ปิดจบแล้ว (คืนแล้ว/ยกเลิก) แยกออกจาก /loans หลัก
 * ซึ่งเป็นคิวงานที่ยังไม่จบ (รออนุมัติ/รอรับ/กำลังยืม) — สองหน้านี้ตอบคำถามคนละอย่าง
 */
export default async function LoansHistoryPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const loans = await prisma.assetLoan.findMany({
    where: { status: { in: ["returned", "cancelled"] } },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true } }, department: { select: { name: true } } },
    orderBy: [{ returnedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take: MAX_ROWS,
  });

  const rows: LoanHistoryNxRow[] = loans.map((l) => ({
    id: l.id,
    loanNo: l.loanNo,
    status: l.status as "returned" | "cancelled",
    assetId: l.asset.assetId,
    deviceLabel: l.asset.deviceName ?? l.asset.brand ?? l.asset.assetId,
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    departmentName: l.department?.name ?? null,
    start: dateOnly(l.startDate),
    end: dateOnly(l.endDate),
    handoverAt: l.handoverAt ? dateOnly(l.handoverAt) : null,
    returnedAt: l.returnedAt ? dateOnly(l.returnedAt) : null,
    condition: l.returnedCondition,
    missing: Array.isArray(l.returnedAccessories) && (l.returnedAccessories as { included?: boolean }[]).some((a) => a.included === false),
    handoverByName: l.handoverByName,
    returnedByName: l.returnedByName,
  }));

  return (
    <PageShell subnav={<LoanSubnav />} title="ประวัติการยืม-คืน" subtitle="ใบที่คืนแล้วหรือยกเลิกแล้วทั้งหมด — ค้นหา กรอง ส่งออกได้">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LoanHistoryNxView rows={rows} today={todayISOInThailand()} capped={loans.length === MAX_ROWS} />
        </div>
      </div>
    </PageShell>
  );
}
