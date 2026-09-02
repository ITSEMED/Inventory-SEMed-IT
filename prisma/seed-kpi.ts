/**
 * Seed นิยาม KPI ตั้งต้น — รันครั้งเดียวตอนติดตั้งโมดูล
 *
 *   npx tsx prisma/seed-kpi.ts            ตรวจอย่างเดียว (ไม่เขียน)
 *   npx tsx prisma/seed-kpi.ts --apply    เขียนจริง
 *
 * ปลอดภัยต่อการรันซ้ำ (idempotent): จับคู่ด้วย `key` — มีอยู่แล้วจะไม่เขียนทับ
 * เพราะหลัง seed ผู้ใช้แก้ข้อความ/เป้าหมายเองจากหน้า /kpi/settings ได้ ถ้าเขียนทับทุกครั้งที่รัน
 * การแก้ของผู้ใช้จะหายไปเงียบ ๆ — ใช้ --force เมื่อจงใจรีเซ็ตกลับเป็นค่าตั้งต้นเท่านั้น
 */
import { PrismaClient } from "@prisma/client";
import { ALL_KPI_SEEDS } from "../src/lib/kpi/definitions";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

async function main() {
  const existing = await prisma.kpiMetric.findMany({ select: { key: true } });
  const have = new Set(existing.map((m) => m.key));

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const seed of ALL_KPI_SEEDS) {
    const { inputs, ...metric } = seed;
    const exists = have.has(seed.key);

    if (exists && !FORCE) {
      skipped++;
      console.log(`  ข้าม (มีอยู่แล้ว) : ${seed.key} — ${seed.name}`);
      continue;
    }

    console.log(`  ${exists ? "เขียนทับ" : "สร้างใหม่"} : ${seed.key} — ${seed.name}`);
    if (!APPLY) continue;

    const row = await prisma.kpiMetric.upsert({
      where: { key: seed.key },
      create: metric,
      update: metric,
    });
    // ช่องค่าดิบ: เขียนใหม่ทั้งชุดเสมอ (upsert ทีละช่อง) — ไม่ลบช่องเก่าทิ้ง เพราะถ้ามีค่าที่กรอกไว้
    // ผูกอยู่กับช่องนั้น การลบจะทำให้ข้อมูลที่กรอกแล้วกลายเป็นกำพร้าโดยไม่มีใครเห็น
    for (const [i, input] of inputs.entries()) {
      await prisma.kpiMetricInput.upsert({
        where: { metricId_key: { metricId: row.id, key: input.key } },
        create: { metricId: row.id, key: input.key, label: input.label, sortOrder: (i + 1) * 10 },
        update: { label: input.label, sortOrder: (i + 1) * 10 },
      });
    }
    if (exists) updated++;
    else created++;
  }

  console.log("");
  console.log(`สรุป: สร้างใหม่ ${created} · เขียนทับ ${updated} · ข้าม ${skipped}`);
  if (!APPLY) console.log('(โหมดตรวจอย่างเดียว — ใส่ --apply เพื่อเขียนจริง)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
