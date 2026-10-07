import { thTodayDate } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { CreateLoanDialog } from "@/components/loans/create-loan-dialog";
import { LoansView, type LoanRow } from "@/components/loans/loans-view";
import type { LoanStats } from "@/components/loans/loan-stats";
import { LoanRequestLink } from "@/components/loans/loan-request-link";
import { getSignedUrls } from "@/lib/media";
import { getOperator } from "@/lib/actions/_session";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "@/app/loan-request/loan-device-picker";

export const dynamic = "force-dynamic";

export default async function LoansPage() {
  const [loans, assets, departments, operator] = await Promise.all([
    prisma.assetLoan.findMany({
      where: { status: { not: "returned" } }, // ประวัติ (returned/cancelled) ย้ายไป /loans/history แล้ว — cancelled ยังอยู่เผื่อยกเลิกจากที่นี่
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

  // ไม่ขึ้นต่อกันเอง (คนละ input) — ยิงคู่ขนาน
  const [operatorEmployee, signed, assetImageSigned] = await Promise.all([
    operator.email
      ? prisma.employee.findUnique({ where: { email: operator.email }, select: { id: true } })
      : Promise.resolve(null),
    getSignedUrls(loans.flatMap((l) => l.attachments.map((a) => a.filePath))),
    getSignedUrls(assets.map((a) => a.imagePath).filter((p): p is string => !!p)),
  ]);

  // ฟอร์ม "+ สร้างรายการยืม" ใช้ตัวเลือกอุปกรณ์แบบเดียวกับฟอร์มสาธารณะ /loan-request (การ์ดเลือกได้หลายชิ้น)
  // แทนที่ dropdown เดิมที่เลือกได้ทีละเครื่อง — แปลงข้อมูลด้วยฟังก์ชันเดียวกับที่ loan-request/page.tsx ใช้
  const loanableAssets: LoanableAsset[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: loanDeviceLabel(a),
    sublabel: a.sublabel,
    iconKey: loanDeviceIconKey(a),
    imageUrl: a.imagePath ? (assetImageSigned[a.imagePath] ?? null) : null,
    bookedUntil: a.bookedUntil,
    bookedPurpose: a.bookedPurpose,
  }));

  const rows: LoanRow[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, assetId: l.asset.assetId, assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    borrowerPhone: l.borrowerPhone, departmentName: l.department?.name ?? null,
    purpose: l.purpose, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(), status: l.status,
    trackToken: l.trackToken, note: l.note, createdByEmail: l.createdByEmail,
    assetLoanAccessories: l.asset.loanAccessories,
    handoverAccessories: Array.isArray(l.handoverAccessories) ? (l.handoverAccessories as { name: string; included: boolean }[]).map((a) => a.name) : [],
    attachments: l.attachments.map((a) => ({ id: a.id, phase: a.phase, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  }));

  const todayStart = thTodayDate();
  const stats: LoanStats = {
    overdue: loans.filter((l) => l.status === "picked_up" && l.endDate < todayStart).length,
    outstanding: loans.filter((l) => l.status === "picked_up" && l.endDate >= todayStart).length,
    requested: loans.filter((l) => l.status === "requested").length,
    approved: loans.filter((l) => l.status === "approved").length,
  };

  return (
    <PageShell subnav={<LoanSubnav />} title="ยืม-คืนอุปกรณ์ชั่วคราว" subtitle="คิวงานวันนี้ — อนุมัติ ส่งมอบ ทวงคืน">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LoanRequestLink publicUrl={`${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/loan-request`} />
          <CreateLoanDialog assets={loanableAssets} departments={departments} />
        </div>
        <LoansView loans={rows} currentUser={{ id: operatorEmployee?.id ?? null, fullName: operator.name ?? operator.email ?? "" }} stats={stats} />
    </PageShell>
  );
}
