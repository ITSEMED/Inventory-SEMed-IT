/**
 * Create/sync the private Supabase Storage bucket for asset media.
 *   tsx prisma/setup-storage.ts
 * Idempotent — safe to re-run.
 *
 * ใช้ Storage REST API ตรงๆ แทน @supabase/supabase-js — SDK client พยายาม init Realtime
 * (WebSocket) ตอน createClient() เสมอ ซึ่ง crash บน Node รันสคริปต์ตรงๆ (Node < 22 ไม่มี native
 * WebSocket ในบริบทนี้) ทั้งที่สคริปต์นี้ต้องการแค่ Storage API เท่านั้น
 */
const BUCKET = "asset-media";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const headers = { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" };

  const listRes = await fetch(`${url}/storage/v1/bucket`, { headers });
  if (!listRes.ok) { console.error("❌ listBuckets:", await listRes.text()); process.exit(1); }
  const buckets = (await listRes.json()) as { id: string; name: string }[];

  // ต้องครอบคลุมทุกชนิดไฟล์ที่ uploadObject() ใน src/lib/actions/media.ts ยอมรับ (ดู IMAGE_TYPES/DOC_TYPES/VIDEO_TYPES)
  // — คลิปโปรไฟล์ (.mp4) กว้างสุด 20MB (ดู MAX_CLIP_MB ใน profile-clip.tsx) ส่วนสื่อจอประชาสัมพันธ์ (signage/media/…)
  //   กว้างสุด 50MB ตามสเปก (ดู validateFileMeta ใน signage-validate.ts) — เคยตั้งไว้ 25MB ทำให้อัปคลิป 35MB ไม่ได้
  //   ("The object exceeded the maximum allowed size") · ขีดจริงของไฟล์อื่นยังคุมที่ฝั่ง client/action ของแต่ละโมดูล
  const config = {
    public: false,
    file_size_limit: "50MB",
    allowed_mime_types: ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "video/mp4"],
  };

  if (buckets.some((b) => b.name === BUCKET)) {
    // bucket มีอยู่แล้ว — เดิม script คืนเฉยๆ ตรงนี้ ทำให้แก้ allowedMimeTypes/fileSizeLimit ใน config ด้านบนไม่มีผลกับ bucket จริงเลย
    const res = await fetch(`${url}/storage/v1/bucket/${BUCKET}`, { method: "PUT", headers, body: JSON.stringify(config) });
    if (!res.ok) { console.error("❌ updateBucket:", await res.text()); process.exit(1); }
    console.log(`✅ ซิงก์ config bucket "${BUCKET}" ที่มีอยู่แล้วเรียบร้อย (mime types, ขนาดไฟล์)`);
    return;
  }

  const res = await fetch(`${url}/storage/v1/bucket`, { method: "POST", headers, body: JSON.stringify({ id: BUCKET, name: BUCKET, ...config }) });
  if (!res.ok) { console.error("❌ createBucket:", await res.text()); process.exit(1); }
  console.log(`✅ สร้าง bucket "${BUCKET}" (private) เรียบร้อย`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
