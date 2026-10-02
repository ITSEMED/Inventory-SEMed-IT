/**
 * Seed แม่แบบ Checklist PM ตั้งต้น (ADR 0024)
 *
 *   npx tsx prisma/seed-pm-templates.ts            ตรวจอย่างเดียว (ไม่เขียน)
 *   npx tsx prisma/seed-pm-templates.ts --apply    เขียนจริง
 *
 * Idempotent: จับคู่ด้วย `code` — มีอยู่แล้วข้าม (ผู้ใช้แก้แม่แบบที่ /pm/checklists ได้ ห้ามเขียนทับเงียบ ๆ)
 */
import { PrismaClient } from "@prisma/client";
import { PM_TEMPLATE_SEEDS } from "../src/lib/pm-template-seeds";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

async function main() {
  const have = new Set((await prisma.pmChecklistTemplate.findMany({ select: { code: true } })).map((t) => t.code));
  let created = 0;
  let skipped = 0;
  for (const t of PM_TEMPLATE_SEEDS) {
    if (have.has(t.code)) {
      skipped++;
      console.log(`ข้าม   ${t.code} (มีอยู่แล้ว)`);
      continue;
    }
    console.log(`${APPLY ? "สร้าง " : "จะสร้าง"} ${t.code} — ${t.name} (${t.items.length} ข้อ)`);
    if (APPLY) {
      await prisma.pmChecklistTemplate.create({
        data: {
          code: t.code,
          name: t.name,
          description: t.description,
          deviceType: t.deviceType,
          cycle: t.cycle,
          items: {
            create: t.items.map((it, i) => ({
              sortOrder: (i + 1) * 10,
              kind: it.kind,
              label: it.label,
              unit: it.unit ?? null,
              minValue: it.minValue ?? null,
              maxValue: it.maxValue ?? null,
              required: it.kind === "section" ? false : (it.required ?? true),
              ruleKey: it.ruleKey ?? null,
            })),
          },
        },
      });
    }
    created++;
  }
  console.log(`\nสรุป: ${APPLY ? "สร้างใหม่" : "จะสร้างใหม่"} ${created} · ข้าม ${skipped}`);
  if (!APPLY) console.log("(โหมดตรวจอย่างเดียว — ใส่ --apply เพื่อเขียนจริง)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
