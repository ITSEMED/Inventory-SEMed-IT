import Link from "next/link";
import { Laptop, ShieldCheck, SearchX, ArrowLeft, Search } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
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
    ? await prisma.assetLoan.findUnique({
        where: { trackToken: normalized },
        include: {
          department: { select: { name: true } },
          asset: { select: { assetId: true, itemType: true, brand: true, series: true, screenSize: true, deviceName: true, category: { select: { code: true, nameTh: true } } } },
        },
      })
    : null;

  const loan: LoanStatusData | null = raw
    ? {
        loanNo: raw.loanNo,
        assetLabel: [
          loanDeviceLabel({ categoryCode: raw.asset.category.code, categoryNameTh: raw.asset.category.nameTh, itemType: raw.asset.itemType }),
          loanDeviceSublabel({ brand: raw.asset.brand, series: raw.asset.series, screenSize: raw.asset.screenSize, deviceName: raw.asset.deviceName }),
        ].filter(Boolean).join(" · "),
        assetId: raw.asset.assetId,
        borrowerFullName: [raw.borrowerName, raw.borrowerSurname].filter(Boolean).join(" "),
        departmentName: raw.department?.name ?? null,
        purpose: raw.purpose,
        startDate: raw.startDate.toISOString(),
        endDate: raw.endDate.toISOString(),
        status: raw.status,
      }
    : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-lg">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Laptop className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามการยืมอุปกรณ์</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะคำขอยืมอุปกรณ์ IT</p>
          </div>
          <Link href="/track-loan" className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12]">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> ค้นหาด้วยรหัสอื่น <Search className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {loan ? (
            <LoanStatusView loan={loan} />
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

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
        </div>
      </div>
    </div>
  );
}
