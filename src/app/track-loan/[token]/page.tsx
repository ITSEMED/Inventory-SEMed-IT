import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound } from "@/components/public/track-frame";
import { LoanStatusView, type LoanStatusData } from "@/components/loans/loan-status-view";
import { loanDeviceLabel, loanDeviceSublabel } from "@/lib/utils/loan-device-label";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามการยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะคำขอยืมอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackLoanStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  const raw = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.assetLoan.findMany({
        where: { OR: [{ trackToken: normalized }, { requestGroupToken: normalized }] },
        include: {
          department: { select: { name: true } },
          asset: { select: { assetId: true, itemType: true, brand: true, series: true, screenSize: true, deviceName: true, category: { select: { code: true, nameTh: true } } } },
        },
        orderBy: { id: "asc" },
      })
    : [];

  const loans: LoanStatusData[] = raw.map((r) => ({
    loanNo: r.loanNo,
    assetLabel: [
      loanDeviceLabel({ categoryCode: r.asset.category.code, categoryNameTh: r.asset.category.nameTh, itemType: r.asset.itemType }),
      loanDeviceSublabel({ brand: r.asset.brand, series: r.asset.series, screenSize: r.asset.screenSize, deviceName: r.asset.deviceName }),
    ].filter(Boolean).join(" · "),
    assetId: r.asset.assetId,
    borrowerFullName: [r.borrowerName, r.borrowerSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null,
    purpose: r.purpose,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate.toISOString(),
    status: r.status,
  }));

  return (
    <PublicShell width={loans.length > 0 ? "2xl" : "md"} service="loan">
      <TrackNav />
      {loans.length > 0 ? <LoanStatusView loans={loans} trackToken={normalized} /> : <TrackNotFound token={token} newHref="/loan-request" newLabel="ขอยืมใหม่" />}
      <PublicFooter />
    </PublicShell>
  );
}
