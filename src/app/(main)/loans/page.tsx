import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { CreateLoanDialog } from "@/components/loans/create-loan-dialog";
import { LoansView, type LoanRow } from "@/components/loans/loans-view";
import { LoanStatsCards, type LoanStats } from "@/components/loans/loan-stats";
import { LoanRequestLink } from "@/components/loans/loan-request-link";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

export default async function LoansPage() {
  const [loans, assets, departments, operator] = await Promise.all([
    prisma.assetLoan.findMany({
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, loanAccessories: true } },
        department: { select: { name: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { startDate: "desc" },
    }),
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);

  // ผูก FK พนักงานของผู้ล็อกอินเอง (ตาม pattern ใน approveRepair) — ให้ default "ผู้ส่งมอบ/ผู้รับคืน" มี employeeId จริงแทนที่จะเป็น null เสมอ
  const operatorEmployee = operator.email
    ? await prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
    : null;

  const signed = await getSignedUrls(loans.flatMap((l) => l.attachments.map((a) => a.filePath)));

  const rows: LoanRow[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, assetId: l.asset.assetId, assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    borrowerPhone: l.borrowerPhone, departmentName: l.department?.name ?? null,
    purpose: l.purpose, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(), status: l.status,
    trackToken: l.trackToken,
    assetLoanAccessories: l.asset.loanAccessories,
    handoverAccessories: Array.isArray(l.handoverAccessories) ? (l.handoverAccessories as { name: string; included: boolean }[]).map((a) => a.name) : [],
    attachments: l.attachments.map((a) => ({ id: a.id, phase: a.phase, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  }));

  // เทียบกับเที่ยงคืนวันนี้ (endDate เป็น @db.Date) — เกณฑ์เดียวกับ overdueLoan ใน src/lib/alerts.ts
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const stats: LoanStats = {
    overdue: loans.filter((l) => l.status === "picked_up" && l.endDate < todayStart).length,
    outstanding: loans.filter((l) => l.status === "picked_up" && l.endDate >= todayStart).length,
    requested: loans.filter((l) => l.status === "requested").length,
    approved: loans.filter((l) => l.status === "approved").length,
  };

  return (
    <div className="flex flex-col">
      <TopBar title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="ปฏิทินการจอง + คำขอยืมจากฟอร์มสาธารณะ /loan-request" />
      <div className="flex-1 space-y-4 p-6">
        <LoanStatsCards stats={stats} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LoanRequestLink publicUrl={`${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/loan-request`} />
          <CreateLoanDialog assets={assets} departments={departments} />
        </div>
        <LoansView loans={rows} currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }} />
      </div>
    </div>
  );
}
