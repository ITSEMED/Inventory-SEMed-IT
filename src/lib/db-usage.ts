import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * โควตาฐานข้อมูลของแผน Supabase ที่ใช้อยู่ (ค่าเริ่มต้น = Free tier 500 MB)
 * ตั้งทับด้วย env `SUPABASE_DB_QUOTA_MB` ได้เมื่ออัปเกรดแผน — เหตุผลเดียวกับ STORAGE_QUOTA_BYTES
 * ใน storage-usage.ts (Supabase ไม่มี API สาธารณะให้ถามโควตาของแผน)
 */
export const DB_QUOTA_BYTES = Number(process.env.SUPABASE_DB_QUOTA_MB ?? 500) * 1024 * 1024;

export type DbTableRow = { name: string; bytes: number; rows: number };
export type DbUsage = { totalBytes: number; quotaBytes: number; tables: DbTableRow[]; tableCount: number };

/** จำนวนตารางใหญ่สุดที่เอามาแสดง — พอให้เห็นว่าอะไรกินที่ ไม่ต้องยาวเป็นหางว่าว */
const TOP_TABLES = 8;

/**
 * ขนาดฐานข้อมูลจริงจาก PostgreSQL (ไม่ใช่ค่าประมาณจากจำนวนแถว)
 *
 * ใช้ `pg_database_size()` เป็นตัวเลขหลักเพราะตรงกับที่ Supabase Dashboard นับเป็น "Database size"
 * — รวม system catalog / schema `auth` / `storage` / index / bloat ทั้งหมด ไม่ใช่แค่ตารางของแอป
 * (ผลรวม `pg_total_relation_size` ของ schema `public` อย่างเดียวได้แค่ ~45% ของเลขจริง จะทำให้
 * เข้าใจผิดว่ายังเหลือที่เยอะกว่าความจริงมาก)
 *
 * ส่วนรายตารางด้านล่างใช้ `pg_total_relation_size` (ข้อมูล + index + TOAST) เพื่อตอบคำถาม
 * "อะไรกินที่" ซึ่งเป็นคนละคำถามกับ "ใช้ไปเท่าไรจากโควตา" — ผลรวมของมันจึงไม่เท่ากับเลขหลักโดยธรรมชาติ
 *
 * `reltuples` เป็นค่าประมาณจาก planner (อัปเดตตอน ANALYZE) ติดป้ายว่า "≈" ในหน้าจอเสมอ
 * และเป็น -1 ได้ถ้าตารางนั้นยังไม่เคยถูก ANALYZE เลย — ปัดขึ้นเป็น 0 ก่อนส่งออก
 */
export async function getDbUsage(): Promise<DbUsage> {
  const [sizeRow] = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT pg_database_size(current_database())::bigint AS n`;

  const tables = await prisma.$queryRaw<{ name: string; bytes: bigint; rows: bigint }[]>`
    SELECT c.relname AS name,
           pg_total_relation_size(c.oid)::bigint AS bytes,
           c.reltuples::bigint AS rows
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY pg_total_relation_size(c.oid) DESC`;

  return {
    totalBytes: Number(sizeRow?.n ?? 0),
    quotaBytes: DB_QUOTA_BYTES,
    tableCount: tables.length,
    tables: tables.slice(0, TOP_TABLES).map((t) => ({
      name: t.name,
      bytes: Number(t.bytes),
      rows: Math.max(0, Number(t.rows)),
    })),
  };
}
