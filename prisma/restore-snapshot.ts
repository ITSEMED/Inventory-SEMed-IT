/**
 * Restore the DB to a snapshot taken by snapshot.ts, or to a real daily backup
 * produced by src/lib/backup.ts (createBackup()) and stored in the "db-backups"
 * Supabase Storage bucket.
 * DESTRUCTIVE: wipes ALL current data and rebuilds from the snapshot file.
 * Always takes a safety snapshot of the current state first.
 *
 *   tsx prisma/restore-snapshot.ts <snapshot-file.json> --confirm
 *   tsx prisma/restore-snapshot.ts --bucket-file <name-in-db-backups-bucket> --confirm
 *
 * Without --confirm it only prints what WOULD happen (dry run).
 */
import { Prisma, PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import {
  BACKUP_TABLES,
  deferredForeignKeys,
  prismaDelegateName,
  stripBackupFields,
  type BackupTableKey,
} from "../src/lib/backup-tables";

// เดินสาย client เองแบบเบาๆ แทนการ import src/lib/supabase/admin.ts / src/lib/backup.ts
// (ทั้งสองไฟล์ขึ้นต้นด้วย `import "server-only"` ซึ่งเป็น virtual package ที่ resolve ได้เฉพาะตอน
// build ผ่าน Next.js เท่านั้น — สคริปต์นี้รันตรงผ่าน tsx นอก Next จึงต้อง import ไม่ได้เด็ดขาด)
const BACKUP_BUCKET = "db-backups"; // ต้องตรงกับ src/lib/backup.ts เสมอ
function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

const prisma = new PrismaClient({
  datasourceUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
});

const bucketFlagIndex = process.argv.indexOf("--bucket-file");
const bucketFileArg = bucketFlagIndex !== -1 ? process.argv[bucketFlagIndex + 1] : null;
const fileArg = bucketFileArg ? null : process.argv[2];
const confirmed = process.argv.includes("--confirm");

if (!fileArg && !bucketFileArg) {
  console.error("❌ ต้องระบุไฟล์: tsx prisma/restore-snapshot.ts <file.json> --confirm");
  console.error("   หรืออ่านจาก bucket จริง: tsx prisma/restore-snapshot.ts --bucket-file <name> --confirm");
  process.exit(1);
}

/**
 * ลำดับ insert = BACKUP_TABLES (src/lib/backup-tables.ts — แหล่งเดียวกับ backup.ts/snapshot.ts) ลบกลับด้าน
 * ชื่อตารางจริง/คีย์ autoincrement/ช่อง Json อ่านจาก Prisma DMMF ไม่ต้องจดมือ
 * FK ที่ชี้ตารางที่มาทีหลังหรือชี้ตัวเอง (Department.head, Asset.parentAsset ฯลฯ) มาจาก deferredForeignKeys():
 * ล้างเป็น null ก่อนลบ · insert เป็น null · update กลับหลัง insert ครบ
 */
type Key = BackupTableKey;
const INSERT_ORDER: readonly Key[] = BACKUP_TABLES.map((t) => t.key);

const dmmfByName = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
const MODELS = Object.fromEntries(
  BACKUP_TABLES.map((t) => {
    const m = dmmfByName.get(t.model)!;
    const id = m.fields.find((f) => f.isId);
    const def = id?.default as { name?: string } | undefined;
    return [
      t.key,
      {
        delegate: (prisma as any)[prismaDelegateName(t.model)],
        table: m.dbName ?? t.model,
        // false = คีย์ไม่ใช่ "id" autoincrement (คีย์ผสม/คีย์ข้อความ/ตารางรายละเอียด 1:1) — ข้ามการตั้ง sequence
        hasSeq: id?.name === "id" && def?.name === "autoincrement",
        // ช่อง Json ที่เว้นว่างได้ — createMany ไม่รับ null ตรง ๆ ต้องแปลงเป็น Prisma.DbNull
        nullableJson: m.fields.filter((f) => f.type === "Json" && !f.isRequired).map((f) => f.name),
      },
    ];
  }),
) as Record<Key, { delegate: any; table: string; hasSeq: boolean; nullableJson: string[] }>;

const DEFERRED_FKS = deferredForeignKeys();

async function safetySnapshot() {
  // Re-dump current state so the restore itself is reversible.
  const dir = join(process.cwd(), "prisma", "_snapshots");
  mkdirSync(dir, { recursive: true });
  const data: Record<string, unknown[]> = {};
  for (const key of INSERT_ORDER) data[key] = await MODELS[key].delegate.findMany();
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `pre-restore-${ts}.json`);
  writeFileSync(path, JSON.stringify({ meta: { createdAt: new Date().toISOString(), label: "pre-restore" }, data }, (_k, v) => typeof v === "bigint" ? v.toString() : v));
  return path;
}

async function loadSnapshotJson(): Promise<Record<string, any>> {
  if (bucketFileArg) {
    console.log(`📥 กำลังโหลดจาก bucket "${BACKUP_BUCKET}":`, bucketFileArg);
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from(BACKUP_BUCKET).download(bucketFileArg);
    if (error || !data) throw new Error(`โหลดไฟล์จาก bucket ไม่สำเร็จ: ${error?.message ?? "ไม่พบไฟล์"}`);
    const text = await data.text();
    return JSON.parse(text);
  }
  return JSON.parse(readFileSync(fileArg!, "utf-8"));
}

async function main() {
  const raw = await loadSnapshotJson();
  const snap: Record<string, any[]> = raw.data;
  const sourceLabel = bucketFileArg ? `bucket:${bucketFileArg}` : fileArg!;

  console.log(`\n${"─".repeat(56)}`);
  console.log("  RESTORE จาก:", sourceLabel);
  console.log("  โหมด:", confirmed ? "✍️  LIVE (จะเขียนทับข้อมูลจริง)" : "🔍 DRY RUN");
  console.log(`${"─".repeat(56)}`);
  let total = 0;
  for (const key of INSERT_ORDER) {
    const n = (snap[key] ?? []).length;
    total += n;
    if (n > 0) console.log(`   ${key}: ${n}`);
  }
  console.log(`   รวม: ${total} แถว`);

  // ตารางที่ไฟล์นี้ไม่มีเลย (ไฟล์ backup รุ่นเก่าก่อนเพิ่มตารางนั้น) — ไม่แตะ ไม่ลบ ไม่เติม
  // ยกเว้น userRoleAssignments ของไฟล์รุ่นก่อน ADR 0021 ที่สร้างจาก appUsers.role ด้านล่าง
  const legacyRoleFile = Array.isArray(snap.appUsers) && !Array.isArray(snap.userRoleAssignments);
  const touches = (k: Key) => Array.isArray(snap[k]) || (k === "userRoleAssignments" && legacyRoleFile);
  const missingKeys = INSERT_ORDER.filter((k) => !touches(k));
  if (missingKeys.length > 0) {
    console.log(`
⚠️  ไฟล์นี้ไม่มีข้อมูลของตาราง: ${missingKeys.join(", ")}`);
    console.log("   ตารางเหล่านี้จะไม่ถูกแตะ (ไม่ลบ ไม่เติม) — ถ้าตารางแม่ถูกล้าง แถวลูกอาจหายตาม cascade หรือ restore ล้มทั้งก้อน");
  }

  if (!confirmed) {
    console.log("\n🔍 DRY RUN — ไม่มีอะไรถูกเขียน ใส่ --confirm เพื่อ restore จริง\n");
    return;
  }

  const safety = await safetySnapshot();
  console.log("\n🛟 เซฟสภาพปัจจุบันไว้ก่อน:", safety);

  // FK ที่มาทีหลัง/ชี้ตัวเอง: insert เป็น null แล้ว patch หลัง insert ครบ
  const patches: { key: Key; id: unknown; data: Record<string, unknown> }[] = [];
  const deferredByKey = new Map<Key, string[]>();
  for (const d of DEFERRED_FKS) deferredByKey.set(d.key, [...(deferredByKey.get(d.key) ?? []), ...d.columns]);

  // backup รุ่นก่อน ADR 0021 เฟส 3c-ii: app_users มีคอลัมน์ role (admin/staff/viewer) ที่ตอนนี้ไม่มีแล้ว
  //   - ตัด role ออกจากแถวผู้ใช้เสมอ (createMany จะ error ถ้ามีคอลัมน์เกิน)
  //   - ไม่มี roles ในไฟล์ = ไม่แตะ roles/role_capabilities (กฎ "ไม่มีในไฟล์ = ไม่แตะ" ข้างบน)
  //   - ไม่มี user_role_assignments = สร้างจากค่า role เดิมโดยจับคู่ key ของบทบาทตั้งต้น
  const legacyAssignments: { userId: number; roleKey: string }[] = [];

  function prepareRows(key: Key): Record<string, unknown>[] {
    // stripBackupFields: ไฟล์รุ่นเก่ายังมี nasDevices.lastPayload — ตัดทิ้งเสมอ รายงานรอบถัดไปเขียนทับอยู่แล้ว
    let rows = stripBackupFields(key, (snap[key] ?? []) as Record<string, unknown>[]);
    if (key === "appUsers") {
      rows = rows.map((u) => {
        const { role, ...rest } = u as Record<string, unknown> & { role?: string };
        if (role && legacyRoleFile) legacyAssignments.push({ userId: u.id as number, roleKey: role });
        return rest;
      });
    }
    const deferCols = deferredByKey.get(key) ?? [];
    const jsonCols = MODELS[key].nullableJson;
    if (deferCols.length === 0 && jsonCols.length === 0) return rows;
    return rows.map((r) => {
      const row = { ...r };
      const patch: Record<string, unknown> = {};
      for (const c of deferCols) {
        if (row[c] != null) patch[c] = row[c];
        row[c] = null;
      }
      if (Object.keys(patch).length > 0) patches.push({ key, id: row.id, data: patch });
      for (const c of jsonCols) if (row[c] === null) row[c] = Prisma.DbNull;
      return row;
    });
  }

  await prisma.$transaction(async (tx) => {
    // ปลด FK ที่ชี้ข้ามลำดับก่อน (เช่น departments.head_id → employees ซึ่งถูกลบก่อน departments)
    for (const d of DEFERRED_FKS) {
      if (!touches(d.key)) continue;
      await (tx as any)[modelProp(d.key)].updateMany({ data: Object.fromEntries(d.columns.map((c) => [c, null])) });
    }
    // Wipe (children first)
    for (let i = INSERT_ORDER.length - 1; i >= 0; i--) {
      const key = INSERT_ORDER[i];
      if (!touches(key)) continue;
      await (tx as any)[modelProp(key)].deleteMany({});
    }
    // Insert (parents first)
    for (const key of INSERT_ORDER) {
      if (!touches(key)) continue;
      const rows = prepareRows(key);
      if (rows.length === 0) continue;
      // chunk to avoid huge single statements
      for (let i = 0; i < rows.length; i += 500) {
        await (tx as any)[modelProp(key)].createMany({ data: rows.slice(i, i + 500) });
      }
    }
    if (legacyAssignments.length > 0) {
      const byKey = new Map((await tx.role.findMany({ select: { id: true, key: true } })).map((r) => [r.key, r.id]));
      const data = legacyAssignments.flatMap((a) => (byKey.has(a.roleKey) ? [{ userId: a.userId, roleId: byKey.get(a.roleKey)! }] : []));
      if (data.length > 0) await tx.userRoleAssignment.createMany({ data });
    }
    // Patch FK ที่เลื่อนไว้
    for (const p of patches) {
      await (tx as any)[modelProp(p.key)].update({ where: { id: p.id }, data: p.data });
    }
  }, { timeout: 180000 });

  // Reset autoincrement sequences to max(id)+1
  for (const key of INSERT_ORDER) {
    const m = MODELS[key];
    if (!m.hasSeq || !touches(key)) continue;
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"${m.table}"', 'id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM "${m.table}"), 1))`
    );
  }

  console.log("\n✅ Restore สำเร็จ — ฐานข้อมูลกลับสู่สภาพในไฟล์ snapshot แล้ว\n");
}

// snapshot key → prisma delegate property name
function modelProp(key: Key): string {
  return prismaDelegateName(BACKUP_TABLES.find((t) => t.key === key)!.model);
}

main().catch((e) => { console.error("❌", e); process.exit(1); }).finally(() => prisma.$disconnect());
