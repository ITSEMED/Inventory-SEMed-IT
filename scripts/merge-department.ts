/**
 * ย้าย FK ทุกตารางที่ผูกกับ Department จาก id หนึ่งไปอีก id หนึ่ง แล้วลบแผนกต้นทาง (hard delete)
 * ครอบคลุมทุกความสัมพันธ์ที่มีในตอนนี้: employees, assets, phoneDirectoryEntries, assetLoans,
 * assetMovements (from+to), repairTickets (handedOver), repairRequests, procurementRequests,
 * pmBatches, softwareLicenses, stockTransactions, budgetProjects, softwareRegisterDepartments
 * (มี @@unique([entryId, departmentId]) ต้อง dedupe ก่อนย้าย), accessBundles, accessRequests
 *
 * รัน (dry-run ก่อนเสมอ):
 *   npx tsx scripts/merge-department.ts <fromId> <toId>          # dry-run แสดงว่าจะย้ายอะไรบ้าง
 *   npx tsx scripts/merge-department.ts <fromId> <toId> --apply  # รันจริง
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
  const [fromIdStr, toIdStr, applyFlag] = process.argv.slice(2);
  const fromId = Number(fromIdStr);
  const toId = Number(toIdStr);
  const apply = applyFlag === "--apply";

  if (!fromId || !toId || fromId === toId) {
    console.error("usage: npx tsx scripts/merge-department.ts <fromId> <toId> [--apply]");
    process.exit(1);
  }

  const [from, to] = await Promise.all([
    prisma.department.findUnique({ where: { id: fromId } }),
    prisma.department.findUnique({ where: { id: toId } }),
  ]);
  if (!from || !to) {
    console.error("ไม่พบแผนก id นี้");
    process.exit(1);
  }

  console.log(`${apply ? "กำลังรวมจริง" : "DRY-RUN"}: ${from.code} "${from.name}" (id=${from.id}) → ${to.code} "${to.name}" (id=${to.id})\n`);

  const simpleModels: { name: string; model: any }[] = [
    { name: "employees", model: prisma.employee },
    { name: "assets", model: prisma.asset },
    { name: "phoneDirectoryEntries", model: prisma.phoneDirectoryEntry },
    { name: "assetLoans", model: prisma.assetLoan },
    { name: "repairRequests", model: prisma.repairRequest },
    { name: "procurementRequests", model: prisma.procurementRequest },
    { name: "pmBatches", model: prisma.pmBatch },
    { name: "softwareLicenses", model: prisma.softwareLicense },
    { name: "stockTransactions", model: prisma.stockTransaction },
    { name: "budgetProjects", model: prisma.budgetProject },
    { name: "accessBundles", model: prisma.accessBundle },
    { name: "accessRequests", model: prisma.accessRequest },
  ];

  for (const { name, model } of simpleModels) {
    const count = await model.count({ where: { departmentId: fromId } });
    if (count === 0) continue;
    console.log(`${name}: ${count} แถว → departmentId=${toId}`);
    if (apply) {
      await model.updateMany({ where: { departmentId: fromId }, data: { departmentId: toId } });
    }
  }

  // AssetMovement: fromDepartmentId + toDepartmentId แยกกัน
  const movF = await prisma.assetMovement.count({ where: { fromDepartmentId: fromId } });
  if (movF > 0) {
    console.log(`assetMovements.fromDepartmentId: ${movF} แถว → ${toId}`);
    if (apply) await prisma.assetMovement.updateMany({ where: { fromDepartmentId: fromId }, data: { fromDepartmentId: toId } });
  }
  const movT = await prisma.assetMovement.count({ where: { toDepartmentId: fromId } });
  if (movT > 0) {
    console.log(`assetMovements.toDepartmentId: ${movT} แถว → ${toId}`);
    if (apply) await prisma.assetMovement.updateMany({ where: { toDepartmentId: fromId }, data: { toDepartmentId: toId } });
  }

  // RepairTicket.handedOverDepartmentId
  const handover = await prisma.repairTicket.count({ where: { handedOverDepartmentId: fromId } });
  if (handover > 0) {
    console.log(`repairTickets.handedOverDepartmentId: ${handover} แถว → ${toId}`);
    if (apply) await prisma.repairTicket.updateMany({ where: { handedOverDepartmentId: fromId }, data: { handedOverDepartmentId: toId } });
  }

  // SoftwareRegisterDepartment: unique([entryId, departmentId]) — ต้อง dedupe ก่อนย้าย
  const regRows = await prisma.softwareRegisterDepartment.findMany({ where: { departmentId: fromId } });
  if (regRows.length > 0) {
    let moved = 0;
    let deletedDup = 0;
    for (const row of regRows) {
      const clash = await prisma.softwareRegisterDepartment.findUnique({
        where: { entryId_departmentId: { entryId: row.entryId, departmentId: toId } },
      });
      if (clash) {
        deletedDup++;
        if (apply) await prisma.softwareRegisterDepartment.delete({ where: { id: row.id } });
      } else {
        moved++;
        if (apply) await prisma.softwareRegisterDepartment.update({ where: { id: row.id }, data: { departmentId: toId } });
      }
    }
    console.log(`softwareRegisterDepartments: ${moved} แถว → ${toId}, ${deletedDup} แถวซ้ำกับปลายทาง (ลบทิ้ง)`);
  }

  if (apply) {
    await prisma.department.delete({ where: { id: fromId } });
    console.log(`\nลบแผนก ${from.code} "${from.name}" (id=${from.id}) แล้ว`);
  } else {
    console.log("\n(dry-run เท่านั้น ยังไม่ได้แก้ข้อมูลจริง — รันซ้ำพร้อม --apply เพื่อรันจริง)");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
