/**
 * Full DB snapshot → local JSON file. Read-only, safe.
 * Captures ALL tables so it can be restored later to undo test changes.
 *   tsx prisma/snapshot.ts [label]
 * Output: prisma/_snapshots/<label|snapshot>-<ISO>.json
 */
import { PrismaClient } from "@prisma/client";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { BACKUP_TABLES, prismaDelegateName, stripBackupFields } from "../src/lib/backup-tables";

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const label = (process.argv[2] ?? "snapshot").replace(/[^a-zA-Z0-9_-]/g, "");

async function collect() {
  // Sequential to avoid pgbouncer prepared-statement issues on the pooled URL.
  // ตารางชุดเดียวกับ backup/restore — src/lib/backup-tables.ts (แหล่งเดียว)
  const data: Record<string, Record<string, unknown>[]> = {};
  const client = prisma as unknown as Record<string, { findMany: () => Promise<Record<string, unknown>[]> }>;
  for (const t of BACKUP_TABLES) {
    data[t.key] = stripBackupFields(t.key, await client[prismaDelegateName(t.model)].findMany());
  }
  return data;
}

async function main() {
  const data = await collect();
  const counts = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, (v as unknown[]).length])
  );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const dir = join(process.cwd(), "prisma", "_snapshots");
  mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `${label}-${ts}.json`);

  const json = JSON.stringify(
    { meta: { createdAt: new Date().toISOString(), label, counts, total }, data },
    (_k, v) => (typeof v === "bigint" ? v.toString() : v)
  );
  writeFileSync(path, json);

  console.log("\n📸 Snapshot สำเร็จ");
  console.log("   ไฟล์:", path);
  console.log("   รวม:", total, "แถว");
  for (const [k, c] of Object.entries(counts)) if (c > 0) console.log(`   - ${k}: ${c}`);
  console.log("\n   ใช้ไฟล์นี้กับ restore-snapshot.ts เพื่อย้อนกลับสภาพนี้ภายหลัง\n");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
