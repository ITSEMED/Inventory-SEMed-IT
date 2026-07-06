/**
 * Add the new "ลาดกระบัง" clinic site with a placeholder GPS coordinate
 * (center of Lat Krabang district, Bangkok). Admin should correct this
 * later via /settings/sites once the real coordinate is known.
 *   tsx prisma/add-ladkrabang-site.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

async function main() {
  const existing = await prisma.site.findUnique({ where: { code: "LKB" } });
  if (existing) {
    console.log("✓ Site LKB (ลาดกระบัง) มีอยู่แล้ว");
    return;
  }
  const site = await prisma.site.create({
    data: {
      code: "LKB",
      name: "คลินิกลาดกระบัง",
      latitude: 13.722,
      longitude: 100.748,
    },
  });
  console.log(`✓ สร้าง site "${site.name}" (${site.code}) สำเร็จ — พิกัด default เขตลาดกระบัง, ไปแก้ให้ตรงจริงที่ /settings/sites`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
