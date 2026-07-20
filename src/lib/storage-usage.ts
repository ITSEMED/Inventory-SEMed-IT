import "server-only";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

const BACKUP_BUCKET = "db-backups";
/** โควตา Supabase free tier */
export const STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB

export type UsageRow = { key: string; label: string; bucket: string; bytes: number; files: number };
export type StorageUsage = { rows: UsageRow[]; totalBytes: number; totalFiles: number; quotaBytes: number };

type SbEntry = { name: string; metadata?: { size?: number } | null; created_at?: string };

/** รวมขนาด+จำนวนไฟล์ทั้งหมดใต้ prefix (recurse โฟลเดอร์ย่อย, paginate cap 1000) */
async function sumPrefix(bucket: string, prefix: string): Promise<{ bytes: number; files: number }> {
  const admin = createAdminClient();
  let bytes = 0, files = 0;
  let offset = 0;
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit: 1000, offset, sortBy: { column: "name", order: "asc" },
    });
    if (error || !data || data.length === 0) break;
    for (const e of data as SbEntry[]) {
      if (e.metadata && typeof e.metadata.size === "number") {
        bytes += e.metadata.size; files += 1;
      } else if (!e.metadata) {
        // โฟลเดอร์ย่อย → recurse
        const sub = await sumPrefix(bucket, `${prefix}${e.name}/`);
        bytes += sub.bytes; files += sub.files;
      }
    }
    if (data.length < 1000) break;
    offset += data.length;
  }
  return { bytes, files };
}

const MEDIA_PREFIXES: { key: string; label: string }[] = [
  { key: "assets", label: "รูป/เอกสารทรัพย์สิน" },
  { key: "users", label: "รูปผู้ใช้งาน" },
  { key: "employees", label: "รูปพนักงาน" },
  { key: "movements", label: "ไฟล์แนบการเคลื่อนไหว" },
  { key: "repairs", label: "ไฟล์แนบ/ลายเซ็นซ่อม" },
  { key: "tickets", label: "รูปแจ้งปัญหา" },
];

/** สรุปการใช้พื้นที่ Storage ทั้ง 2 bucket (admin เท่านั้น) */
export async function getStorageUsage(): Promise<StorageUsage> {
  const rows: UsageRow[] = [];

  for (const p of MEDIA_PREFIXES) {
    const { bytes, files } = await sumPrefix(MEDIA_BUCKET, `${p.key}/`);
    rows.push({ key: p.key, label: p.label, bucket: MEDIA_BUCKET, bytes, files });
  }
  const backups = await sumPrefix(BACKUP_BUCKET, "");
  rows.push({ key: "backups", label: "สำรองข้อมูล (DB backup)", bucket: BACKUP_BUCKET, bytes: backups.bytes, files: backups.files });

  const totalBytes = rows.reduce((s, r) => s + r.bytes, 0);
  const totalFiles = rows.reduce((s, r) => s + r.files, 0);
  return { rows: rows.sort((a, b) => b.bytes - a.bytes), totalBytes, totalFiles, quotaBytes: STORAGE_QUOTA_BYTES };
}
