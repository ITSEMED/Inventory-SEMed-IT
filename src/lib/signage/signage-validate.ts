// ตรวจอินพุตของจอประชาสัมพันธ์ (pure — ใช้ทั้งฟอร์มฝั่ง client และ guard ฝั่ง server ซ้ำ)
// ข้อความเป็นภาษาไทยพร้อมแสดงใต้ช่อง
import { type Schedule, validateSchedule } from "./schedule.pure";
import { parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";

export type FileMeta = { width: number; height: number; bytes: number; durationSec: number | null; mime: string };

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MEDIA_MIMES = ["video/mp4", "image/jpeg", "image/png"] as const;
export const LOGO_MIMES = ["image/jpeg", "image/png"] as const;

/** ตรวจ meta ไฟล์ของช่องนั้น — คืนข้อความผิดพลาด หรือ null ถ้าผ่าน */
export function validateFileMeta(meta: FileMeta, slot: "land" | "port"): string | null {
  const nums = [meta.width, meta.height, meta.bytes];
  if (nums.some((n) => typeof n !== "number" || !Number.isFinite(n) || n <= 0)) return "ข้อมูลไฟล์ไม่ถูกต้อง";
  if (!(MEDIA_MIMES as readonly string[]).includes(meta.mime)) return "รองรับเฉพาะ MP4, JPG, PNG";
  // เพดาน 1080p ใช้กับ "คลิป" เท่านั้น (ตัวถอดรหัสวิดีโอของทีวีรับได้จำกัด) · รูปภาพไม่จำกัดความละเอียด
  // (ผู้ใช้สั่งปลด 2569-10-27) — เหลือเพดานขนาดไฟล์ 50 MB
  const isVideo = meta.mime.startsWith("video/");
  if (isVideo && (Math.max(meta.width, meta.height) > 1920 || Math.min(meta.width, meta.height) > 1080)) {
    return `ความละเอียด ${meta.width}×${meta.height} เกิน 1080p (ไม่เกิน 1920×1080)`;
  }
  if (meta.bytes > MAX_FILE_BYTES) return "ไฟล์เกิน 50 MB";
  if (slot === "port" && meta.width > meta.height) {
    return `ไฟล์นี้เป็นแนวนอน (${meta.width}×${meta.height}) — ช่องนี้ใส่ได้เฉพาะแนวตั้ง`;
  }
  if (slot === "land" && meta.height > meta.width) {
    return `ไฟล์นี้เป็นแนวตั้ง (${meta.width}×${meta.height}) — ช่องนี้ใส่ได้เฉพาะแนวนอน`;
  }
  return null;
}

export type MediaInputLike = {
  name: string;
  kind: "file" | "web" | "text";
  landPath?: string | null;
  portPath?: string | null;
  landMeta?: FileMeta | null;
  portMeta?: FileMeta | null;
  url?: string | null;
  durationSec: number | null;
  /** คลิปเล่นซ้ำกี่รอบ (ไม่ส่ง = 1) */
  repeatCount?: number;
  /** ภาพย่อสำหรับหลังบ้าน (ไม่มีได้) */
  thumbPath?: string | null;
  /** เอกสารสไลด์ (เฉพาะ kind=text) — ค่าดิบจาก client ตรวจด้วย parseSlideDoc + validateSlideDoc */
  doc?: unknown;
  /** กฎเวลาฉายในวัน — null/ไม่ส่ง = ทั้งวัน */
  schedule?: Schedule | null;
  startsOn: string;
  endsOn: string | null;
  targetMode: "all" | "sites" | "screens";
  siteIds: number[];
  screenIds: number[];
};

export const MAX_REPEAT = 10;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function validISODate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isHttpsUrl(u: string): boolean {
  if (!u.startsWith("https://")) return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
}

/** ตรวจฟอร์มสื่อ — คืน map ช่อง → ข้อความ (ว่าง = ผ่าน) */
export function validateMediaInput(input: MediaInputLike): Record<string, string> {
  const e: Record<string, string> = {};
  const name = (input.name ?? "").trim();
  if (!name) e.name = "ใส่ชื่อสื่อ";
  else if (name.length > 120) e.name = "ชื่อยาวเกิน 120 ตัวอักษร";

  if (input.kind === "web") {
    const url = (input.url ?? "").trim();
    if (!url) e.url = "ใส่ลิงก์เว็บ";
    else if (!isHttpsUrl(url)) e.url = "ลิงก์ต้องขึ้นต้นด้วย https://";
  } else if (input.kind === "file") {
    const hasLand = !!input.landPath;
    const hasPort = !!input.portPath;
    if (!hasLand && !hasPort) e.file = "ใส่ไฟล์อย่างน้อย 1 แนว";
    if (hasLand) {
      if (!input.landMeta) e.land = "ไม่พบข้อมูลไฟล์แนวนอน";
      else {
        const m = validateFileMeta(input.landMeta, "land");
        if (m) e.land = m;
      }
    }
    if (hasPort) {
      if (!input.portMeta) e.port = "ไม่พบข้อมูลไฟล์แนวตั้ง";
      else {
        const m = validateFileMeta(input.portMeta, "port");
        if (m) e.port = m;
      }
    }
  } else if (input.kind === "text") {
    const doc = parseSlideDoc(input.doc);
    if (!doc) e.doc = "สไลด์ไม่ถูกต้อง";
    else {
      const m = validateSlideDoc(doc);
      if (m) e.doc = m;
    }
    // สไลด์ไม่มีความยาวในตัว — ต้องกำหนดระยะเวลาแสดงเสมอ
    if (input.durationSec === null || input.durationSec === undefined) e.durationSec = "ใส่ระยะเวลาแสดง (วินาที)";
  } else {
    e.kind = "ชนิดสื่อไม่ถูกต้อง";
  }

  if (input.durationSec !== null && input.durationSec !== undefined) {
    if (!Number.isInteger(input.durationSec) || input.durationSec < 1 || input.durationSec > 3600) {
      e.durationSec = "ระยะเวลาต้องเป็นวินาที 1–3600";
    }
  }
  if (input.repeatCount !== undefined && (!Number.isInteger(input.repeatCount) || input.repeatCount < 1 || input.repeatCount > MAX_REPEAT)) {
    e.repeatCount = `จำนวนรอบต้องเป็น 1–${MAX_REPEAT}`;
  }

  if (!validISODate(input.startsOn ?? "")) e.startsOn = "วันเริ่มไม่ถูกต้อง";
  const sched = validateSchedule(input.schedule, input.startsOn ?? "", input.endsOn ?? null);
  if (sched) e.schedule = sched;
  if (input.endsOn !== null && input.endsOn !== undefined) {
    if (!validISODate(input.endsOn)) e.endsOn = "วันสิ้นสุดไม่ถูกต้อง";
    else if (!e.startsOn && input.endsOn < input.startsOn) e.endsOn = "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม";
  }

  if (input.targetMode === "sites") {
    if (!input.siteIds || input.siteIds.length === 0) e.targets = "เลือกสาขาอย่างน้อย 1 สาขา";
  } else if (input.targetMode === "screens") {
    if (!input.screenIds || input.screenIds.length === 0) e.targets = "เลือกจออย่างน้อย 1 จอ";
  } else if (input.targetMode !== "all") {
    e.targets = "ปลายทางไม่ถูกต้อง";
  }
  return e;
}

/** path ใน Storage ที่รับได้: ขึ้นต้นด้วย prefix ที่กำหนด ไม่มี `..` หรือ `\` */
export function isSafeStoragePath(path: string, prefix: string): boolean {
  return typeof path === "string" && path.startsWith(prefix) && !path.includes("..") && !path.includes("\\");
}

/** เวลา HH:MM 24 ชม. */
export function isHHMM(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** ตรวจเวลาเปิด-ปิด — คืน map ช่อง → ข้อความ */
export function validateHours(h: { open: string; close: string; days: number[] }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!isHHMM(h.open)) e.open = "เวลาเปิดต้องเป็นรูปแบบ HH:MM";
  if (!isHHMM(h.close)) e.close = "เวลาปิดต้องเป็นรูปแบบ HH:MM";
  if (!e.open && !e.close && h.open >= h.close) e.close = "เวลาปิดต้องหลังเวลาเปิด";
  if (!Array.isArray(h.days) || h.days.length === 0 || h.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    e.days = "เลือกวันเปิดอย่างน้อย 1 วัน";
  }
  return e;
}

/** id จาก client ต้องเป็นจำนวนเต็มบวกก่อนถึง Prisma */
export function isPosId(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x > 0;
}

/**
 * path เก่าที่ควรลบจาก Storage หลังแก้สื่อ: เฉพาะที่ไม่อยู่ในช่องใดเลยของค่าใหม่
 * (ไฟล์ที่ย้ายข้ามช่อง land↔port ยังถูกใช้อยู่ ห้ามลบ)
 */
export function oldPathsToDelete(
  old: { landPath: string | null; portPath: string | null; thumbPath?: string | null; docPaths?: string[] },
  next: { landPath: string | null; portPath: string | null; thumbPath?: string | null; docPaths?: string[] },
): string[] {
  const keep = new Set([next.landPath, next.portPath, next.thumbPath, ...(next.docPaths ?? [])].filter((p): p is string => !!p));
  return [...new Set([old.landPath, old.portPath, old.thumbPath, ...(old.docPaths ?? [])].filter((p): p is string => !!p && !keep.has(p)))];
}

/** ภาพย่อที่รับได้: JPEG ใต้ prefix ของสื่อ (เบราว์เซอร์สร้างเองตอนอัปโหลด) */
export function isThumbPath(path: string, prefix: string): boolean {
  return isSafeStoragePath(path, prefix) && /\.jpg$/i.test(path);
}
