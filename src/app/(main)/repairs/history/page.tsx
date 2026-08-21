import { Wrench, Clock3, Receipt, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { RepairHistoryTable, type RepairHistoryRow } from "@/components/repairs/repair-history-table";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { isOpenRepairStatus } from "@/lib/repair-status";

export const dynamic = "force-dynamic";

/**
 * ประวัติซ่อม/เคลม — ตาราง ไม่ใช่ไทม์ไลน์ (คำถามที่ 7 ในแผนยกเครื่อง)
 * รวม RepairTicket (ส่งซ่อมนอก/เคลม/ซ่อมภายใน) + MaintenanceVisit (ช่างเข้าหน้างาน) เป็นตารางเดียว
 * เพื่อให้ "ซ่อมกี่ครั้ง" ตรงกับตัวเลขในตารางอุปกรณ์ (ทั้งสองแหล่งเดียวกับ getAssetRepairAggregates)
 * AuditLog ย้ายไปอยู่แท็บ "ประวัติ" ในหน้ารายละเอียดใบซ่อมแต่ละใบแทน (ไม่ปนกับแถวงานซ่อมอีกต่อไป)
 */
export default async function RepairHistoryPage() {
  const [tickets, visits] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" }, deletedAt: null },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, assignedEmployee: { select: { fullName: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, assignedEmployee: { select: { fullName: true } } } } },
      orderBy: { visitDate: "desc" },
      take: 500,
    }),
  ]);
  const nameMap = await getNameMap([...tickets.map((t) => t.createdByEmail), ...visits.map((v) => v.createdByEmail)]);

  const rows: RepairHistoryRow[] = [
    ...tickets.map((t): RepairHistoryRow => ({
      key: `t${t.id}`,
      no: t.ticketNo,
      href: `/repairs/${t.ticketNo}`,
      date: t.createdAt,
      assetId: t.asset.assetId,
      assetLabel: t.asset.deviceName ?? t.asset.brand ?? "-",
      assignedUser: t.asset.assignedEmployee?.fullName ?? null,
      kind: t.type,
      detail: t.symptom,
      vendorName: t.vendorName,
      cost: t.cost != null ? Number(t.cost) : null,
      status: t.status,
      createdByEmail: t.createdByEmail,
      createdByName: resolveName(nameMap, t.createdByEmail),
    })),
    ...visits.map((v): RepairHistoryRow => ({
      key: `v${v.id}`,
      no: v.visitNo,
      // เดิมชี้ /maintenance?visit={id} ซึ่งไม่มีโค้ดตรงไหนอ่าน query นี้เลย — ตายทุกครั้ง
      // ตอนนี้มีหน้าเต็มของใบงานแล้ว (/maintenance/[visitNo])
      href: `/maintenance/${v.visitNo}`,
      date: v.visitDate,
      assetId: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? "-",
      assignedUser: v.asset.assignedEmployee?.fullName ?? null,
      kind: "visit",
      detail: v.workSummary,
      vendorName: v.vendorName,
      cost: v.totalCost != null ? Number(v.totalCost) : null,
      status: v.status,
      createdByEmail: v.createdByEmail,
      createdByName: resolveName(nameMap, v.createdByEmail),
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  // ── สรุปเบื้องหลังการ์ด 4 ใบ — คำนวณจากข้อมูลทั้งหมด ไม่ใช่ที่กรองแล้วในตาราง ──
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const isActive = (r: RepairHistoryRow) => isOpenRepairStatus(r.status);
  const active = rows.filter(isActive);
  const costed = rows.filter((r) => r.cost != null && r.cost > 0);
  const costTotal = costed.reduce((s, r) => s + (r.cost ?? 0), 0);
  const thisMonth = rows.filter((r) => r.date >= monthStart);
  const oldestActiveDate = active.length > 0 ? active.reduce((a, b) => (a.date < b.date ? a : b)).date : null;

  const ticketCount = tickets.length;
  const visitCount = visits.length;

  const toItem = (r: RepairHistoryRow): StatItem => ({
    id: r.key, href: r.href, primary: `${r.no} · ${r.assetLabel}`,
    secondary: [r.vendorName, r.detail].filter(Boolean).join(" · ") || r.assetId,
    meta: formatDate(r.date),
  });

  return (
    <PageShell subnav={<RepairSubnav />} title="ประวัติซ่อม / เคลม" subtitle="งานซ่อม เคลม และช่างเข้าหน้างานทั้งหมด — เปรียบเทียบ เรียง กรอง ส่งออก CSV ได้">
        <BackLink href="/repairs" label="กลับหน้างานซ่อม" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatDetailDialog title="งานซ่อมทั้งหมด" items={rows.map(toItem)}>
            <StatTile
              label="งานซ่อมทั้งหมด" value={String(rows.length)}
              sub={`ใบซ่อม ${ticketCount} · ช่างเข้าหน้างาน ${visitCount}`}
              icon={Wrench} accent={STAT_TILE_ACCENTS.primary}
            />
          </StatDetailDialog>
          <StatDetailDialog title="ยังไม่จบงาน" items={active.map(toItem)}>
            <StatTile
              label="ยังไม่จบงาน" value={String(active.length)}
              sub={oldestActiveDate ? `เก่าสุด ${formatDate(oldestActiveDate)}` : "ไม่มีงานค้าง"}
              icon={Clock3} accent={STAT_TILE_ACCENTS.amber}
            />
          </StatDetailDialog>
          <StatDetailDialog title="ค่าใช้จ่ายรวม" items={costed.map(toItem)}>
            <StatTile
              label="ค่าใช้จ่ายรวม" value={formatCurrency(costTotal)}
              sub={costed.length > 0 ? `เฉลี่ย ${formatCurrency(costTotal / costed.length)}/ใบ จาก ${costed.length} ใบที่ระบุราคา` : "ยังไม่มีใบระบุราคา"}
              icon={Receipt} accent={STAT_TILE_ACCENTS.violet}
            />
          </StatDetailDialog>
          <StatDetailDialog title="งานเดือนนี้" items={thisMonth.map(toItem)}>
            <StatTile
              label="งานเดือนนี้" value={String(thisMonth.length)}
              sub={`เสร็จแล้ว ${thisMonth.filter((r) => !isActive(r)).length} · ค้าง ${thisMonth.filter(isActive).length}`}
              icon={CalendarDays} accent={STAT_TILE_ACCENTS.emerald}
            />
          </StatDetailDialog>
        </div>

        <p className="text-2xs text-muted-foreground">
          ดึงข้อมูลล่าสุด {formatDateTime(now)} · แสดง 500 รายการล่าสุดต่อแหล่ง (ใบซ่อม / ช่างเข้าหน้างาน) — ช่วงวันที่เก่ากว่านั้นอาจไม่ครบ
        </p>

        <RepairHistoryTable data={rows} />
    </PageShell>
  );
}
