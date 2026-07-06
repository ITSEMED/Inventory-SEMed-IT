/**
 * Create the private Supabase Storage bucket for database backups.
 *   tsx prisma/setup-backup-bucket.ts
 * Idempotent — safe to re-run.
 */
import { createClient } from "@supabase/supabase-js";
import ws from "ws";

const BUCKET = "db-backups";

async function main() {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false }, realtime: { transport: ws as unknown as never } }
  );

  const { data: buckets, error: listErr } = await admin.storage.listBuckets();
  if (listErr) { console.error("❌ listBuckets:", listErr.message); process.exit(1); }

  if (buckets?.some((b) => b.name === BUCKET)) {
    console.log(`✅ bucket "${BUCKET}" มีอยู่แล้ว`);
    return;
  }

  const { error } = await admin.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: "50MB",
    allowedMimeTypes: ["application/json"],
  });
  if (error) { console.error("❌ createBucket:", error.message); process.exit(1); }
  console.log(`✅ สร้าง bucket "${BUCKET}" (private) เรียบร้อย`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
