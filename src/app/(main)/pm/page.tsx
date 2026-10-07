import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOperator, hasCap, requireCap } from "@/lib/actions/_session";
import { currentFiscalYearBE } from "@/lib/utils";
import { thDateKey } from "@/lib/business-hours";
import { PM_TYPES, CATEGORY_TO_PM_TYPE } from "@/lib/pm-types";
import { syncPmAutoChecks } from "@/lib/pm-auto-check-sync";
import { evaluateClose, summarizeProgress, type PmItemKindValue, type PmItemResultValue } from "@/lib/pm-item-result";
import { assetState, daysBetweenKeys, fiscalYearKeys, inFiscalYear, shortDate, summarizeCoverage } from "@/lib/pm/pm-view.pure";
import { PmOverviewNx, type PmRoundView, type PmTaskView } from "@/components/pm/pm-overview-nx";
import type { DepartmentOption, EmployeeOption, PmAssetOption } from "@/components/pm/pm-options";
import type { PmTemplateOption } from "@/components/pm/template-checklist-box";

export const dynamic = "force-dynamic";

// งานที่ยังไม่เสร็จ = เอาหมดไม่จำกัดอายุ · งานที่เสร็จแล้ว = เอาแค่ 18 เดือนล่าสุด (เดียวกับ /maintenance)
// ปีงบปัจจุบันอยู่ในช่วง 18 เดือนเสมอ ชุดเดียวกันนี้จึงใช้นับความครอบคลุมของปีงบได้ด้วย
const closedCutoff = () => new Date(Date.now() - 18 * 30 * 86400000);
const dateKey = (d: Date) => d.toISOString().slice(0, 10);
const thTodayKey = () => thDateKey(new Date());

export default async function PmPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  await requireCap("pm:view");
  const cutoff = closedCutoff();
  const [schedules, employees, assets, departments, batches, categories, templateRows, op, canCreate, canDelete] = await Promise.all([
    prisma.pmSchedule.findMany({
      where: { deletedAt: null, OR: [{ status: { not: "done" } }, { dueDate: { gte: cutoff } }] },
      include: {
        assignedTo: { select: { fullName: true } },
        checklistItems: { orderBy: { sortOrder: "asc" }, include: { repairTicket: { select: { ticketNo: true } } } },
        asset: { select: { assetId: true } },
        batch: { select: { batchNo: true } },
      },
      orderBy: { dueDate: "desc" },
    }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare", "repair"] } },
      include: { category: { select: { code: true, nameTh: true } }, department: { select: { id: true, name: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // PmBatch ไม่มีช่อง status ของตัวเอง (สถานะมาจากงานย่อยข้างใน) — เก็บแบตช์ที่ยังมีงานค้างอย่างน้อย
    // 1 ชิ้นไว้เสมอ (ไม่จำกัดอายุ) + แบตช์ล่าสุด 18 เดือน ตัดเฉพาะแบตช์เก่าที่ทุกงานเสร็จหมดแล้วทิ้ง
    prisma.pmBatch.findMany({
      where: { deletedAt: null, OR: [{ scheduledDate: { gte: cutoff } }, { tasks: { some: { status: { not: "done" }, deletedAt: null } } }] },
      select: { id: true, batchNo: true, title: true, scheduledDate: true, assignedTo: { select: { fullName: true } } },
      orderBy: { scheduledDate: "asc" },
    }),
    // เฉพาะหมวดที่ทำ PM จริง (ดู PM_TYPES) — ชื่อจริงจาก DB ไม่ hardcode ในโค้ด
    prisma.assetCategory.findMany({
      where: { code: { in: PM_TYPES.map((t) => t.categoryCode).filter((c): c is string => c !== null) } },
      select: { code: true, nameTh: true },
      orderBy: { code: "asc" },
    }),
    prisma.pmChecklistTemplate.findMany({
      where: { isActive: true },
      orderBy: [{ deviceType: "asc" }, { code: "asc" }],
      include: { items: { orderBy: { sortOrder: "asc" } } },
    }),
    getOperator(),
    hasCap("pm:create"),
    hasCap("pm:delete"),
  ]);

  // ต้อง sync ก่อนสรุปผล เพื่อให้ความคืบหน้าที่โชว์เป็นค่าล่าสุดจริง (ดู pm-auto-check-sync.ts) —
  // คืน Map ของ item ที่เพิ่งเปลี่ยนแทนการ query schedules ซ้ำรอบสอง
  const autoCheckedUpdates = await syncPmAutoChecks(
    schedules.map((s) => ({
      id: s.id,
      deviceType: s.deviceType,
      assetId: s.assetId,
      status: s.status,
      checklistItems: s.checklistItems.map((c) => ({ id: c.id, ruleKey: c.ruleKey, checked: c.checked, manualOverride: c.manualOverride, kind: c.kind, result: c.result })),
    }))
  );

  // "server" ใช้หมวด 01 ร่วมกับ "computer" แต่แยกด้วย itemType — AssetCategory ไม่มีชื่อแยกให้
  // จึงต้องระบุป้ายเองเฉพาะกรณีนี้เคสเดียว ที่เหลือดึงจาก DB ล้วน
  const pmCategories = PM_TYPES.map((t) => ({
    key: t.key,
    categoryCode: t.categoryCode,
    label: t.key === "server" ? "เซิร์ฟเวอร์" : t.categoryCode ? (categories.find((c) => c.code === t.categoryCode)?.nameTh ?? t.categoryCode) : "กำหนดเอง",
  }));
  const typeLabel = new Map(pmCategories.map((c) => [c.key, c.label]));

  const todayKey = thTodayKey();
  const fyBE = currentFiscalYearBE(new Date(`${todayKey}T12:00:00`));
  const fy = fiscalYearKeys(fyBE);

  const tasks: PmTaskView[] = schedules.map((s) => {
    const items = s.checklistItems.map((c) => ({
      id: c.id, label: c.label, kind: c.kind as PmItemKindValue, required: c.required, valueText: c.valueText, note: c.note,
      result: (autoCheckedUpdates.has(c.id) ? autoCheckedUpdates.get(c.id)!.result : c.result) as PmItemResultValue | null,
    }));
    const progress = summarizeProgress(items);
    const failLabels = items.filter((i) => i.kind !== "section" && i.result === "fail").map((i) => i.label);
    return {
      id: s.id,
      pmNo: s.pmNo,
      batchId: s.batchId,
      batchNo: s.batch?.batchNo ?? null,
      deviceName: s.deviceName,
      typeLabel: typeLabel.get(s.deviceType) ?? s.deviceType,
      assetId: s.asset?.assetId ?? null,
      place: s.location?.trim() || "ไม่ระบุสถานที่",
      assignedToName: s.assignedTo?.fullName ?? null,
      dueKey: dateKey(s.dueDate),
      doneKey: s.completedDate ? dateKey(s.completedDate) : null,
      status: s.status,
      answered: progress.answered,
      total: progress.total,
      // ผลรวมมาจากรายข้อเสมอ (CONTEXT.md "PM overall result") — ปิดทั้งที่ตรวจไม่ครบก็นับเป็นไม่ผ่าน
      failed: s.status === "done" && evaluateClose(items).overall !== "ผ่าน",
      failLabels,
      ticketNo: s.checklistItems.find((c) => c.repairTicket)?.repairTicket?.ticketNo ?? null,
    };
  });

  const rounds: PmRoundView[] = batches.map((b) => ({ id: b.id, batchNo: b.batchNo, title: b.title, assignedToName: b.assignedTo?.fullName ?? null, dueKey: dateKey(b.scheduledDate) }));

  // ความครอบคลุมของปีงบ: เครื่องที่ตั้ง pmRequired และยังใช้งานอยู่ (active/spare — ตัวหารเดียวกับการแจ้งเตือน "ยังไม่ตรวจ PM ปีนี้" ใน alerts.ts)
  const fyTasksByAsset = new Map<number, { status: PmTaskView["status"]; failed: boolean; dueKey: string; doneKey: string | null }[]>();
  schedules.forEach((s, i) => {
    const t = tasks[i];
    if (s.assetId == null || !inFiscalYear(t.dueKey, fyBE)) return;
    fyTasksByAsset.set(s.assetId, [...(fyTasksByAsset.get(s.assetId) ?? []), { status: t.status, failed: t.failed, dueKey: t.dueKey, doneKey: t.doneKey }]);
  });
  const coverage = summarizeCoverage(
    assets.filter((a) => a.pmRequired && (a.status === "active" || a.status === "spare")).map((a) => ({
      deptId: a.department?.id ?? null, deptName: a.department?.name ?? null, state: assetState(fyTasksByAsset.get(a.id) ?? [], todayKey),
    }))
  );

  const employeeOptions: EmployeeOption[] = employees.map((e) => ({ id: e.id, fullName: e.fullName }));
  const departmentOptions: DepartmentOption[] = departments;
  const assetOptions: PmAssetOption[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    // ยี่ห้อ+รุ่นด้วย — เดิมแค่ deviceName ?? brand ทำให้เครื่องรุ่นเดียวกันหลายเครื่องขึ้นชื่อเหมือนกันหมด
    deviceName: [a.deviceName, a.brand, a.series].filter(Boolean).join(" ") || a.category.nameTh,
    location: a.location ?? a.department?.name ?? null,
    department: a.department?.name ?? null,
    categoryCode: a.category.code,
    categoryName: a.category.nameTh,
    // หมวด 01 มีทั้งคอมพิวเตอร์และเซิร์ฟเวอร์ปน — แยกด้วย itemType เหมือนเดิม หมวดอื่น map ตรงตัว
    deviceType: a.category.code === "01" && a.itemType?.toLowerCase() === "server" ? "server" : (CATEGORY_TO_PM_TYPE[a.category.code] ?? "custom"),
  }));

  const templates: PmTemplateOption[] = templateRows.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    deviceType: t.deviceType,
    cycle: t.cycle,
    version: t.version,
    items: t.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      label: i.label,
      unit: i.unit,
      minValue: i.minValue == null ? null : Number(i.minValue),
      maxValue: i.maxValue == null ? null : Number(i.maxValue),
      required: i.required,
    })),
  }));

  // ตัวกรอง "ของฉัน" เทียบชื่อพนักงานของผู้รับผิดชอบ — หาจากอีเมลก่อน (AppUser.email กับ Employee.email สะกดต่างกันได้ จึงถอยไปใช้ชื่อในบัญชี)
  const meEmail = op.email?.toLowerCase();
  const meName = (meEmail && employees.find((e) => e.email?.toLowerCase() === meEmail)?.fullName) || op.name;

  return (
    <PageShell title="แผนงานบำรุงรักษา (PM)" subtitle="จัดการและติดตามแผน Preventive Maintenance">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PmOverviewNx
            tasks={tasks} rounds={rounds} coverage={coverage}
            fyBE={fyBE} fyRangeLabel={`${shortDate(fy.startKey)} – ${shortDate(fy.endKey)}`} daysLeft={Math.max(0, daysBetweenKeys(todayKey, fy.endKey))}
            todayKey={todayKey} meName={meName ?? null} initialSearch={q?.slice(0, 60)} canCreate={canCreate} canDelete={canDelete}
            employees={employeeOptions} assetOptions={assetOptions} departments={departmentOptions} pmCategories={pmCategories} templates={templates}
          />
        </div>
      </div>
    </PageShell>
  );
}
