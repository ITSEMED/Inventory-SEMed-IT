export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { nxFontVars } from "@/styles/nx-fonts";
import { ImportClient } from "./import-client";

export default async function BudgetProjectsImportPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [projects, existingActivities] = await Promise.all([
    prisma.budgetProject.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, docStatus: true },
    }),
    // ส่งไปให้พรีวิวฝั่ง client ตรวจซ้ำด้วยกฎเดียวกับ server — ไม่งั้นพรีวิวบอก "พร้อมนำเข้า"
    // แต่ server ข้ามแถวเพราะซ้ำ ผู้ใช้จะงงว่าทำไมตัวเลขไม่ตรงกัน
    prisma.budgetProjectActivity.findMany({
      where: { project: { fiscalYearBE: year, deletedAt: null } },
      select: { projectId: true, name: true },
    }),
  ]);

  return (
    <PageShell title="นำเข้ากิจกรรมจาก Excel" subtitle={`โครงการ · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <ImportClient year={year} projects={projects} existingActivities={existingActivities} />
      </div>
    </PageShell>
  );
}
