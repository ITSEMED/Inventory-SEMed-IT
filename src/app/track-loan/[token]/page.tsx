import { Laptop, SearchX } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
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
    <PublicShell width="lg" service="loan">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Laptop className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามการยืมอุปกรณ์</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะคำขอยืมอุปกรณ์ IT</p>
        </div>
        <TrackPill label="ค้นหาด้วยรหัสอื่น" direction="back" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        {loans.length > 0 ? (
          <LoanStatusView loans={loans} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">ไม่พบคำขอยืมที่ตรงกับรหัสนี้</p>
              <p className="mt-1 text-xs text-muted-foreground">ตรวจสอบรหัส 8 ตัวอีกครั้ง หรือติดต่อฝ่าย IT</p>
            </div>
          </div>
        )}
      </div>

      <PublicFooter />
    </PublicShell>
  );
}
