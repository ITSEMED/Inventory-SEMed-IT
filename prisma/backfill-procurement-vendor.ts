/**
 * One-time backfill: link existing procurement requests to real Vendor rows by matching
 * their free-text `vendorName` against `Vendor.name`, so per-vendor purchase history works.
 *
 *   tsx prisma/backfill-procurement-vendor.ts             # apply
 *   tsx prisma/backfill-procurement-vendor.ts --dry-run   # preview only
 *
 * Matching is normalize-then-exact only (see matchVendorByName) — deliberately NOT fuzzy,
 * because a wrong link written into the DB is harder to notice and undo than an empty one.
 * Unmatched names are printed so IT can fix them by hand (or create the missing vendor).
 * Idempotent: rows that already have vendorId set are skipped.
 */
import { PrismaClient } from "@prisma/client";
import { matchVendorByName } from "../src/lib/vendor-name";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY = process.argv.includes("--dry-run");

async function main() {
  const [requests, vendors] = await Promise.all([
    prisma.procurementRequest.findMany({
      where: { vendorId: null, vendorName: { not: null }, deletedAt: null },
      select: { id: true, requestNo: true, vendorName: true },
    }),
    prisma.vendor.findMany({ select: { id: true, name: true } }),
  ]);

  const matched: { id: number; requestNo: string; vendorId: number; label: string }[] = [];
  const unmatched = new Map<string, number>();

  for (const r of requests) {
    const raw = (r.vendorName ?? "").trim();
    if (!raw) continue;
    const hit = matchVendorByName(raw, vendors);
    if (hit) matched.push({ id: r.id, requestNo: r.requestNo, vendorId: hit.id, label: `${raw} → ${hit.name}` });
    else unmatched.set(raw, (unmatched.get(raw) ?? 0) + 1);
  }

  console.log(`คำขอที่ยังไม่ผูกร้าน (มีชื่อร้านเป็นข้อความ): ${requests.length}`);
  console.log(`จับคู่ได้: ${matched.length} รายการ`);
  for (const m of matched) console.log(`  + ${m.requestNo}: ${m.label}`);

  if (unmatched.size) {
    console.log(`\nจับคู่ไม่ได้ ${unmatched.size} ชื่อ (ต้องผูกเองที่หน้าคำขอ หรือสร้างร้านให้ตรงชื่อก่อน):`);
    for (const [name, count] of [...unmatched.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  - "${name}" (${count} คำขอ)`);
    }
  }

  if (DRY) { console.log("\n(dry-run — ไม่มีการเขียนข้อมูล)"); return; }
  if (matched.length === 0) { console.log("\nไม่มีอะไรต้องอัปเดต"); return; }

  // จัดกลุ่มตาม vendorId เพื่อยิง updateMany ทีเดียวต่อร้าน แทนการอัปเดตทีละแถว
  const byVendor = new Map<number, number[]>();
  for (const m of matched) {
    const list = byVendor.get(m.vendorId);
    if (list) list.push(m.id);
    else byVendor.set(m.vendorId, [m.id]);
  }
  let updated = 0;
  for (const [vendorId, ids] of byVendor) {
    const res = await prisma.procurementRequest.updateMany({ where: { id: { in: ids } }, data: { vendorId } });
    updated += res.count;
  }
  console.log(`\nผูกร้านให้คำขอแล้ว ${updated} รายการ`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
