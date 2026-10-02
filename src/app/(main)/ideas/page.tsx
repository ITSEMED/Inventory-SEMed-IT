import { Lightbulb, Search, PauseCircle, Rocket } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { getCachedIdeas } from "@/lib/improvement-ideas-query";
import { requireCap } from "@/lib/actions/_session";
import { TH_TIME_ZONE } from "@/lib/utils";
import { IdeaListClient } from "./idea-list-client";

export const dynamic = "force-dynamic";

export default async function IdeaBoardPage() {
  // requireCap ที่นี่คือด่านตรวจสิทธิ์จริง (ฟังก์ชัน cache ด้านล่างไม่เช็คสิทธิ์เอง — ดูคอมเมนต์ใน
  // improvement-ideas-query.ts)
  await requireCap("idea:update");
  const cachedIdeas = await getCachedIdeas();
  // unstable_cache เก็บผลลัพธ์ผ่าน JSON.stringify/parse — cache hit จะได้ Date กลับมาเป็น string ธรรมดา
  // ต้อง revive ก่อนเรียก .getFullYear()/.getMonth()/.getTime() ตรงๆ ไม่งั้นพังเฉพาะตอน cache hit
  const ideas = cachedIdeas.map((i) => ({
    ...i,
    createdAt: new Date(i.createdAt),
    rejectedAt: i.rejectedAt ? new Date(i.rejectedAt) : null,
    promotedAt: i.promotedAt ? new Date(i.promotedAt) : null,
  }));

  const newCount = ideas.filter((i) => i.status === "new").length;
  const reviewingCount = ideas.filter((i) => i.status === "reviewing").length;
  const parkedCount = ideas.filter((i) => i.status === "parked").length;
  const now = new Date();
  const promotedThisMonth = ideas.filter(
    (i) => i.status === "promoted" && i.promotedAt && i.promotedAt.getFullYear() === now.getFullYear() && i.promotedAt.getMonth() === now.getMonth()
  ).length;

  const rows = ideas.map((i) => ({
    id: i.id,
    ideaNo: i.ideaNo,
    title: i.title,
    systemTag: i.systemTag,
    reporterName: i.reporterName,
    department: i.department?.name ?? null,
    status: i.status,
    published: i.published,
    supporterCount: i.supporters.length,
    createdAt: i.createdAt,
    projectId: i.project?.id ?? null,
    projectName: i.project?.name ?? null,
  }));

  return (
    <PageShell title="ไอเดียปรับปรุงพัฒนาระบบ" subtitle="ไอเดียที่เสนอเข้ามาผ่าน /improvement-ideas">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatTile label="ใหม่" value={String(newCount)} sub="ยังไม่มีใครพิจารณา" icon={Lightbulb} accent={STAT_TILE_ACCENTS.violet} />
        <StatTile label="กำลังพิจารณา" value={String(reviewingCount)} sub="อยู่ระหว่างตัดสินใจ" icon={Search} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="พักไว้" value={String(parkedCount)} sub="รอโอกาส/งบประมาณ" icon={PauseCircle} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ยกเป็นโครงการเดือนนี้" value={String(promotedThisMonth)} sub={now.toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: TH_TIME_ZONE })} icon={Rocket} accent={STAT_TILE_ACCENTS.emerald} />
      </div>

      <IdeaListClient rows={rows} />
    </PageShell>
  );
}
