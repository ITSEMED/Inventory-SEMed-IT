/**
 * One-off: renumber accessory asset_id 4120–4158 → 4200–4238 (+80).
 *   tsx prisma/renumber.ts            # live
 *   tsx prisma/renumber.ts --dry-run
 * Safe: target range (4200+) is above source range (≤4158), no collision.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });
const DRY = process.argv.includes("--dry-run");
const OFFSET = 80;

async function main() {
  const rows = await prisma.asset.findMany({
    where: { category: { code: "04" }, assetId: { gte: "4120", lte: "4158" } },
    select: { id: true, assetId: true, itemType: true },
    orderBy: { assetId: "desc" }, // high→low, extra safety against transient collisions
  });
  console.log(`\n─ Renumber accessories ${DRY ? "(DRY)" : "(LIVE)"} — ${rows.length} รายการ ─`);
  let done = 0;
  for (const r of rows) {
    const num = Number(r.assetId);
    if (Number.isNaN(num)) continue;
    const next = String(num + OFFSET);
    console.log(`  ${r.assetId} → ${next}  (${r.itemType ?? "-"})`);
    if (!DRY) await prisma.asset.update({ where: { id: r.id }, data: { assetId: next } });
    done++;
  }
  console.log(`─ ${DRY ? "จะเปลี่ยน" : "เปลี่ยนแล้ว"} ${done} รายการ ─\n`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
