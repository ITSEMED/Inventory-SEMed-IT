import { CALENDAR_WINDOW } from "@/lib/calendar-window";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { todayISOInThailand } from "@/lib/utils";
import { getLoanableOptions, type LoanDeviceRow } from "@/lib/loans/loanable-options";
import { LoanCalendarNxView, type CalendarLoan } from "@/components/loans/loan-calendar-nx-view";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
/** "yyyy-mm" ของเดือนที่ห่างจากเดือนของ iso ไป n เดือน */
function monthShift(iso: string, n: number): string {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
}

/**
 * ปฏิทินการจองอุปกรณ์ยืม — ตอบคำถาม "เครื่องไหนว่างช่วงไหน" (วางแผน/จอง) ส่วนหน้า /loans ตอบ "วันนี้ต้องทำอะไรกับใบไหน"
 * โหลดใบยืมทุกสถานะยกเว้นยกเลิก ในช่วง −2/+3 เดือนจากเดือนนี้ (CALENDAR_WINDOW) — เลื่อนเดือนฝั่ง client ได้ภายในช่วงนั้น
 */
export default async function LoansCalendarPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const today = todayISOInThailand();
  const firstMonth = monthShift(today, -CALENDAR_WINDOW.back), lastMonth = monthShift(today, CALENDAR_WINDOW.ahead);
  const from = new Date(`${firstMonth}-01T00:00:00.000Z`);
  const to = new Date(new Date(`${monthShift(today, CALENDAR_WINDOW.ahead + 1)}-01T00:00:00.000Z`).getTime() - 86400000);

  const [loans, options, departments] = await Promise.all([
    prisma.assetLoan.findMany({
      where: {
        status: { not: "cancelled" },
        startDate: { lte: to },
        OR: [{ endDate: { gte: from } }, { returnedAt: { gte: from } }],
      },
      select: {
        id: true, loanNo: true, status: true, borrowerName: true, borrowerSurname: true, startDate: true, endDate: true, returnedAt: true,
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true } },
      },
      orderBy: { startDate: "asc" },
    }),
    getLoanableOptions(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const rows: CalendarLoan[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, status: l.status, assetDbId: l.asset.id,
    deviceName: l.asset.deviceName ?? l.asset.brand ?? l.asset.assetId,
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    start: dateOnly(l.startDate), end: dateOnly(l.endDate), returnedAt: l.returnedAt ? dateOnly(l.returnedAt) : null,
  }));

  // แถวของปฏิทิน = เครื่องที่เปิดให้ยืม + เครื่องที่มีใบยืมในช่วงนี้แต่ถูกปิดสวิตช์ให้ยืมไปแล้ว (ไม่งั้นใบของมันไม่มีแถวให้ขึ้น)
  const seen = new Set(options.devices.map((d) => d.id));
  const extra: LoanDeviceRow[] = [];
  for (const l of loans) {
    if (seen.has(l.asset.id)) continue;
    seen.add(l.asset.id);
    extra.push({ id: l.asset.id, assetId: l.asset.assetId, name: l.asset.deviceName ?? l.asset.brand ?? l.asset.assetId, sublabel: `${l.asset.assetId} · ไม่ได้เปิดให้ยืมแล้ว` });
  }

  return (
    <PageShell subnav={<LoanSubnav />} title="ปฏิทินการจองยืม" subtitle="เครื่องไหนว่างช่วงไหน — ตามเครื่อง ตารางเดือน หรือรายวัน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LoanCalendarNxView
            loans={rows} devices={[...options.devices, ...extra]} today={today} firstMonth={firstMonth} lastMonth={lastMonth}
            loanableAssets={options.loanableAssets} departments={departments}
          />
        </div>
      </div>
    </PageShell>
  );
}
