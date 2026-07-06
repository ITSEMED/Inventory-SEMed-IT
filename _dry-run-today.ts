/* Dry-run: นับข้อมูลที่ถูกสร้าง "วันนี้" (เวลาไทย UTC+7) — READ ONLY ไม่ลบอะไร */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[m[1]]) process.env[m[1]] = v;
}

const prisma = new PrismaClient();
const now = new Date();
const bkk = new Date(now.getTime() + 7 * 3600 * 1000);
const start = new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), bkk.getUTCDate(), 0, 0, 0) - 7 * 3600 * 1000);

async function countBy(label: string, fn: () => Promise<number>) {
  try { return { label, n: await fn() }; }
  catch (e) { return { label, n: -1, err: (e as Error).message.split("\n")[0] }; }
}

async function main() {
  console.log(`\n=== DRY-RUN: ข้อมูลที่สร้างตั้งแต่ ${start.toISOString()} (00:00 เวลาไทย ${bkk.toISOString().slice(0,10)}) ===\n`);
  const w = { createdAt: { gte: start } };
  const rows = await Promise.all([
    countBy("Asset (อุปกรณ์)", () => prisma.asset.count({ where: w })),
    countBy("AssetMovement (เบิก-จ่าย/เคลื่อนไหว)", () => prisma.assetMovement.count({ where: w })),
    countBy("StockTransaction (การเบิกสต๊อก)", () => prisma.stockTransaction.count({ where: w })),
    countBy("RepairTicket (ใบซ่อม/เคลม)", () => prisma.repairTicket.count({ where: w })),
    countBy("RepairAttachment (ไฟล์แนบซ่อม)", () => prisma.repairAttachment.count({ where: w })),
    countBy("MovementAttachment (ไฟล์แนบเบิก)", () => prisma.movementAttachment.count({ where: w })),
    countBy("SoftwareLicense (ซอฟต์แวร์)", () => prisma.softwareLicense.count({ where: w })),
    countBy("PmSchedule (แผน PM)", () => prisma.pmSchedule.count({ where: w })),
    countBy("StockItem (รายการสต๊อก)", () => prisma.stockItem.count({ where: w })),
    countBy("Employee (พนักงาน)", () => prisma.employee.count({ where: w })),
    countBy("AuditLog (บันทึกการแก้ไข/เพิ่ม/ลบ)", () => prisma.auditLog.count({ where: w })),
  ]);
  let total = 0;
  for (const r of rows) {
    if (r.n < 0) console.log(`  ${r.label.padEnd(38)} : (ข้าม — ${r.err})`);
    else { console.log(`  ${r.label.padEnd(38)} : ${r.n}`); total += r.n; }
  }
  console.log(`\n  รวม (ไม่รวม AuditLog) ≈ ${total}\n`);
  try {
    const grouped = await prisma.auditLog.groupBy({ by: ["action", "entity"], where: w, _count: true });
    if (grouped.length) {
      console.log("  รายละเอียด AuditLog วันนี้ (action/entity):");
      for (const g of grouped.sort((a, b) => b._count - a._count))
        console.log(`    - ${String(g.action).padEnd(8)} ${String(g.entity).padEnd(16)} : ${g._count}`);
    }
  } catch {}
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
