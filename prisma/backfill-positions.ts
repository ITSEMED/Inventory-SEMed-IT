/**
 * One-time backfill: seed the "positions" master list from the distinct jobTitle
 * values already typed freely into Employee/AppUser, so nobody's existing position
 * disappears from the dropdown once it becomes a limited select (allowCreate=false).
 *
 *   tsx prisma/backfill-positions.ts             # apply
 *   tsx prisma/backfill-positions.ts --dry-run   # preview only
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const DRY = process.argv.includes("--dry-run");

async function main() {
  const [employees, users, existing] = await Promise.all([
    prisma.employee.findMany({ where: { jobTitle: { not: null } }, select: { jobTitle: true } }),
    prisma.appUser.findMany({ where: { jobTitle: { not: null } }, select: { jobTitle: true } }),
    prisma.position.findMany({ select: { name: true } }),
  ]);

  const existingNames = new Set(existing.map((p) => p.name.toLowerCase()));
  const seen = new Set<string>();
  const toCreate: string[] = [];

  for (const { jobTitle } of [...employees, ...users]) {
    const name = (jobTitle ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key) || existingNames.has(key)) continue;
    seen.add(key);
    toCreate.push(name);
  }

  console.log(`พบตำแหน่งที่ยังไม่มีใน master list: ${toCreate.length} รายการ`);
  for (const name of toCreate) console.log(`  + ${name}`);

  if (DRY) { console.log("(dry-run — ไม่มีการเขียนข้อมูล)"); return; }
  if (toCreate.length === 0) { console.log("ไม่มีอะไรต้องเพิ่ม"); return; }

  const res = await prisma.position.createMany({ data: toCreate.map((name) => ({ name })), skipDuplicates: true });
  console.log(`เพิ่มแล้ว ${res.count} ตำแหน่ง`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
