import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { PmToolsMenu } from "./pm-tools-menu";
import { PmDashboard, type PmScheduleRow, type EmployeeOption, type PmAssetOption, type DepartmentOption, type PmBatchRow } from "./pm-dashboard";
import { PM_TYPES, CATEGORY_TO_PM_TYPE } from "@/lib/pm-types";
import { syncPmAutoChecks } from "@/lib/pm-auto-check-sync";
import type { PmTemplateOption } from "@/components/pm/template-checklist-box";

export const dynamic = "force-dynamic";

// งานที่ยังไม่เสร็จ = เอาหมดไม่จำกัดอายุ · งานที่เสร็จแล้ว = เอาแค่ 18 เดือนล่าสุด (เดียวกับ /maintenance)
// เดิม query ทุกใบไม่จำกัดจำนวน โตขึ้นเรื่อยๆ ตามประวัติ PM ที่สะสมทุกปี
const CLOSED_CUTOFF = new Date(Date.now() - 18 * 30 * 86400000);

export default async function PmPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const [schedules, employees, assets, departments, batches, categories, templateRows] = await Promise.all([
    prisma.pmSchedule.findMany({
      where: { deletedAt: null, OR: [{ status: { not: "done" } }, { dueDate: { gte: CLOSED_CUTOFF } }] },
      include: { assignedTo: true, checklistItems: { orderBy: { sortOrder: "asc" } }, asset: true },
      orderBy: { dueDate: "desc" },
    }),
    prisma.employee.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" } }),
    prisma.asset.findMany({
      where: { status: { in: ["active", "spare", "repair"] } },
      include: { category: { select: { code: true, nameTh: true } }, department: { select: { name: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // PmBatch ไม่มีช่อง status ของตัวเอง (สถานะมาจากงานย่อยข้างใน) — เก็บแบตช์ที่ยังมีงานค้างอย่างน้อย
    // 1 ชิ้นไว้เสมอ (ไม่จำกัดอายุ) + แบตช์ล่าสุด 18 เดือน ตัดเฉพาะแบตช์เก่าที่ทุกงานเสร็จหมดแล้วทิ้ง
    prisma.pmBatch.findMany({
      where: { deletedAt: null, OR: [{ scheduledDate: { gte: CLOSED_CUTOFF } }, { tasks: { some: { status: { not: "done" }, deletedAt: null } } }] },
      include: { department: { select: { name: true } }, assignedTo: { select: { fullName: true } }, tasks: { where: { deletedAt: null }, select: { status: true } } },
      orderBy: { scheduledDate: "desc" },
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
  ]);

  // ต้อง sync ก่อน map เป็น rows เพื่อให้ checked ที่โชว์เป็นค่าล่าสุดจริง (ดู pm-auto-check-sync.ts) —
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

  const rows: PmScheduleRow[] = schedules.map((s) => ({
    id: s.id,
    pmNo: s.pmNo,
    batchId: s.batchId,
    deviceType: s.deviceType,
    deviceName: s.deviceName,
    location: s.location,
    assignedToId: s.assignedToId,
    assignedToName: s.assignedTo?.fullName ?? null,
    dueDate: s.dueDate.toISOString(),
    completedDate: s.completedDate ? s.completedDate.toISOString() : null,
    status: s.status,
    notes: s.notes,
    checklistItems: s.checklistItems.map((c) => ({
      id: c.id,
      label: c.label,
      checked: autoCheckedUpdates.get(c.id)?.checked ?? c.checked,
      sortOrder: c.sortOrder,
      ruleKey: c.ruleKey,
      manualOverride: c.manualOverride,
      kind: c.kind,
      required: c.required,
      result: autoCheckedUpdates.has(c.id) ? autoCheckedUpdates.get(c.id)!.result : c.result,
      valueText: c.valueText,
    })),
  }));

  const batchRows: PmBatchRow[] = batches.map((b) => ({
    id: b.id,
    batchNo: b.batchNo,
    title: b.title,
    deviceType: b.deviceType,
    deptName: b.department?.name ?? null,
    assignedToName: b.assignedTo?.fullName ?? null,
    scheduledDate: b.scheduledDate.toISOString(),
    fiscalYear: b.fiscalYear,
    taskTotal: b.tasks.length,
    taskDone: b.tasks.filter((t) => t.status === "done").length,
  }));

  const employeeOptions: EmployeeOption[] = employees.map((e) => ({ id: e.id, fullName: e.fullName }));
  const departmentOptions: DepartmentOption[] = departments.map((d) => ({ id: d.id, name: d.name }));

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

  // "server" ใช้หมวด 01 ร่วมกับ "computer" แต่แยกด้วย itemType — AssetCategory ไม่มีชื่อแยกให้
  // จึงต้องระบุป้ายเองเฉพาะกรณีนี้เคสเดียว ที่เหลือดึงจาก DB ล้วน
  const pmCategories = PM_TYPES.map((t) => ({
    key: t.key,
    categoryCode: t.categoryCode,
    label: t.key === "server" ? "เซิร์ฟเวอร์" : t.categoryCode ? (categories.find((c) => c.code === t.categoryCode)?.nameTh ?? t.categoryCode) : "กำหนดเอง",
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

  const total = rows.length;
  const completed = rows.filter((r) => r.status === "done").length;
  const pending = total - completed;
  const completionRate = total ? Math.round((completed / total) * 100) : 0;

  return (
    <PageShell title="แผนงานบำรุงรักษา (PM)" subtitle="จัดการและติดตามแผน Preventive Maintenance">
      {/* พิมพ์สติ๊กเกอร์ QR เดิมเป็นลิงก์ระดับบนในเมนูข้าง — เป็นเครื่องมือของโมดูล PM ย้ายมาไว้ที่นี่แทน */}
      <div className="flex justify-end">
        <PmToolsMenu />
      </div>
      <PmDashboard
        initialSearch={q?.slice(0, 60)}
        schedules={rows}
        batches={batchRows}
        employees={employeeOptions}
        assetOptions={assetOptions}
        pmCategories={pmCategories}
        templates={templates}
        departments={departmentOptions}
        stats={{ total, completed, pending, completionRate }}
      />
    </PageShell>
  );
}
