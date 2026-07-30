/** ชื่อ bucket เดียวกับ src/lib/supabase/admin.ts — แยกไฟล์นี้ออกมาเพราะ admin.ts มี `import "server-only"`
 * (import อะไรจากไฟล์นั้นในโค้ดฝั่ง client ไม่ได้เลย แม้จะเอาแค่ค่าคงที่ string ก็ตาม) */
export const MEDIA_BUCKET = "asset-media";
