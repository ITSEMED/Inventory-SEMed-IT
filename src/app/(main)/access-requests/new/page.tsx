import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireCap } from "@/lib/actions/_session";
import { getDepartments } from "@/lib/lookups";
import { NewAccessRequestForm } from "./new-access-request-form";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function NewAccessRequestPage() {
  const denied = await viewGate("access:view");
  if (denied) return denied;
  await requireCap("access:create");

  const [departments, systemOptions, employees, templates, positions] = await Promise.all([
    getDepartments(),
    prisma.accessSystemOption.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      include: { variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, jobTitle: true, department: { select: { id: true, name: true } } },
    }),
    // สายอนุมัติของทุกประเภท — ใช้โชว์ในแถบข้างว่าใบที่กำลังจะสร้างต้องผ่านใครบ้าง ก่อนกดสร้างจริง
    prisma.accessApprovalTemplate.findMany({
      select: { kind: true, steps: { where: { isActive: true }, orderBy: { stepNo: "asc" }, select: { stepNo: true, label: true, mode: true, approverKind: true, printedName: true } } },
    }),
    // เลือกจากทะเบียนตำแหน่ง หรือพิมพ์ใหม่ก็ได้ — ตัวที่พิมพ์ใหม่ถูกบันทึกเข้าทะเบียนอัตโนมัติตอนสร้างคำขอ
    prisma.position.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);

  return (
    <PageShell subnav={<AccessSubnav />} title="สร้างคำขอสิทธิ์" subtitle="สำหรับ IT คีย์แทนพนักงาน (เดินมาบอก / ตามใบกระดาษเดิม)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NewAccessRequestForm
            departments={departments}
            systemOptions={systemOptions}
            employees={employees}
            templates={templates}
            positions={positions.map((p) => p.name)}
          />
        </div>
      </div>
    </PageShell>
  );
}
