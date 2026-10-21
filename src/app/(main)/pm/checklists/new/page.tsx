import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { TemplateEditor, type EditorInit } from "../template-editor";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** สร้างแม่แบบใหม่ — ?from=<id> = ทำสำเนาจากแม่แบบเดิม (ข้อเดียวกัน รหัส/ชื่อให้ตั้งใหม่) */
export default async function NewTemplatePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  await requireCap("pm:create");
  const { from } = await searchParams;
  const fromId = Number(from);
  const src = Number.isInteger(fromId) && fromId > 0
    ? await prisma.pmChecklistTemplate.findUnique({ where: { id: fromId }, include: { items: { orderBy: { sortOrder: "asc" } } } })
    : null;

  const init: EditorInit = src
    ? {
        code: "",
        name: `${src.name} (สำเนา)`,
        description: src.description ?? "",
        deviceType: src.deviceType,
        cycle: src.cycle,
        items: src.items.map((i) => ({
          kind: i.kind,
          label: i.label,
          unit: i.unit,
          minValue: i.minValue == null ? null : Number(i.minValue),
          maxValue: i.maxValue == null ? null : Number(i.maxValue),
          required: i.required,
          ruleKey: i.ruleKey,
        })),
      }
    : { code: "", name: "", description: "", deviceType: "server", cycle: "monthly", items: [] };

  return (
    <PageShell title="สร้างแม่แบบ Checklist" subtitle={src ? `ทำสำเนาจาก ${src.code}` : "กำหนดรายการตรวจ PM ที่ใช้ซ้ำได้"}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <TemplateEditor mode="create" init={init} sourceCode={src?.code} />
        </div>
      </div>
    </PageShell>
  );
}
