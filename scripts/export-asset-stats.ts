/**
 * ดึงสถิติทรัพย์สินจริงจากฐานข้อมูล (read-only) → scripts/asset-stats.json
 * ใช้ป้อนให้ generate_asset_report.py ทำรายงาน PDF จากข้อมูลสด
 *
 * รัน (source .env.local ก่อน):  npx tsx scripts/export-asset-stats.ts
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "fs";

const prisma = new PrismaClient();

async function main() {
  const [byStatus, byCategory, bySite, cats, sites] = await Promise.all([
    prisma.asset.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.asset.groupBy({ by: ["categoryId"], _count: { _all: true } }),
    prisma.asset.groupBy({ by: ["siteId"], _count: { _all: true } }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);

  const statusCount: Record<string, number> = {};
  for (const r of byStatus) statusCount[r.status] = r._count._all;

  const catCountById = new Map(byCategory.map((r) => [r.categoryId, r._count._all]));
  const categories = cats.map((c) => ({
    code: c.code,
    nameTh: c.nameTh,
    count: catCountById.get(c.id) ?? 0,
  }));

  const siteCountById = new Map(bySite.map((r) => [r.siteId, r._count._all]));
  const siteRows = sites.map((s) => ({
    code: s.code,
    name: s.name,
    count: siteCountById.get(s.id) ?? 0,
  }));

  const total = byCategory.reduce((a, r) => a + r._count._all, 0);

  const out = {
    generatedAt: new Date().toISOString(),
    total,
    status: {
      active: statusCount.active ?? 0,
      spare: statusCount.spare ?? 0,
      repair: statusCount.repair ?? 0,
      retired: (statusCount.retired ?? 0) + (statusCount.lost ?? 0),
    },
    categories,
    sites: siteRows,
  };

  writeFileSync("scripts/asset-stats.json", JSON.stringify(out, null, 2), "utf-8");
  console.log(`exported: total=${total}, categories=${categories.length}, sites=${siteRows.length}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
