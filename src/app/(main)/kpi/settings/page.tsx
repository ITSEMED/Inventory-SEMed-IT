import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionCard } from "@/components/ui/section-card";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { KpiSettingsView, type MetricSettingRow } from "./kpi-settings-view";
import { KpiFormLayoutEditor } from "@/components/settings/kpi-form-layout-editor";
import { Y1DepartmentPicker } from "./y1-department-picker";

export const dynamic = "force-dynamic";

const CADENCE_LABEL = { monthly: "รายเดือน", quarterly: "รายไตรมาส", yearly: "รายปี" } as const;

export default async function KpiSettingsPage() {
  await requireAuth();
  const canAdmin = await hasCap("kpi:admin");

  const [rows, departments, projectDeptSetting] = await Promise.all([
    prisma.kpiMetric.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: "asc" }],
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.appSetting.findUnique({ where: { key: "kpi_project_department_ids" } }),
  ]);
  const y1DepartmentIds = (projectDeptSetting?.value ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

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
    isHistorical: m.effectiveToYear != null && (m.effectiveToYear * 100 + (m.effectiveToMonth ?? 12)) < historicalCutoff(),
  }));

  return (
    <PageShell title="ตั้งค่า KPI แผนก IT" subtitle="แก้เป้าหมาย/ข้อความหัวใบ ISO/ช่วงที่บังคับใช้ — ไม่ต้องแก้โค้ด">
      {/* หน้านี้เข้าถึงจาก Settings → แท็บ "ระบบ" (SYSTEM_LINKS ใน settings-client.tsx) เสมอ ไม่ใช่จาก
          /kpi — ปุ่มย้อนกลับต้องพากลับไปแท็บเดิม ไม่ใช่ /settings เฉยๆ (ดีฟอลต์เด้งไปแท็บ "ผู้ใช้งาน"
          แทน เสียบริบทที่มาเดิม) ผู้ใช้แจ้ง 2569-09-03 */}
      <BackLink href="/settings?tab=system" label="กลับหน้าตั้งค่า" className="w-fit" />
      {!canAdmin ? (
        <p className="mt-3 text-sm text-muted-foreground">
          หน้านี้เฉพาะผู้ดูแลระบบ (สิทธิ์ <code>kpi:admin</code>) เท่านั้น
        </p>
      ) : (
        <>
          <KpiSettingsView metrics={metrics} />
          <SectionCard title="แผนก IT (สำหรับ KPI Y1 — โครงการพัฒนาที่ปิดจบสำเร็จ)" className="mt-6" contentClassName="space-y-3">
            <p className="text-xs text-muted-foreground">
              Y1 นับโครงการใน /budget/projects ที่ปิดจบ (สถานะ &ldquo;เสร็จแล้ว&rdquo;) เฉพาะของแผนกที่เลือกไว้นี้เท่านั้น —
              เลือกได้มากกว่า 1 แผนก ไม่ตั้งค่าเลย = KPI ข้อนี้แสดง &ldquo;คำนวณไม่ได้&rdquo;เสมอ
            </p>
            <Y1DepartmentPicker departments={departments} selectedIds={y1DepartmentIds} />
          </SectionCard>
          <SectionCard title="แม่แบบพิมพ์ PDF (FM-MR-16-1)" className="mt-6" contentClassName="space-y-3">
            <p className="text-xs text-muted-foreground">
              อัปโหลดไฟล์ PDF ต้นฉบับว่างที่ QMR อนุมัติแล้ว แล้ววางตำแหน่งช่องที่จะพิมพ์ทับ — ใบเดียวใช้ได้ทุก KPI
            </p>
            <KpiFormLayoutEditor />
          </SectionCard>
        </>
      )}
    </PageShell>
  );
}

/** ปี+เดือน (ตัวเลขเดียว yyyymm) ของ "ตอนนี้" ตามปฏิทินไทย — ใช้แยก KPI ประวัติศาสตร์ที่หมดผลไปแล้ว */
function historicalCutoff(): number {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.getUTCFullYear() * 100 + (now.getUTCMonth() + 1);
}
