"use client";

// ตัวช่วยฝั่งเบราว์เซอร์ของหน้าต่างลงสื่อ/โลโก้: อ่านขนาด-ความยาวไฟล์ก่อนอัปโหลด และส่งไฟล์ตรงเข้า Storage ด้วยตั๋ว signed upload
// (ไม่ผ่าน server action เพราะ Vercel จำกัด body ~4.5MB) — ส่งด้วย XHR แทน supabase-js uploadToSignedUrl
// เพราะ uploadToSignedUrl ไม่มี callback ความคืบหน้า · รูปแบบคำขอเหมือนของ supabase-js ทุกอย่าง
// (PUT /storage/v1/object/upload/sign/<bucket>/<path>?token=… · body FormData: cacheControl + ไฟล์ · x-upsert: false)

import { MEDIA_BUCKET } from "@/lib/media-bucket";
import type { FileMeta } from "@/lib/signage/signage-validate";

const EXT_MIME: Record<string, string> = { mp4: "video/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

/** ชนิดไฟล์จาก File (บางเครื่องให้ type ว่าง → เดาจากนามสกุล) */
export function mimeOf(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  return EXT_MIME[ext] ?? "";
}

/** อ่านกว้าง×สูง (และความยาวถ้าเป็นคลิป) ด้วย <img>/<video> ในเบราว์เซอร์ — อ่านไม่ได้ = null */
export function readFileMeta(file: File, previewUrl: string): Promise<FileMeta | null> {
  const mime = mimeOf(file);
  return new Promise((resolve) => {
    const done = (m: FileMeta | null) => { clearTimeout(timer); resolve(m); };
    const timer = setTimeout(() => done(null), 20_000);
    if (mime.startsWith("video/")) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => done({
        width: v.videoWidth, height: v.videoHeight, bytes: file.size, mime,
        durationSec: Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null,
      });
      v.onerror = () => done(null);
      v.src = previewUrl;
    } else if (mime.startsWith("image/")) {
      const img = new Image();
      img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight, bytes: file.size, mime, durationSec: null });
      img.onerror = () => done(null);
      img.src = previewUrl;
    } else {
      done(null);
    }
  });
}

/** ส่งไฟล์ด้วยตั๋ว signed upload พร้อมรายงานความคืบหน้า 0–100 — คืนข้อความ error หรือ null ถ้าสำเร็จ */
export function uploadWithProgress(
  path: string, token: string, file: File, onProgress: (pct: number) => void,
): { promise: Promise<string | null>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<string | null>((resolve) => {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const clean = path.replace(/^\/|\/$/g, "").replace(/\/+/g, "/");
    const url = `${base}/storage/v1/object/upload/sign/${MEDIA_BUCKET}/${clean}?token=${encodeURIComponent(token)}`;
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", file);
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    if (key) { xhr.setRequestHeader("apikey", key); xhr.setRequestHeader("Authorization", `Bearer ${key}`); }
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onProgress(100); resolve(null); return; }
      let m = `อัปโหลดไม่สำเร็จ (${xhr.status})`;
      try { const j = JSON.parse(xhr.responseText) as { message?: string; error?: string }; m = j.message || j.error || m; } catch { /* ใช้ข้อความกลาง */ }
      resolve(m);
    };
    xhr.onerror = () => resolve("อัปโหลดไม่สำเร็จ — ตรวจการเชื่อมต่อแล้วลองใหม่");
    xhr.onabort = () => resolve("ยกเลิกการอัปโหลดแล้ว");
    xhr.send(body);
  });
  return { promise, abort: () => { try { xhr.abort(); } catch { /* ignore */ } } };
}
