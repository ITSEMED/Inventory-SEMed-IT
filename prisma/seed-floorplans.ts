/**
 * Seed แปลนอาคาร 115 (5 ชั้น) — idempotent (upsert ตาม siteId+floorNo)
 *   tsx prisma/seed-floorplans.ts
 */
import { PrismaClient } from "@prisma/client";
const p = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

const SITE_CODE = "115";
const FLOORS = [
  { floorNo: 1, name: "ชั้น 1 · ห้อง Control CCTV + NVR", img: "floor-1.png", w: 2116, h: 1889 },
  { floorNo: 2, name: "ชั้น 2", img: "floor-2.png", w: 4096, h: 3844 },
  { floorNo: 3, name: "ชั้น 3 · Server Room + IT", img: "floor-3.png", w: 4252, h: 3977 },
  { floorNo: 4, name: "ชั้น 4", img: "floor-4.png", w: 3967, h: 3665 },
  { floorNo: 5, name: "ชั้น 5", img: "floor-5.png", w: 4114, h: 3408 },
];

async function main() {
  const site = await p.site.findUnique({ where: { code: SITE_CODE } });
  if (!site) throw new Error(`ไม่พบสาขา code=${SITE_CODE}`);
  console.log(`สาขา ${site.name} (id=${site.id})`);
  for (const f of FLOORS) {
    const row = await p.floorPlan.upsert({
      where: { siteId_floorNo: { siteId: site.id, floorNo: f.floorNo } },
      update: { name: f.name, imageUrl: `/floorplans/115/${f.img}`, imageW: f.w, imageH: f.h },
      create: {
        siteId: site.id, floorNo: f.floorNo, name: f.name,
        imageUrl: `/floorplans/115/${f.img}`, imageW: f.w, imageH: f.h,
      },
    });
    console.log(`  ✔ ชั้น ${row.floorNo}: ${row.name} → ${row.imageUrl}`);
  }
  console.log("\n✅ Seed แปลน 115 เสร็จ (5 ชั้น)\n");
}
main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => p.$disconnect());
