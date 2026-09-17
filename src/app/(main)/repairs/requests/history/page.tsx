import { CheckCircle2, CalendarDays, Wrench, Star } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { RepairRequestHistoryTable, type RepairRequestHistoryRow } from "@/components/repairs/repair-request-history-table";
import { getTicketConfig } from "@/lib/ticket-config";
import { formatDate, formatDateTime } from "@/lib/utils";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";

export const dynamic = "force-dynamic";

/**
 * ประวัติคำร้องแจ้งปัญหาที่ปิดแล้วทั้งหมด — แยกจาก /repairs/requests หลักซึ่งเป็นคิวงานที่ยังไม่จบ
 * บวกคำร้องปิดแล้วแค่ retentionDays ล่าสุด (กันหน้าโหลดช้าเมื่อข้อมูลสะสมนาน ๆ ไป ดู page.tsx เดิม)
 * หน้านี้ไม่มี cutoff — ดึงคำร้องปิดแล้วทั้งหมด (จำกัดแค่ 500 แถวล่าสุดกันหน้าค้างถ้าสะสมมาก)
 */
export default async function RepairRequestsHistoryPage() {
  // cfg ไม่ได้ใช้กรอง query นี้เลย (แค่ priorityLabel ตอน render) — ยิงคู่ขนานแทนรอ sequential
  const [cfg, requests] = await Promise.all([
    getTicketConfig(),
    // เฉพาะ IT support — avgRating ด้านล่างคือ "ความพึงพอใจของ IT" ต้องไม่ปนคะแนนงาน HIS/CRM (เฟส 2)
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", streamId: IT_SUPPORT_STREAM_ID },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true } } },
      orderBy: [{ closedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take: 500,
    }),
  ]);

  const rows: RepairRequestHistoryRow[] = requests.map((r) => ({
    key: `${r.id}`,
    id: r.id,
    requestNo: r.requestNo,
    reporterFullName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    departmentName: r.department?.name ?? null,
    description: r.description,
    priority: r.priority,
    priorityLabel: cfg.priorityLabels[r.priority] ?? r.priority,
    location: r.location,
    createdAt: r.createdAt,
    closedAt: r.closedAt,
    convertedTicketNo: r.convertedTicket?.ticketNo ?? null,
    rating: r.rating,
    ratingComment: r.ratingComment,
  }));

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const closedThisMonth = rows.filter((r) => r.closedAt && r.closedAt >= monthStart);
  const converted = rows.filter((r) => r.convertedTicketNo != null);
  const rated = rows.filter((r) => r.rating != null);
  const avgRating = rated.length > 0 ? (rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length).toFixed(1) : null;

  const toItem = (r: RepairRequestHistoryRow): StatItem => ({
    id: r.key, href: `/repairs/requests/${r.id}`, primary: `${r.requestNo} · ${r.reporterFullName}`,
    secondary: r.description, meta: r.closedAt ? formatDate(r.closedAt) : undefined,
  });

  return (
    <PageShell title="ประวัติคำร้องแจ้งปัญหา" subtitle="คำร้องที่ปิดแล้วทั้งหมด — ไม่จำกัดช่วงเวลา (หน้าหลักโชว์แค่ที่ปิดภายในช่วงที่ตั้งค่าไว้)">
        <BackLink href="/repairs/requests" label="กลับหน้าคำร้องแจ้งปัญหา" />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatDetailDialog title="ปิดแล้วทั้งหมด" items={rows.map(toItem)}>
            <StatTile
              label="ปิดแล้วทั้งหมด" value={String(rows.length)}
              sub={rows.length >= 500 ? "แสดงสูงสุด 500 รายการล่าสุด" : "ทุกรายการที่ปิดแล้ว"}
              icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald}
            />
          </StatDetailDialog>
          <StatDetailDialog title="ปิดเดือนนี้" items={closedThisMonth.map(toItem)}>
            <StatTile
              label="ปิดเดือนนี้" value={String(closedThisMonth.length)}
              sub={`นับจาก ${formatDate(monthStart)}`}
              icon={CalendarDays} accent={STAT_TILE_ACCENTS.primary}
            />
          </StatDetailDialog>
          <StatDetailDialog title="แปลงเป็นใบซ่อม" items={converted.map(toItem)}>
            <StatTile
              label="แปลงเป็นใบซ่อม" value={String(converted.length)}
              sub={`${rows.length > 0 ? Math.round((converted.length / rows.length) * 100) : 0}% ของทั้งหมด`}
              icon={Wrench} accent={STAT_TILE_ACCENTS.violet}
            />
          </StatDetailDialog>
          <StatTile
            label="คะแนนเฉลี่ย" value={avgRating ?? "-"}
            sub={rated.length > 0 ? `จาก ${rated.length} รายการที่ให้คะแนน` : "ยังไม่มีคนให้คะแนน"}
            icon={Star} accent={STAT_TILE_ACCENTS.amber}
          />
        </div>

        <p className="text-2xs text-muted-foreground">ดึงข้อมูลล่าสุด {formatDateTime(now)}{rows.length >= 500 ? " · แสดง 500 รายการล่าสุด" : ""}</p>

        <RepairRequestHistoryTable data={rows} />
    </PageShell>
  );
}
