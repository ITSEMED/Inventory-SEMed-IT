/**
 * List ทุกแผนกพร้อมนับการใช้งานจริง (asset/employee/movement/procurement/repair)
 * read-only, ไม่แก้อะไร — รัน: npx tsx scripts/list-department-usage.ts
 */
import fs from "fs";
import path from "path";

function loadEnvFile(file: string) {
  const p = path.join(process.cwd(), file);
  if (!fs.existsSync(p)) return;
  const content = fs.readFileSync(p, "utf-8");
  for (const line of content.split("\n")) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2] || "";
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvFile(".env");
loadEnvFile(".env.local");

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const depts = await prisma.department.findMany({
    where: { deletedAt: null },
    orderBy: { code: "asc" },
    include: {
      site: true,
      _count: {
        select: {
          employees: true,
          assets: true,
          movementsFrom: true,
          movementsTo: true,
          stockTransactions: true,
          repairTicketsHandedOver: true,
        },
      },
    },
  });

  const [
    phoneDirCounts,
    loanCounts,
    repairReqCounts,
    procurementCounts,
    pmBatchCounts,
    softwareLicenseCounts,
    budgetProjectCounts,
    accessBundleCounts,
    accessRequestCounts,
    softwareRegDeptCounts,
  ] = await Promise.all([
    prisma.phoneDirectoryEntry.groupBy({ by: ["departmentId"], _count: true }),
    prisma.assetLoan.groupBy({ by: ["departmentId"], _count: true }),
    prisma.repairRequest.groupBy({ by: ["departmentId"], _count: true }),
    prisma.procurementRequest.groupBy({ by: ["departmentId"], _count: true }),
    prisma.pmBatch.groupBy({ by: ["departmentId"], _count: true }),
    prisma.softwareLicense.groupBy({ by: ["departmentId"], _count: true }),
    prisma.budgetProject.groupBy({ by: ["departmentId"], _count: true }),
    prisma.accessBundle.groupBy({ by: ["departmentId"], _count: true }),
    prisma.accessRequest.groupBy({ by: ["departmentId"], _count: true }),
    prisma.softwareRegisterDepartment.groupBy({ by: ["departmentId"], _count: true }),
  ]);

  const toMap = (rows: { departmentId: number | null; _count: number }[]) => {
    const m = new Map<number, number>();
    for (const r of rows) if (r.departmentId != null) m.set(r.departmentId, r._count);
    return m;
  };
  const phoneDirM = toMap(phoneDirCounts as any);
  const loanM = toMap(loanCounts as any);
  const repairReqM = toMap(repairReqCounts as any);
  const procurementM = toMap(procurementCounts as any);
  const pmBatchM = toMap(pmBatchCounts as any);
  const softwareLicenseM = toMap(softwareLicenseCounts as any);
  const budgetProjectM = toMap(budgetProjectCounts as any);
  const accessBundleM = toMap(accessBundleCounts as any);
  const accessRequestM = toMap(accessRequestCounts as any);
  const softwareRegDeptM = toMap(softwareRegDeptCounts as any);

  console.log(`ทั้งหมด ${depts.length} แผนก\n`);
  for (const d of depts) {
    const extra = {
      phoneDir: phoneDirM.get(d.id) ?? 0,
      loan: loanM.get(d.id) ?? 0,
      repairReq: repairReqM.get(d.id) ?? 0,
      procurement: procurementM.get(d.id) ?? 0,
      pmBatch: pmBatchM.get(d.id) ?? 0,
      softwareLicense: softwareLicenseM.get(d.id) ?? 0,
      budgetProject: budgetProjectM.get(d.id) ?? 0,
      accessBundle: accessBundleM.get(d.id) ?? 0,
      accessRequest: accessRequestM.get(d.id) ?? 0,
      softwareRegDept: softwareRegDeptM.get(d.id) ?? 0,
    };
    const extraTotal = Object.values(extra).reduce((a, b) => a + b, 0);
    const extraStr = Object.entries(extra)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k}=${v}`)
      .join(" ");
    console.log(
      `id=${d.id}\t${d.code}\t${d.name}\t emp=${d._count.employees}\t asset=${d._count.assets}\t movF=${d._count.movementsFrom}\t movT=${d._count.movementsTo}\t stockTxn=${d._count.stockTransactions}\t repairHandover=${d._count.repairTicketsHandedOver}${extraTotal > 0 ? `\t [${extraStr}]` : ""}`
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
