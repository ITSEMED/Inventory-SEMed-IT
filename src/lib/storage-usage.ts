import "server-only";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

const BACKUP_BUCKET = "db-backups";

/**
 * โควตาพื้นที่ไฟล์ของแผน Supabase ที่ใช้อยู่ (ค่าเริ่มต้น = Free tier 1 GB)
 *
 * Supabase ไม่มี API สาธารณะให้ถามว่า "โปรเจกต์นี้อยู่แผนอะไร โควตาเท่าไร" (ต้องใช้ Management API
 * กับ personal access token แยกต่างหาก) จึงต้องตั้งเอง — **ถ้าอัปเกรดแผนเมื่อไร ให้ตั้ง env
 * `SUPABASE_STORAGE_QUOTA_MB` แทนการแก้เลขในโค้ด** ไม่งั้น % บนหน้าจอจะผิดเงียบ ๆ โดยไม่มีอะไรเตือน
 */
export const STORAGE_QUOTA_BYTES = Number(process.env.SUPABASE_STORAGE_QUOTA_MB ?? 1024) * 1024 * 1024;

export type UsageRow = { key: string; label: string; bucket: string; bytes: number; files: number };
export type StorageUsage = { rows: UsageRow[]; totalBytes: number; totalFiles: number; quotaBytes: number };

type SbEntry = { name: string; metadata?: { size?: number } | null; created_at?: string };
type Admin = ReturnType<typeof createAdminClient>;

/**
 * ดึงรายการใต้ prefix หนึ่งชั้น (paginate ทีละ 1000 ตามลิมิตของ Storage API)
 *
 * ⚠️ รับ client เข้ามา ห้ามเรียก `createAdminClient()` ข้างในฟังก์ชันนี้ — ฟังก์ชันนี้ถูกเรียกหนึ่งครั้ง
 * ต่อ "ทุกโฟลเดอร์ในทุกชั้น" ของ bucket (ปัจจุบัน ~100 ครั้งต่อการเปิดหน้าหนึ่งที) ถ้าสร้าง client ใหม่
 * ทุกครั้งจะเสียเวลาตั้ง client ซ้ำเท่าจำนวนนั้น
 */
async function listAll(admin: Admin, bucket: string, prefix: string): Promise<SbEntry[]> {
  const out: SbEntry[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error || !data || data.length === 0) break;
    out.push(...(data as SbEntry[]));
    if (data.length < 1000) break;
    offset += data.length;
  }
  return out;
}

/**
 * รวมขนาด+จำนวนไฟล์ทั้งหมดใต้ prefix (recurse โฟลเดอร์ย่อย)
 *
 * ⚠️ โฟลเดอร์ย่อยต้องยิงคู่ขนาน (Promise.all) ไม่ใช่ await ไล่ทีละอันในลูป — Storage API ไม่มีคำสั่ง
 * "นับขนาดทั้ง bucket" ต้องไล่ทีละชั้นเอง แต่ละชั้นคือ HTTP round-trip ข้ามทวีปไปหา Supabase
 * (~300ms/ครั้ง) ทำแบบอนุกรมแล้วหน้านี้ใช้เวลา ~39 วินาที/ครั้ง (วัดจริง 2569-09-23) แบบคู่ขนาน
 * เหลือไม่กี่วินาที ความลึกของ bucket นี้ไม่เกิน 2-3 ชั้น จึงไม่เสี่ยงยิงถล่มตัวเอง
 */
async function sumPrefix(admin: Admin, bucket: string, prefix: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0, files = 0;
  const subdirs: string[] = [];
  for (const e of await listAll(admin, bucket, prefix)) {
    if (e.metadata && typeof e.metadata.size === "number") {
      bytes += e.metadata.size; files += 1;
    } else if (!e.metadata) {
      subdirs.push(`${prefix}${e.name}/`); // ไม่มี metadata = โฟลเดอร์ย่อย
    }
  }
  const subs = await Promise.all(subdirs.map((d) => sumPrefix(admin, bucket, d)));
  for (const s of subs) { bytes += s.bytes; files += s.files; }
  return { bytes, files };
}

/**
 * ชื่อไทยของโฟลเดอร์ชั้นบนสุดใน bucket media
 *
 * ⚠️ นี่เป็นแค่ "ตารางแปลชื่อ" ไม่ใช่รายการว่าจะนับโฟลเดอร์ไหน — โฟลเดอร์ที่ไม่มีในนี้ยังถูกนับ
 * ครบเสมอ แค่โชว์ชื่อโฟลเดอร์ดิบแทนชื่อไทย (ดูเหตุผลที่ getStorageUsage)
 */
const PREFIX_LABELS: Record<string, string> = {
  assets: "รูป/เอกสารทรัพย์สิน",
  users: "รูปผู้ใช้งาน",
  employees: "รูปพนักงาน",
  movements: "ไฟล์แนบการเคลื่อนไหว",
  repairs: "ไฟล์แนบ/ลายเซ็นซ่อม",
  tickets: "รูปแจ้งปัญหา",
  "software-register": "เอกสารทะเบียนซอฟต์แวร์ (ISO)",
  software: "โลโก้/ไฟล์ลิขสิทธิ์ซอฟต์แวร์",
  kb: "ไฟล์แนบคลังความรู้ (KB)",
  "kpi-print-archives": "สำเนา PDF ใบ KPI",
  "kpi-form-templates": "แม่แบบ PDF ใบ KPI",
  "access-form-templates": "แม่แบบ PDF ใบขอสิทธิ์",
  "access-requests": "ลายเซ็นใบขอสิทธิ์",
  "pm-form-templates": "แม่แบบ PDF ใบ PM",
  vendors: "โลโก้/เอกสารผู้ขาย",
  stock: "รูปของในคลัง",
  loans: "ลายเซ็น/รูปใบยืม",
  maintenance: "ลายเซ็น/รูปงานบำรุงรักษา",
  design: "ไฟล์อ้างอิงงานกราฟิก",
  "budget-projects": "ไฟล์แนบโครงการงบประมาณ",
  sites: "รูปสถานที่/ผังพื้นที่",
  signage: "จอประชาสัมพันธ์",
};

/**
 * สรุปการใช้พื้นที่ Storage ทั้ง 2 bucket (admin เท่านั้น)
 *
 * ⚠️ **ต้องไล่โฟลเดอร์ที่มีอยู่จริงใน bucket เสมอ ห้ามกลับไปใช้ลิสต์ prefix ตายตัว**
 * บั๊กจริง 2569-09-23: โค้ดเดิมฮาร์ดโค้ดไว้ 6 โฟลเดอร์ แต่ bucket จริงมี 16 — ทุกครั้งที่มีฟีเจอร์
 * ใหม่เขียนไฟล์ลง prefix ใหม่ (ทะเบียนซอฟต์แวร์ ISO, KB, สำเนา PDF ของ KPI, โลโก้ผู้ขาย ฯลฯ)
 * ไม่มีใครย้อนมาเติมในลิสต์ ผลคือหน้านี้รายงาน 45.9 MB ทั้งที่ของจริง 95.8 MB (ตก 49.9 MB /
 * 139 ไฟล์ ตัวใหญ่สุดคือ software-register/ 43.5 MB) — ตัวเลขที่ "ต่ำกว่าจริงครึ่งหนึ่งแบบเงียบ ๆ"
 * อันตรายกว่าไม่มีหน้านี้เลย เพราะไม่มีใครรู้ว่าใกล้เต็มจนกว่าจะอัปโหลดไม่ได้
 */
export async function getStorageUsage(): Promise<StorageUsage> {
  const admin = createAdminClient();
  const rows: UsageRow[] = [];

  // โฟลเดอร์ชั้นบนสุดของ bucket media — ค้นจากของจริง ไม่ใช่รายการที่เขียนไว้ล่วงหน้า
  const top = await listAll(admin, MEDIA_BUCKET, "");
  const folders = top.filter((e) => !e.metadata);
  // ไฟล์ที่วางหลุดไว้ที่ราก bucket (ไม่ควรมี แต่ถ้ามีก็ต้องนับ ไม่ใช่ทำเป็นมองไม่เห็น)
  const loose = top.filter((e) => e.metadata && typeof e.metadata.size === "number");

  const [folderSums, backups] = await Promise.all([
    Promise.all(folders.map((e) => sumPrefix(admin, MEDIA_BUCKET, `${e.name}/`))),
    sumPrefix(admin, BACKUP_BUCKET, ""),
  ]);

  folders.forEach((e, i) => {
    rows.push({ key: e.name, label: PREFIX_LABELS[e.name] ?? e.name, bucket: MEDIA_BUCKET, ...folderSums[i] });
  });
  if (loose.length > 0) {
    rows.push({
      key: "__root__", label: "ไฟล์นอกโฟลเดอร์", bucket: MEDIA_BUCKET,
      bytes: loose.reduce((s, e) => s + (e.metadata?.size ?? 0), 0), files: loose.length,
    });
  }
  rows.push({ key: "backups", label: "สำรองข้อมูล (DB backup)", bucket: BACKUP_BUCKET, bytes: backups.bytes, files: backups.files });

  const totalBytes = rows.reduce((s, r) => s + r.bytes, 0);
  const totalFiles = rows.reduce((s, r) => s + r.files, 0);
  return { rows: rows.sort((a, b) => b.bytes - a.bytes), totalBytes, totalFiles, quotaBytes: STORAGE_QUOTA_BYTES };
}
