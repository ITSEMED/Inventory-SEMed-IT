/**
 * แก้วันที่ที่เพี้ยนจาก import (ปีสองหลัก พ.ศ. ถูกอ่านเป็น ค.ศ. 20YY แทน 25YY)
 * เช่น กรอก 24/10/68 (พ.ศ.2568) → เก็บเป็น 2068-10-24 → ควรเป็น 2025-10-24
 *
 *   tsx prisma/fix-be-dates.ts            # dry-run: นับ + โชว์รายการที่จะแก้ (ไม่เขียน)
 *   tsx prisma/fix-be-dates.ts --apply    # เขียนจริง (ลบ 43 ปีจาก date_added / warranty_end ที่ปีตั้งแต่ 2044+)
 *
 * ทำไม 43 ปี: ค่าที่ผิด = YY+2000, ค่าที่ถูก = YY+1957 (2500+YY แล้ว -543) → ต่างกัน 43 ปีพอดี
 * ทำไม ≥2044: ปี 2001-2043 อาจเป็นวันจริง (เครื่องซื้อปีนั้น) — แตะไม่ได้; ปี 2044+ ไม่มีวันจริงอยู่ได้ = เพี้ยนแน่นอน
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

const APPLY = process.argv.includes("--apply");
const LO = 2044;
const HI = 2099;

async function main() {
  console.log(`\n=== fix-be-dates (${APPLY ? "APPLY — เขียนจริง" : "DRY-RUN — อ่านอย่างเดียว"}) ===`);
  console.log(`เกณฑ์: ปีของ date_added / warranty_end อยู่ในช่วง ${LO}–${HI} → ลบ 43 ปี\n`);

  // date_added ที่เพี้ยน
  const dateAddedRows = await prisma.$queryRaw<{ asset_id: string; date_added: Date }[]>`
    SELECT asset_id, date_added FROM assets
    WHERE date_added IS NOT NULL
      AND EXTRACT(YEAR FROM date_added) BETWEEN ${LO} AND ${HI}
    ORDER BY asset_id`;
  // warranty_end ที่เพี้ยน
  const warrantyRows = await prisma.$queryRaw<{ asset_id: string; warranty_end: Date }[]>`
    SELECT asset_id, warranty_end FROM assets
    WHERE warranty_end IS NOT NULL
      AND EXTRACT(YEAR FROM warranty_end) BETWEEN ${LO} AND ${HI}
    ORDER BY asset_id`;

  const fmt = (d: Date) => new Date(d).toISOString().slice(0, 10);
  const minus43 = (d: Date) => { const n = new Date(d); n.setFullYear(n.getFullYear() - 43); return fmt(n); };

  console.log(`date_added เพี้ยน: ${dateAddedRows.length} รายการ`);
  for (const r of dateAddedRows.slice(0, 40)) console.log(`  ${r.asset_id}: ${fmt(r.date_added)} → ${minus43(r.date_added)}`);
  if (dateAddedRows.length > 40) console.log(`  … อีก ${dateAddedRows.length - 40} รายการ`);

  console.log(`\nwarranty_end เพี้ยน: ${warrantyRows.length} รายการ`);
  for (const r of warrantyRows.slice(0, 40)) console.log(`  ${r.asset_id}: ${fmt(r.warranty_end)} → ${minus43(r.warranty_end)}`);
  if (warrantyRows.length > 40) console.log(`  … อีก ${warrantyRows.length - 40} รายการ`);

  if (!APPLY) {
    console.log(`\n(dry-run — ยังไม่เขียน) รันซ้ำด้วย --apply เพื่อแก้จริง`);
    return;
  }

  const r1 = await prisma.$executeRaw`
    UPDATE assets SET date_added = date_added - INTERVAL '43 years'
    WHERE date_added IS NOT NULL AND EXTRACT(YEAR FROM date_added) BETWEEN ${LO} AND ${HI}`;
  const r2 = await prisma.$executeRaw`
    UPDATE assets SET warranty_end = warranty_end - INTERVAL '43 years'
    WHERE warranty_end IS NOT NULL AND EXTRACT(YEAR FROM warranty_end) BETWEEN ${LO} AND ${HI}`;
  console.log(`\n✅ อัปเดตแล้ว: date_added ${r1} แถว · warranty_end ${r2} แถว`);
}

main().then(() => prisma.$disconnect()).catch((e) => { console.error(e); prisma.$disconnect(); process.exit(1); });
