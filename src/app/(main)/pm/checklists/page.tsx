import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { hasCap } from "@/lib/actions/_session";
import { TemplatesTable, type TemplateRow } from "./templates-table";

export const dynamic = "force-dynamic";

export default async function PmChecklistsPage() {
  const [templates, usage, canCreate, canUpdate] = await Promise.all([
    prisma.pmChecklistTemplate.findMany({
      orderBy: [{ deviceType: "asc" }, { code: "asc" }],
      include: { _count: { select: { items: true } } },
    }),
    prisma.pmSchedule.groupBy({ by: ["templateId"], where: { templateId: { not: null }, deletedAt: null }, _count: { _all: true } }),
    hasCap("pm:create"),
    hasCap("pm:update"),
  ]);
  const usageById = new Map(usage.map((u) => [u.templateId as number, u._count._all]));
  const rows: TemplateRow[] = templates.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    deviceType: t.deviceType,
    cycle: t.cycle,
    version: t.version,
    itemCount: t._count.items,
    usage: usageById.get(t.id) ?? 0,
    isActive: t.isActive,
  }));

  return (
    <PageShell title="แม่แบบ Checklist PM" subtitle="กำหนดรายการตรวจที่ใช้ซ้ำตอนสร้างงาน PM — ข้อผ่าน/ไม่ผ่าน/N/A, ค่าตัวเลขพร้อมเกณฑ์, ข้อบังคับ">
      <BackLink href="/pm" label="กลับแผน PM" />
      <TemplatesTable rows={rows} canCreate={canCreate} canUpdate={canUpdate} />
    </PageShell>
  );
}
