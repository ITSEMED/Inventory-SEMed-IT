/**
 * ตรวจว่าไม่มีปี พ.ศ. หลุดไปเก็บใน DB — invariant ของระบบคือ "DB เก็บ ค.ศ. เสมอ แสดงผลเป็น พ.ศ."
 * (ดู parseDateInput() ใน src/lib/utils.ts — ทุก write path ที่รับวันที่จากผู้ใช้ต้องผ่านตัวนี้)
 *
 *   tsx prisma/verify-dates.ts
 *
 * ไล่ทุกคอลัมน์ชนิด date จาก information_schema แทนที่จะ hardcode รายชื่อ — คอลัมน์ใหม่ที่เพิ่มทีหลัง
 * จะถูกตรวจอัตโนมัติโดยไม่ต้องกลับมาแก้สคริปต์ (ตอนเขียนมี 46 คอลัมน์)
 *
 * เกณฑ์: ปี >= 2400 = เป็น พ.ศ. แน่นอน (ค.ศ. 2400 คืออีก ~375 ปีข้างหน้า ไม่มีทางเป็นข้อมูลจริง)
 * exit code 1 ถ้าเจอปัญหา — ใช้ใน CI ได้
 */
import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";

// โหลด env จาก .env.local (tsx ไม่โหลดให้อัตโนมัติ) ก่อนสร้าง PrismaClient
function loadEnv(file: string) {
  const p = path.join(process.cwd(), file);
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[m[1]] == null) process.env[m[1]] = val;
  }
}
loadEnv(".env.local");
loadEnv(".env");

const prisma = new PrismaClient({
  log: ["error"],
  datasources: { db: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } },
});

const BE_THRESHOLD = 2400;

async function main() {
  console.log("\n=== verify-dates — ตรวจปี พ.ศ. ปนใน DB ===");
  console.log(`เกณฑ์: ปี >= ${BE_THRESHOLD} ในคอลัมน์ชนิด date\n`);

  const cols = await prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type = 'date'
    ORDER BY table_name, column_name`;

  console.log(`พบคอลัมน์ชนิด date ทั้งหมด ${cols.length} คอลัมน์ — กำลังตรวจ…\n`);

  const bad: { table: string; column: string; count: number; samples: string[] }[] = [];

  for (const c of cols) {
    // ชื่อตาราง/คอลัมน์มาจาก information_schema ไม่ใช่ input ผู้ใช้ แต่ยัง quote ให้ถูกต้องกันชื่อแปลกๆ
    const t = `"${c.table_name.replace(/"/g, '""')}"`;
    const col = `"${c.column_name.replace(/"/g, '""')}"`;
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT COUNT(*)::bigint AS n FROM ${t} WHERE ${col} IS NOT NULL AND EXTRACT(YEAR FROM ${col}) >= ${BE_THRESHOLD}`
    );
    const n = Number(rows[0]?.n ?? 0);
    if (n === 0) continue;

    const samples = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT ${col} AS v FROM ${t} WHERE ${col} IS NOT NULL AND EXTRACT(YEAR FROM ${col}) >= ${BE_THRESHOLD} LIMIT 5`
    );
    bad.push({
      table: c.table_name,
      column: c.column_name,
      count: n,
      samples: samples.map((s) => String(s.v instanceof Date ? s.v.toISOString().slice(0, 10) : s.v)),
    });
  }

  if (bad.length === 0) {
    console.log(`✅ ผ่าน — ไม่พบปี พ.ศ. ปนในคอลัมน์ date ใดเลย (ตรวจครบ ${cols.length} คอลัมน์)`);
  } else {
    console.log(`❌ พบปัญหา ${bad.length} คอลัมน์:\n`);
    for (const b of bad) {
      console.log(`  ${b.table}.${b.column} — ${b.count} แถว`);
      console.log(`     ตัวอย่าง: ${b.samples.join(", ")}`);
    }
  }

  // ตรวจอาการพี่น้องกัน: ปีสองหลัก พ.ศ. ถูกอ่านเป็น ค.ศ. 20YY (เช่น 68 → 2068 แทน 2025) เพี้ยนไป 43 ปี
  // ปี 2044–2099 ไม่มีทางเป็นวันจริงของอุปกรณ์ = เพี้ยนแน่นอน (ดู prisma/fix-be-dates.ts ที่แก้เคสนี้)
  console.log("\n--- ตรวจปีสองหลักที่อ่านผิด (2044–2099) ---");
  let offBy43 = 0;
  for (const c of cols) {
    const t = `"${c.table_name.replace(/"/g, '""')}"`;
    const col = `"${c.column_name.replace(/"/g, '""')}"`;
    const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT COUNT(*)::bigint AS n FROM ${t} WHERE ${col} IS NOT NULL AND EXTRACT(YEAR FROM ${col}) BETWEEN 2044 AND 2099`
    );
    const n = Number(rows[0]?.n ?? 0);
    if (n > 0) {
      console.log(`  ⚠️  ${c.table_name}.${c.column_name} — ${n} แถว`);
      offBy43 += n;
    }
  }
  if (offBy43 === 0) console.log("  ✅ ไม่พบ");

  // spot-check ที่ระบุไว้ตอน Phase 1: asset 13004 ต้องเก็บ ค.ศ. 2028 (แสดงผลเป็น พ.ศ. 2571)
  console.log("\n--- spot-check asset 13004 ---");
  const spot = await prisma.$queryRaw<{ asset_id: string; date_added: Date | null; warranty_end: Date | null }[]>`
    SELECT asset_id, date_added, warranty_end FROM assets WHERE asset_id = '13004'`;
  if (spot.length === 0) {
    console.log("  (ไม่พบ asset 13004 — ข้าม)");
  } else {
    const f = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "—");
    const s = spot[0];
    const be = (d: Date | null) => (d ? `${new Date(d).getUTCFullYear() + 543}` : "—");
    console.log(`  date_added   = ${f(s.date_added)}  → แสดงเป็น พ.ศ. ${be(s.date_added)}`);
    console.log(`  warranty_end = ${f(s.warranty_end)}  → แสดงเป็น พ.ศ. ${be(s.warranty_end)}`);
  }

  console.log("");
  if (bad.length > 0) process.exit(1);
}

main().then(() => prisma.$disconnect()).catch((e) => { console.error(e); prisma.$disconnect(); process.exit(1); });
