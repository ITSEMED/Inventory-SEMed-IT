/**
 * ลบเฉพาะข้อมูลเทสของ 6 ก.ค. 2569 + ย้อนสถานะ 3 asset กลับ (คงสาขาลาดกระบังไว้)
 *   tsx prisma/cleanup-test-data.ts            → dry run (ดูอย่างเดียว)
 *   tsx prisma/cleanup-test-data.ts --confirm  → ลบจริง
 */
import { PrismaClient } from "@prisma/client";
const p = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
const confirmed = process.argv.includes("--confirm");
const SINCE = new Date("2026-07-05T17:00:00Z"); // 2026-07-06 00:00 Bangkok

const TICKET_NOS = ["RP-2569-0001", "RP-2569-0002", "RP-2569-0003"];
// สถานะเดิมจาก backup ก่อนเทส (10:15 น. 6 ก.ค.)
const REVERT: { assetId: string; status: "active" | "spare" | "repair" | "retired" | "lost"; assignedTo: number | null; departmentId: number }[] = [
  { assetId: "11001001", status: "retired", assignedTo: 111, departmentId: 22 },
  { assetId: "11001002", status: "active", assignedTo: 112, departmentId: 22 },
  { assetId: "14004", status: "spare", assignedTo: null, departmentId: 29 },
];

async function main() {
  const tickets = await p.repairTicket.findMany({ where: { ticketNo: { in: TICKET_NOS } } });
  const ticketAtt = await p.repairAttachment.count({ where: { repairTicketId: { in: tickets.map((t) => t.id) } } });
  const movements = await p.assetMovement.findMany({ where: { createdAt: { gte: SINCE } } });
  const movAtt = await p.movementAttachment.count({ where: { movementId: { in: movements.map((m) => m.id) } } });
  const inspections = await p.assetInspection.findMany({ where: { createdAt: { gte: SINCE } } });
  const stockItems = await p.stockItem.findMany({ where: { createdAt: { gte: SINCE } } });
  const stockTxns = await p.stockTransaction.count({ where: { stockItemId: { in: stockItems.map((s) => s.id) } } });
  const alerts = await p.alertNotification.findMany({ where: { createdAt: { gte: SINCE } } });

  console.log(`\n${"─".repeat(56)}`);
  console.log("  ลบข้อมูลเทส · โหมด:", confirmed ? "✍️  ลบจริง" : "🔍 DRY RUN");
  console.log(`${"─".repeat(56)}`);
  console.log(`  🔧 ใบซ่อม: ${tickets.map((t) => t.ticketNo).join(", ")} (+ ไฟล์แนบ ${ticketAtt})`);
  console.log(`  📋 การเคลื่อนไหว(ซ่อม): ${movements.length} รายการ (+ ไฟล์แนบ ${movAtt})`);
  console.log(`  ✅ ตรวจเช็คประจำปี: ${inspections.map((i) => `#${i.assetId} ปี${i.fiscalYear}`).join(", ") || "ไม่มี"}`);
  console.log(`  📦 สต๊อก: ${stockItems.map((s) => s.name).join(", ") || "ไม่มี"} (+ transaction ${stockTxns})`);
  console.log(`  🔔 แจ้งเตือน: ${alerts.length} รายการ`);
  console.log(`\n  ↩️  ย้อนสถานะ asset:`);
  for (const r of REVERT) {
    const cur = await p.asset.findUnique({ where: { assetId: r.assetId }, select: { status: true, deviceName: true } });
    console.log(`     ${r.assetId} (${cur?.deviceName ?? "?"}): ${cur?.status} → ${r.status}`);
  }
  console.log(`\n  ✔️  คงไว้: สาขาลาดกระบัง (LKB) — ไม่แตะ`);

  if (!confirmed) {
    console.log("\n🔍 DRY RUN — ยังไม่ลบอะไร ใส่ --confirm เพื่อลบจริง\n");
    return;
  }

  await p.$transaction(async (tx) => {
    // ไฟล์แนบ cascade อัตโนมัติเมื่อลบ ticket / movement
    await tx.repairTicket.deleteMany({ where: { ticketNo: { in: TICKET_NOS } } });
    await tx.alertNotification.deleteMany({ where: { createdAt: { gte: SINCE } } });
    await tx.stockItem.deleteMany({ where: { createdAt: { gte: SINCE } } }); // cascade transactions
    await tx.assetInspection.deleteMany({ where: { createdAt: { gte: SINCE } } });
    await tx.assetMovement.deleteMany({ where: { createdAt: { gte: SINCE } } }); // cascade movement attachments
    for (const r of REVERT) {
      await tx.asset.update({ where: { assetId: r.assetId }, data: { status: r.status, assignedTo: r.assignedTo, departmentId: r.departmentId } });
    }
    // ลบ audit log ของการเทสด้วย (log ล้วน ไม่มี FK)
    await tx.auditLog.deleteMany({ where: { createdAt: { gte: SINCE } } });
  }, { timeout: 60000 });

  console.log("\n✅ ลบข้อมูลเทสเสร็จ + ย้อนสถานะ asset กลับแล้ว (คงสาขาลาดกระบังไว้)\n");
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => p.$disconnect());
