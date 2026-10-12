import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { todayISOInThailand } from "@/lib/utils";
import { KpiSettingsView, type MetricSettingRow } from "./kpi-settings-view";
import { KpiFormLayoutEditor } from "@/components/settings/kpi-form-layout-editor";

export const dynamic = "force-dynamic";

const CADENCE_LABEL = { monthly: "รายเดือน", quarterly: "รายไตรมาส", yearly: "รายปี" } as const;

export default async function KpiSettingsPage() {
  await requireAuth();
  const canAdmin = await hasCap("kpi:admin");
  if (!canAdmin) {
    return (
      <PageShell title="ตั้งค่า KPI แผนก IT" subtitle="แก้เป้าหมาย/ข้อความหัวใบ ISO/ช่วงที่บังคับใช้ — ไม่ต้องแก้โค้ด">
        <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />
        <p className="mt-3 text-sm text-muted-foreground">หน้านี้เฉพาะผู้ดูแลระบบ (สิทธิ์ <code>kpi:admin</code>) เท่านั้น</p>
      </PageShell>
    );
  }

  const [rows, departments, projectDeptSetting] = await Promise.all([
    prisma.kpiMetric.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }] }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.appSetting.findUnique({ where: { key: "kpi_project_department_ids" } }),
  ]);
  const y1DepartmentIds = (projectDeptSetting?.value ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

  // ปี+เดือนของ "ตอนนี้" ตามปฏิทินไทย (yyyymm) — ใช้แยกตัวชี้วัดที่หมดผลไปแล้ว
  const today = todayISOInThailand();
  const cutoff = Number(today.slice(0, 4)) * 100 + Number(today.slice(5, 7));
  const metrics: MetricSettingRow[] = rows.map((m) => ({
    id: m.id,
    key: m.key,
    name: m.name,
    role: m.role,
    cadenceLabel: CADENCE_LABEL[m.cadence],
    autoSourceKey: m.autoSourceKey,
    objective: m.objective,
    indicator: m.indicator,
    formula: m.formula,
    targetText: m.targetText,
    targetValue: m.targetValue != null ? Number(m.targetValue) : null,
    unit: m.unit,
    verifierName: m.verifierName,
    approverName: m.approverName,
    approverTitle: m.approverTitle,
    effectiveFromYear: m.effectiveFromYear,
    effectiveFromMonth: m.effectiveFromMonth,
    effectiveToYear: m.effectiveToYear,
    effectiveToMonth: m.effectiveToMonth,
    isHistorical: m.effectiveToYear != null && m.effectiveToYear * 100 + (m.effectiveToMonth ?? 12) < cutoff,
  }));

  return (
    <PageShell title="ตั้งค่า KPI แผนก IT" subtitle="แก้เป้าหมาย/ข้อความหัวใบ ISO/ช่วงที่บังคับใช้ — ไม่ต้องแก้โค้ด">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <KpiSettingsView metrics={metrics} departments={departments} y1DepartmentIds={y1DepartmentIds} />
        </div>
      </div>
      {/* ตัวแก้ไขลากวางยังธีมเดิม — ต้องอยู่นอก .nasx (ปุ่ม Tailwind ใต้ .nasx เสียพื้นและขอบ ดู CLAUDE.md) */}
      <div className="mx-auto w-full max-w-[1560px] px-4 pb-10">
        <KpiFormLayoutEditor />
      </div>
    </PageShell>
  );
}
