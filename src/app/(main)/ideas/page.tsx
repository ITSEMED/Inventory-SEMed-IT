import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getCachedIdeas } from "@/lib/improvement-ideas-query";
import { requireCap } from "@/lib/actions/_session";
import { daysUntil } from "@/lib/utils";
import type { IdeaView } from "@/lib/idea/idea-view.pure";
import { NxIdeas } from "@/components/ideas/nx-ideas";

export const dynamic = "force-dynamic";

/** ค่าจาก unstable_cache เป็น Date ตอน cache miss และเป็นข้อความตอน cache hit — แปลงเป็นข้อความ ISO ให้เหมือนกันทั้งสองทาง */
const iso = (d: Date | string) => new Date(d).toISOString();

export default async function IdeaBoardPage() {
  // requireCap ที่นี่คือด่านตรวจสิทธิ์จริง (ฟังก์ชัน cache ด้านล่างไม่เช็คสิทธิ์เอง — ดูคอมเมนต์ใน
  // improvement-ideas-query.ts)
  await requireCap("idea:view");
  const cached = await getCachedIdeas();

  // อายุของใบคิดฝั่ง server ตามเวลาไทย (นอกฟังก์ชันแคช เพราะผูกกับ "วันนี้") แล้วส่งลง client
  const ideas: IdeaView[] = cached.map((i) => {
    const decided = i.status === "promoted" ? i.promotedAt : i.status === "rejected" ? i.rejectedAt : null;
    return {
      id: i.id,
      ideaNo: i.ideaNo,
      trackToken: i.trackToken,
      title: i.title,
      systemTag: i.systemTag,
      reporterName: i.reporterName,
      department: i.department?.name ?? null,
      status: i.status,
      published: i.published,
      description: i.description,
      frequency: i.frequency,
      workaround: i.workaround,
      rejectionReason: i.rejectionReason,
      decidedAt: decided ? iso(decided) : null,
      createdAt: iso(i.createdAt),
      ageDays: Math.max(0, -(daysUntil(i.createdAt) ?? 0)),
      projectId: i.project?.id ?? null,
      projectName: i.project?.name ?? null,
      supporters: i.supporters.map((s) => ({ id: s.id, name: s.employee.fullName, department: s.employee.department?.name ?? null, createdAt: iso(s.createdAt) })),
    };
  });

  const waiting = ideas.filter((i) => i.status === "new" || i.status === "reviewing").length;
  const subtitle = ideas.length
    ? `รอตัดสินใจ ${waiting} ใบ · เผยแพร่อยู่ ${ideas.filter((i) => i.published).length} ใบ · ไอเดียไม่มีกำหนดเวลา`
    : "ข้อเสนอจากพนักงาน รอ IT พิจารณา ไม่มีกำหนดเวลา";

  return (
    <PageShell title="ไอเดียปรับปรุงพัฒนาระบบ" subtitle={subtitle}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxIdeas ideas={ideas} />
        </div>
      </div>
    </PageShell>
  );
}
