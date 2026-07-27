import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { CreateLoanDialog } from "@/components/loans/create-loan-dialog";
import { LoansView, type LoanRow } from "@/components/loans/loans-view";

export const dynamic = "force-dynamic";

export default async function LoansPage() {
  const [loans, assets, departments] = await Promise.all([
    prisma.assetLoan.findMany({
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } }, department: { select: { name: true } } },
      orderBy: { startDate: "desc" },
    }),
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const rows: LoanRow[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, assetId: l.asset.assetId, assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    borrowerPhone: l.borrowerPhone, departmentName: l.department?.name ?? null,
    purpose: l.purpose, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(), status: l.status,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="ปฏิทินการจอง + คำขอยืมจากฟอร์มสาธารณะ /loan-request" />
      <div className="flex-1 space-y-4 p-6">
        <div className="flex justify-end"><CreateLoanDialog assets={assets} departments={departments} /></div>
        <LoansView loans={rows} />
      </div>
    </div>
  );
}
