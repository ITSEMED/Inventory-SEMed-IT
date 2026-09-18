/**
 * Regression guard ของบั๊ก "รูป/โลโก้หายไปเฉย ๆ" (เจอบนหน้า /vendors 2569-09-17 แล้วไล่กวาดทั้งระบบ)
 *
 * signed URL ของ Supabase Storage มีอายุแค่ TTL ใน `lib/media.ts` (1 ชม.) แต่ `unstable_cache`
 * (Next Data Cache) เก็บค่าที่คืนออกมาข้ามคำขอ/ข้าม deployment และเป็น stale-while-revalidate —
 * `revalidate: 60` แปลว่า "เก่าเกิน 60 วิแล้วค่อยไปรีเฟรชเบื้องหลัง" ไม่ได้แปลว่าจะไม่เสิร์ฟของเก่า
 * → เซ็น URL ไว้ "ข้างใน" ฟังก์ชันที่ถูก cache ครอบ แล้วหน้านั้นไม่มีคนเปิดนานเกิน 1 ชม. คำขอแรกที่
 * กลับมาเปิดจะได้โทเคนที่หมดอายุไปแล้ว เบราว์เซอร์โหลดรูปไม่ได้ = รูปหายโดยไม่มี error ให้เห็นเลย
 * (`tsc`/`lint`/เทสต์ปกติจับไม่ได้ทั้งหมด เพราะชนิดข้อมูลถูกต้องทุกประการ)
 *
 * กติกา: cache ได้แค่ "path" ของไฟล์ แล้วเซ็นนอก cache ทุกคำขอเสมอ
 * (ดู getCategoryAssets / loadProgrammerRequests / signRowAttachments เป็นตัวอย่าง)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SRC = join(process.cwd(), "src");

/**
 * ข้อยกเว้นเดียวที่อนุญาต: `lib/media.ts` เป็นตัว "ผู้ให้บริการ" ของแพทเทิร์นนี้เอง — getCachedSignedUrl()
 * ต้องเรียก getSignedUrl() ข้างใน cache โดยธรรมชาติ แต่ปลอดภัยเพราะเก็บ `expiresAt` ไว้คู่กับ URL แล้ว
 * เช็กตอนอ่านทุกครั้ง ใกล้หมดอายุ/หมดแล้วเซ็นใหม่สดทันที (มีเทสต์คุมเงื่อนไขนี้อยู่ท้ายไฟล์)
 */
const ALLOWED = "src/lib/media.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

/** คืนเนื้อในของทุกก้อน `unstable_cache( ... )` ในไฟล์ (จับคู่วงเล็บจริง ไม่ใช่ regex ข้ามบรรทัด) */
function cachedBodies(src: string): string[] {
  const bodies: string[] = [];
  const NEEDLE = "unstable_cache(";
  for (let i = src.indexOf(NEEDLE); i !== -1; i = src.indexOf(NEEDLE, i + 1)) {
    let depth = 0;
    for (let j = i + NEEDLE.length - 1; j < src.length; j++) {
      if (src[j] === "(") depth++;
      else if (src[j] === ")" && --depth === 0) { bodies.push(src.slice(i, j + 1)); break; }
    }
  }
  return bodies;
}

test("ห้ามเซ็น signed URL ไว้ข้างใน unstable_cache — โทเคนหมดอายุแล้วรูปจะหายเงียบ ๆ", () => {
  const offenders: string[] = [];
  for (const file of walk(SRC)) {
    const src = readFileSync(file, "utf-8");
    if (!src.includes("unstable_cache(")) continue;
    for (const body of cachedBodies(src)) {
      // ตัดคอมเมนต์ออกก่อน — ไฟล์เหล่านี้มีคำเตือนที่พูดถึงชื่อฟังก์ชันเหล่านี้อยู่จริง
      const code = body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      const rel = relative(process.cwd(), file).split(sep).join("/");
      if (rel !== ALLOWED && /\bgetSignedUrls?\s*\(/.test(code)) offenders.push(rel);
    }
  }
  assert.deepEqual(
    [...new Set(offenders)],
    [],
    "เซ็น signed URL อยู่ข้างใน unstable_cache — ให้ cache เก็บแค่ path แล้วเซ็นข้างนอกทุกคำขอ (ดูคอมเมนต์หัวไฟล์นี้)",
  );
});

test("getCachedSignedUrl (ข้อยกเว้นเดียว) ต้องเช็กวันหมดอายุตอนอ่านค่าจาก cache เสมอ", () => {
  const src = readFileSync(join(process.cwd(), ALLOWED), "utf-8");
  assert.ok(src.includes("expiresAt: Date.now() + TTL"), "ต้องเก็บเวลาหมดอายุจริงไว้คู่กับ URL ที่ cache");
  assert.ok(src.includes("hit.expiresAt - Date.now() <"), "ต้องเช็ก expiresAt ตอนอ่าน แล้วเซ็นใหม่ถ้าใกล้หมด");
});
