import { CalendarRange, Undo2, AlertOctagon, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { LoanHistoryTable, type LoanHistoryRow } from "@/components/loans/loan-history-table";
import { formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * ประวัติการยืม-คืน — ใบที่ปิดจบแล้ว (คืนแล้ว/ยกเลิก) แยกออกจาก /loans หลัก
 * ซึ่งเป็นคิวงานที่ยังไม่จบ (รออนุมัติ/รอรับ/กำลังยืม) — สองหน้านี้ตอบคำถามคนละอย่าง
 */
export default async function LoansHistoryPage() {
  const loans = await prisma.assetLoan.findMany({
    where: { status: { in: ["returned", "cancelled"] } },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true } }, department: { select: { name: true } } },
    orderBy: [{ returnedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take: 500,
  });

  const rows: LoanHistoryRow[] = loans.map((l) => ({
    key: `${l.id}`,
    loanNo: l.loanNo,
    assetId: l.asset.assetId,
    assetLabel: l.asset.deviceName ?? l.asset.brand ?? "",
    borrowerFullName: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
    departmentName: l.department?.name ?? null,
    status: l.status as "returned" | "cancelled",
    handoverAt: l.handoverAt,
    returnedAt: l.returnedAt,
    returnedCondition: l.returnedCondition,
    handoverByName: l.handoverByName,
    returnedByName: l.returnedByName,
  }));

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const returnedRows = rows.filter((r) => r.status === "returned");
  const damaged = returnedRows.filter((r) => r.returnedCondition === "damaged" || r.returnedCondition === "minor_flaw");
  const thisMonth = rows.filter((r) => (r.returnedAt ?? null) && r.returnedAt! >= monthStart);
  const cancelled = rows.filter((r) => r.status === "cancelled");

  const toItem = (r: LoanHistoryRow): StatItem => ({
    id: r.key, href: `/loans/${r.loanNo}`, primary: `${r.loanNo} · ${r.assetLabel}`,
    secondary: r.borrowerFullName, meta: r.returnedAt ? formatDate(r.returnedAt) : undefined,
  });

  return (
    <PageShell subnav={<LoanSubnav />} title="ประวัติการยืม-คืน" subtitle="ใบที่คืนแล้วหรือยกเลิกแล้วทั้งหมด — เปรียบเทียบ เรียง กรอง ส่งออกได้">
        <BackLink href="/loans" label="กลับหน้ายืม-คืน" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatDetailDialog title="คืนแล้วทั้งหมด" items={returnedRows.map(toItem)}>
            <StatTile
              label="คืนแล้วทั้งหมด" value={String(returnedRows.length)}
              sub={`ยกเลิก ${cancelled.length} ใบ`}
              icon={Undo2} accent={STAT_TILE_ACCENTS.emerald}
            />
          </StatDetailDialog>
          <StatDetailDialog title="คืนเดือนนี้" items={thisMonth.map(toItem)}>
            <StatTile
              label="คืนเดือนนี้" value={String(thisMonth.length)}
              sub={`นับจาก ${formatDate(monthStart)}`}
              icon={CalendarDays} accent={STAT_TILE_ACCENTS.primary}
            />
          </StatDetailDialog>
          <StatDetailDialog title="คืนแล้วมีตำหนิ/ชำรุด" items={damaged.map(toItem)}>
            <StatTile
              label="คืนแล้วมีตำหนิ/ชำรุด" value={String(damaged.length)}
              sub={damaged.length > 0 ? "ควรตรวจสอบเพิ่มเติม" : "ไม่มีเครื่องเสียหาย"}
              icon={AlertOctagon} accent={STAT_TILE_ACCENTS.red}
            />
          </StatDetailDialog>
          <StatDetailDialog title="ยกเลิกทั้งหมด" items={cancelled.map(toItem)}>
            <StatTile
              label="ยกเลิกทั้งหมด" value={String(cancelled.length)}
              sub="คำขอที่ไม่ได้ดำเนินการต่อ"
              icon={CalendarRange} accent={STAT_TILE_ACCENTS.violet}
            />
          </StatDetailDialog>
        </div>

        <p className="text-2xs text-muted-foreground">ดึงข้อมูลล่าสุด {formatDateTime(now)} · แสดง 500 รายการล่าสุด</p>

        <LoanHistoryTable data={rows} />
    </PageShell>
  );
}
