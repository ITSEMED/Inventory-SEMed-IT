import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { TemplateEditor, type EditorInit } from "../../template-editor";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function EditTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  await requireCap("pm:update");
  const { id } = await params;
  const tid = Number(id);
  if (!Number.isInteger(tid) || tid <= 0) notFound();
  const [t, usage] = await Promise.all([
    prisma.pmChecklistTemplate.findUnique({ where: { id: tid }, include: { items: { orderBy: { sortOrder: "asc" } } } }),
    prisma.pmSchedule.count({ where: { templateId: tid, deletedAt: null } }),
  ]);
  if (!t) notFound();

  const init: EditorInit = {
    code: t.code,
    name: t.name,
    description: t.description ?? "",
    deviceType: t.deviceType,
    cycle: t.cycle,
    items: t.items.map((i) => ({
      kind: i.kind,
      label: i.label,
      unit: i.unit,
      minValue: i.minValue == null ? null : Number(i.minValue),
      maxValue: i.maxValue == null ? null : Number(i.maxValue),
      required: i.required,
      ruleKey: i.ruleKey,
    })),
  };

  return (
    <PageShell title={`แก้ไขแม่แบบ ${t.code}`} subtitle={t.name}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <TemplateEditor mode="edit" templateId={t.id} init={init} usage={usage} version={t.version} />
        </div>
      </div>
    </PageShell>
  );
}
