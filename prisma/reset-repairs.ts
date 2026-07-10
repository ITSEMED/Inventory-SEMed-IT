/**
 * ล้างข้อมูลงานซ่อม/เคลมทั้งหมด → เริ่มนับเลข RP-<พ.ศ.>-0001 ใหม่ (ไม่มีใบค้าง)
 * ลบ: ใบซ่อมทุกใบ (+ไฟล์แนบ cascade + ไฟล์ใน storage), movement repair_out/repair_in,
 *     audit log ของงานซ่อม; รีเซ็ตเครื่องที่ค้างสถานะ repair → spare; คงคำร้อง RQ ไว้
 *
 *   tsx prisma/snapshot.ts                     → สำรองก่อน (กู้คืนได้)
 *   tsx prisma/reset-repairs.ts                → dry run (ดูอย่างเดียว)
 *   tsx prisma/reset-repairs.ts --confirm      → ล้างจริง
 */
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";

const p = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
const confirmed = process.argv.includes("--confirm");
const MEDIA_BUCKET = "asset-media";

async function purgeStorage(paths: string[]) {
  const clean = paths.filter(Boolean);
  if (clean.length === 0) return 0;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.warn("  ⚠️  ไม่มี SUPABASE env — ข้ามการลบไฟล์ storage"); return 0; }
  const supa = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try { await supa.storage.from(MEDIA_BUCKET).remove(clean); } catch (e) { console.warn("  ⚠️  ลบไฟล์ storage บางส่วนไม่สำเร็จ:", (e as Error).message); }
  return clean.length;
}

async function main() {
  const tickets = await p.repairTicket.findMany({ include: { attachments: { select: { filePath: true } } } });
  const paths = tickets.flatMap((t) => t.attachments.map((a) => a.filePath));
  const repairMoves = await p.assetMovement.count({ where: { movementType: { in: ["repair_out", "repair_in"] } } });
  const stuckAssets = await p.asset.count({ where: { status: "repair" } });
  const repairAudits = await p.auditLog.count({ where: { entity: "repair" } });
  const linkedRequests = await p.repairRequest.count({ where: { convertedTicketId: { not: null } } });

  console.log(`\n${"─".repeat(60)}`);
  console.log("  ล้างข้อมูลงานซ่อม/เคลม · โหมด:", confirmed ? "✍️  ล้างจริง" : "🔍 DRY RUN");
  console.log(`${"─".repeat(60)}`);
  console.log(`  🔧 ใบซ่อม/เคลม: ${tickets.length} ใบ (ไฟล์แนบ ${paths.length})`);
  console.log(`  📋 movement (repair_out/in): ${repairMoves} รายการ`);
  console.log(`  🖥️  เครื่องค้างสถานะ repair → spare: ${stuckAssets} เครื่อง`);
  console.log(`  📝 audit log (งานซ่อม): ${repairAudits} รายการ`);
  console.log(`  📨 คำร้อง RQ ที่เคยผูกใบซ่อม (จะ set null, ไม่ลบ): ${linkedRequests}`);

  if (!confirmed) {
    console.log("\n🔍 DRY RUN — ยังไม่ลบอะไร · สำรองด้วย `tsx prisma/snapshot.ts` แล้วใส่ --confirm เพื่อล้างจริง\n");
    return;
  }

  await p.$transaction(async (tx) => {
    await tx.assetMovement.deleteMany({ where: { movementType: { in: ["repair_out", "repair_in"] } } }); // cascade movement attachments
    await tx.asset.updateMany({ where: { status: "repair" }, data: { status: "spare" } });
    await tx.repairTicket.deleteMany({}); // cascade RepairAttachment rows + set null RepairRequest.convertedTicketId
    await tx.auditLog.deleteMany({ where: { entity: "repair" } });
  }, { timeout: 60000 });

  const removed = await purgeStorage(paths);
  console.log(`\n✅ ล้างงานซ่อมเสร็จ — ลบใบซ่อม ${tickets.length} ใบ, ไฟล์ storage ${removed}, รีเซ็ต ${stuckAssets} เครื่อง`);
  console.log("   เปิดใบซ่อมใบถัดไปจะเริ่มที่ RP-<พ.ศ.>-0001 ใหม่\n");
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => p.$disconnect());
