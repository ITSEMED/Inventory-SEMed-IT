import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { PmDashboard, type PmScheduleRow, type EmployeeOption, type PmAssetOption, type DepartmentOption, type PmBatchRow } from "./pm-dashboard";
import { PM_TYPES, CATEGORY_TO_PM_TYPE } from "@/lib/pm-types";

export const dynamic = "force-dynamic";

export default async function PmPage() {
  const [schedules, employees, assets, departments, batches, categories] = await Promise.all([
    prisma.pmSchedule.findMany({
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
    prisma.pmBatch.findMany({
      include: { department: { select: { name: true } }, assignedTo: { select: { fullName: true } }, tasks: { select: { status: true } } },
      orderBy: { scheduledDate: "desc" },
    }),
    // เฉพาะหมวดที่ทำ PM จริง (ดู PM_TYPES) — ชื่อจริงจาก DB ไม่ hardcode ในโค้ด
    prisma.assetCategory.findMany({
      where: { code: { in: PM_TYPES.map((t) => t.categoryCode).filter((c): c is string => c !== null) } },
      select: { code: true, nameTh: true },
      orderBy: { code: "asc" },
    }),
  ]);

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
    checklistItems: s.checklistItems.map((c) => ({ id: c.id, label: c.label, checked: c.checked, sortOrder: c.sortOrder })),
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
    deviceName: a.deviceName ?? a.brand ?? a.category.nameTh,
    location: a.location ?? a.department?.name ?? null,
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

  const total = rows.length;
  const completed = rows.filter((r) => r.status === "done").length;
  const pending = total - completed;
  const completionRate = total ? Math.round((completed / total) * 100) : 0;

  return (
    <PageShell title="แผนงานบำรุงรักษา (PM)" subtitle="จัดการและติดตามแผน Preventive Maintenance">
      <PmDashboard
        schedules={rows}
        batches={batchRows}
        employees={employeeOptions}
        assetOptions={assetOptions}
        pmCategories={pmCategories}
        departments={departmentOptions}
        stats={{ total, completed, pending, completionRate }}
      />
    </PageShell>
  );
}
