export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { requireAuth } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { EmployeeDepartmentDashboard, type DeptGroup } from "@/components/settings/employee-department-dashboard";

export default async function EmployeeDepartmentDashboardPage() {
  // เดิมหลายหน้าใต้ (main) พึ่ง middleware อย่างเดียวกันสิทธิ์ (CVE-2025-29927) — ยืนยันด้วย
  // requireAuth() ในหน้าเองเสมอ เหมือน rooms/page.tsx และหน้าอื่นที่แก้ไปแล้ว
  await requireAuth();

  const [employees, departments] = await Promise.all([
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: {
        id: true, fullName: true, nickname: true, jobTitle: true, employeeCode: true,
        photoPath: true, isActive: true, departmentId: true, hireDate: true, resignDate: true,
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.department.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const photoPaths = employees.map((e) => e.photoPath).filter((p): p is string => !!p);
  const signed = await getSignedUrls(photoPaths);

  const deptById = new Map(departments.map((d) => [d.id, d]));
  const groups = new Map<number | null, DeptGroup>();
  for (const d of departments) groups.set(d.id, { id: d.id, name: d.name, code: d.code, people: [] });
  // แผนก = null → "ยังไม่ระบุแผนก" ไม่ใช่ error ของข้อมูล เก็บรวมไว้ให้เห็นแทนที่จะถูกตัดทิ้งเงียบๆ
  groups.set(null, { id: null, name: "ยังไม่ระบุแผนก", code: null, people: [] });

  for (const e of employees) {
    const dept = e.departmentId != null ? deptById.get(e.departmentId) : null;
    const key = dept ? dept.id : null;
    const group = groups.get(key) ?? groups.get(null)!;
    group.people.push({
      id: e.id,
      name: e.fullName,
      nickname: e.nickname,
      jobTitle: e.jobTitle,
      employeeCode: e.employeeCode,
      isActive: e.isActive,
      photoUrl: e.photoPath ? signed[e.photoPath] ?? null : null,
      hireDate: e.hireDate ? e.hireDate.toISOString().slice(0, 10) : null,
      resignDate: e.resignDate ? e.resignDate.toISOString().slice(0, 10) : null,
    });
  }

  // ตัดแผนกที่ไม่มีคนเลยออก (ไม่งั้นการ์ดว่างเปล่าเกลื่อนหน้า) ยกเว้น "ยังไม่ระบุแผนก" ที่โชว์เฉพาะมีคนจริง
  const deptGroups = [...groups.values()]
    .filter((g) => g.people.length > 0)
    .sort((a, b) => b.people.length - a.people.length);

  return (
    <PageShell
      title="ภาพรวมพนักงานตามแผนก"
      subtitle={`${employees.length} คน · ${deptGroups.length} แผนก`}
    >
      <Link
        href="/settings?tab=emp"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> กลับไปทะเบียนพนักงาน
      </Link>
      <EmployeeDepartmentDashboard groups={deptGroups} totalEmployees={employees.length} />
    </PageShell>
  );
}
