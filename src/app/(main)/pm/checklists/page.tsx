import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { hasCap } from "@/lib/actions/_session";
import { PmChecklistsNx } from "@/components/pm/pm-checklists-nx";
import type { TemplateView } from "@/lib/pm/pm-checklists-view.pure";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const num = (v: { toString(): string } | null) => (v == null ? "" : String(Number(v)));

/**
 * รายการแม่แบบ Checklist ของ PM — หน้าจอ: components/pm/pm-checklists-nx.tsx · ตรรกะ: lib/pm/pm-checklists-view.pure.ts
 * ดึงข้อตรวจของทุกแม่แบบมาด้วย เพราะหน้านี้แสดงใบตรวจของแม่แบบที่เลือกทันที (แม่แบบมีหลักสิบ ข้อรวมหลักร้อย)
 */
export default async function PmChecklistsPage() {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  const [rows, usage, canCreate, canUpdate] = await Promise.all([
    prisma.pmChecklistTemplate.findMany({
      orderBy: [{ deviceType: "asc" }, { code: "asc" }],
      include: { items: { orderBy: { sortOrder: "asc" } } },
    }),
    prisma.pmSchedule.groupBy({ by: ["templateId"], where: { templateId: { not: null }, deletedAt: null }, _count: { _all: true } }),
    hasCap("pm:create"),
    hasCap("pm:update"),
  ]);
  const usageById = new Map(usage.map((u) => [u.templateId as number, u._count._all]));
  const templates: TemplateView[] = rows.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    description: t.description ?? "",
    deviceType: t.deviceType,
    cycle: t.cycle,
    version: t.version,
    isActive: t.isActive,
    usage: usageById.get(t.id) ?? 0,
    items: t.items.map((i) => ({ kind: i.kind, label: i.label, unit: i.unit, min: num(i.minValue), max: num(i.maxValue), required: i.required, ruleKey: i.ruleKey })),
  }));

  return (
    <PageShell title="แม่แบบ Checklist PM" subtitle="ใบตรวจต้นฉบับของแต่ละชนิดอุปกรณ์ ใช้ซ้ำตอนสร้างงาน PM">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PmChecklistsNx templates={templates} canCreate={canCreate} canUpdate={canUpdate} />
        </div>
      </div>
    </PageShell>
  );
}
