/**
 * เติมแผนก/ตำแหน่งย้อนหลังให้พนักงานที่ผูกกับใบขอสิทธิ์ (grant) ที่อนุมัติครบแล้ว แต่ตกหล่นไม่เคยถูก
 * เติมข้อมูล — เกิดจากบั๊กเดิมที่ applyStepDecision() ผูกใบเข้ากับพนักงานที่มีอยู่แล้วเฉย ๆ โดยไม่เติม
 * แผนก/ตำแหน่งให้เลย (แก้ไปแล้วใน access-request-decide.ts — ไฟล์นี้แค่แก้ข้อมูลเก่าที่ตกหล่นไปแล้ว)
 *
 * เติมเฉพาะช่องที่ว่างอยู่เท่านั้น (หลักการเดียวกับโค้ดที่แก้แล้ว) — ไม่ทับข้อมูลที่มีอยู่แล้ว
 *   tsx prisma/backfill-employee-dept-from-access-request.ts           (dry run)
 *   tsx prisma/backfill-employee-dept-from-access-request.ts --confirm  (เขียนจริง)
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const confirmed = process.argv.includes("--confirm");

async function main() {
  // พนักงานที่แผนกหรือตำแหน่งว่าง แต่มีใบขอสิทธิ์ (grant) ที่เสร็จสมบูรณ์ผูกอยู่
  const employees = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      OR: [{ departmentId: null }, { jobTitle: null }],
      accessRequests: { some: { kind: "grant", status: "completed" } },
    },
    select: {
      id: true, fullName: true, departmentId: true, jobTitle: true,
      accessRequests: {
        where: { kind: "grant", status: "completed" },
        orderBy: { completedAt: "desc" },
        take: 1,
        select: { requestNo: true, departmentId: true, jobTitle: true },
      },
    },
  });

  console.log(`\n${"─".repeat(56)}`);
  console.log("  BACKFILL แผนก/ตำแหน่งจากใบขอสิทธิ์ที่อนุมัติครบแล้ว");
  console.log("  โหมด:", confirmed ? "✍️  LIVE (เขียนจริง)" : "🔍 DRY RUN");
  console.log(`${"─".repeat(56)}`);

  let willUpdate = 0;
  for (const e of employees) {
    const grant = e.accessRequests[0];
    if (!grant) continue;
    const fill: { departmentId?: number; jobTitle?: string } = {};
    if (e.departmentId == null && grant.departmentId != null) fill.departmentId = grant.departmentId;
    if (!e.jobTitle && grant.jobTitle) fill.jobTitle = grant.jobTitle;
    if (Object.keys(fill).length === 0) continue;

    willUpdate++;
    console.log(`   ${e.fullName} (id ${e.id}) ← ${grant.requestNo}:`, fill);
    if (confirmed) {
      await prisma.employee.update({ where: { id: e.id }, data: fill });
    }
  }

  console.log(`\n   รวม: ${willUpdate} คน${confirmed ? " — เขียนแล้ว" : " — ใส่ --confirm เพื่อเขียนจริง"}\n`);
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => prisma.$disconnect());
