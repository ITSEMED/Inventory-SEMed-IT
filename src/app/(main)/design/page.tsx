import { Palette, Clock, Hourglass, CheckCircle2 } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { getCachedDesignRequests } from "@/lib/design-requests-query";
import { requireCap } from "@/lib/actions/_session";
import { TH_TIME_ZONE } from "@/lib/utils";
import { DesignListClient } from "./design-list-client";

export const dynamic = "force-dynamic";

export default async function DesignBoardPage() {
  // requireCap ที่นี่คือด่านตรวจสิทธิ์จริง (ฟังก์ชัน cache ด้านล่างไม่เช็คสิทธิ์เอง — ดูคอมเมนต์ใน
  // design-requests-query.ts)
  await requireCap("design:update");
  const cachedRequests = await getCachedDesignRequests();
  // unstable_cache เก็บผลลัพธ์ผ่าน JSON.stringify/parse — cache hit จะได้ Date กลับมาเป็น string ธรรมดา
  // (ไม่ใช่ Date object) ต้อง revive ก่อนเรียก .getFullYear()/.getMonth()/.getTime() ตรงๆ ไม่งั้นพัง
  // ทั้งหน้าเฉพาะตอน cache hit (เจอบั๊กคลาสเดียวกับ /repairs, /reports/mttr, /agent-computers)
  const requests = cachedRequests.map((r) => ({
    ...r,
    requestedDueDate: new Date(r.requestedDueDate),
    committedDueDate: r.committedDueDate ? new Date(r.committedDueDate) : null,
    deliveredAt: r.deliveredAt ? new Date(r.deliveredAt) : null,
    createdAt: new Date(r.createdAt),
  }));

  const openCount = requests.filter((r) => r.status === "new").length;
  const inProgressCount = requests.filter((r) => r.status === "accepted" || r.status === "in_progress" || r.status === "review").length;
  const waitingCount = requests.filter((r) => r.status === "waiting_info").length;
  const now = new Date();
  const deliveredThisMonth = requests.filter(
    (r) => r.status === "delivered" && r.deliveredAt && r.deliveredAt.getFullYear() === now.getFullYear() && r.deliveredAt.getMonth() === now.getMonth()
  ).length;

  const rows = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    title: r.title,
    workType: r.workType,
    requesterName: r.requesterName,
    department: r.department?.name ?? null,
    status: r.status,
    assignedToEmail: r.assignedToEmail,
    requestedDueDate: r.requestedDueDate,
    committedDueDate: r.committedDueDate,
    createdAt: r.createdAt,
    hasOpenPause: r.pauses.some((p) => p.endedAt === null),
  }));

  return (
    <PageShell title="งานสั่งทำกราฟิก" subtitle="คำร้องที่แจ้งเข้ามาผ่าน /design-request">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatTile label="รอรับงาน" value={String(openCount)} sub="ยังไม่มีใครรับ" icon={Palette} accent={STAT_TILE_ACCENTS.violet} />
        <StatTile label="กำลังดำเนินการ" value={String(inProgressCount)} sub="รับแล้ว/กำลังทำ/รอตรวจ" icon={Clock} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="หยุดรอข้อมูล" value={String(waitingCount)} sub="นาฬิกาหยุดอยู่" icon={Hourglass} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ส่งงานแล้วเดือนนี้" value={String(deliveredThisMonth)} sub={now.toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: TH_TIME_ZONE })} icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
      </div>

      <DesignListClient rows={rows} />
    </PageShell>
  );
}
