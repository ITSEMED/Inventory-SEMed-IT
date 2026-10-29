// ส่วน pure ของฝั่ง server จอประชาสัมพันธ์ — token จอ + แปลงแถว DB เป็น MediaLite/ManifestItem
// แยกจาก signage-server.ts (import "server-only") เพื่อให้เทสต์ได้ตรงๆ
import { createHash, randomBytes } from "node:crypto";
import { type CrossFit, type Hours, type MediaLite, type Orientation, isCrossFit, isPortrait } from "./signage.pure";
import { type Schedule, parseSchedule } from "./schedule.pure";
import { type SlideDoc, parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";

/**
 * เอกสารสไลด์ + URL เซ็นของรูปในเอกสาร — รูปที่เซ็นไม่ได้ (ไฟล์หาย) ตัดเฉพาะชั้นนั้น ไม่ทิ้งทั้งสไลด์
 * พื้นหลังรูปที่หายกลายเป็นสีดำ · ช่องว่าง/โลโก้ในระบบไม่ต้องเซ็น
 */
export function signDocAssets(doc: SlideDoc, signed: Record<string, string>): { doc: SlideDoc; assets: Record<string, string> } {
  const assets: Record<string, string> = {};
  const keep = (p: string) => { const u = signed[p]; if (u) assets[p] = u; return !!u; };
  const bg: SlideDoc["bg"] = doc.bg.kind === "img" && !keep(doc.bg.path) ? { kind: "solid", c1: "#000000" } : doc.bg;
  const layers = doc.layers.filter((l) => l.type !== "image" || !l.src || !("path" in l.src) || keep(l.src.path));
  return { doc: { ...doc, bg, layers }, assets };
}

/** โทเค็นดิบของจอ — ส่งให้จอครั้งเดียวตอนผูก ไม่เก็บที่ไหนเลย */
export function generateScreenToken(): string {
  return `tv_${randomBytes(32).toString("base64url")}`;
}

export function hashScreenToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export const DEFAULT_SIGNAGE_HOURS: Hours = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] };

/** เวลาเปิด-ปิดของจอ: ทับเฉพาะจอ → ของสาขา → ค่าเริ่มต้น */
export function resolveHours(
  override: unknown,
  site: { open: string; close: string; days: number[] } | null | undefined,
): Hours {
  const o = override as Partial<Hours> | null | undefined;
  if (o && typeof o.open === "string" && typeof o.close === "string" && Array.isArray(o.days)) {
    return { open: o.open, close: o.close, days: o.days.map(Number) };
  }
  if (site) return { open: site.open, close: site.close, days: [...site.days] };
  return { ...DEFAULT_SIGNAGE_HOURS, days: [...DEFAULT_SIGNAGE_HOURS.days] };
}

export type MediaRow = {
  id: number; kind: string; landPath: string | null; portPath: string | null;
  /** ไฟล์แนวเดียวเล่นบนจออีกแนวแบบมีขอบดำ (ไม่ส่ง = false) */
  letterbox?: boolean;
  startsOn: Date; endsOn: Date | null; targetMode: string; sortOrder: number;
  targets: { siteId: number | null; screenId: number | null }[];
};

/** คอลัมน์ @db.Date เป็น UTC เที่ยงคืนของวันนั้น → yyyy-mm-dd ด้วย UTC (ไม่ใช่ "วันนี้" จึงใช้ได้) */
function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function toMediaLite(r: MediaRow): MediaLite {
  // เว็บและสไลด์ข้อความไม่มีไฟล์ — ขึ้นได้ทุกแนว
  const anyOri = r.kind === "web" || r.kind === "text";
  return {
    id: r.id,
    kind: r.kind === "web" || r.kind === "text" ? r.kind : "file",
    hasLand: anyOri || r.landPath !== null || (!!r.letterbox && r.portPath !== null),
    hasPort: anyOri || r.portPath !== null || (!!r.letterbox && r.landPath !== null),
    startsOn: dateOnly(r.startsOn),
    endsOn: r.endsOn ? dateOnly(r.endsOn) : null,
    targetMode: r.targetMode as MediaLite["targetMode"],
    siteIds: r.targets.flatMap((t) => (t.siteId !== null ? [t.siteId] : [])),
    screenIds: r.targets.flatMap((t) => (t.screenId !== null ? [t.screenId] : [])),
    sortOrder: r.sortOrder,
  };
}

export type ManifestItemBase = {
  id: number; kind: "video" | "image" | "web" | "text"; path: string | null; webUrl: string | null;
  durationSec: number | null; name: string;
  /** เอกสารสไลด์ (เฉพาะ kind=text) — URL รูปในเอกสารเซ็นแยกใน manifest */
  doc?: SlideDoc | null;
  /** คลิปเล่นติดกันกี่รอบ (รูป/เว็บ = 1 เสมอ) */
  repeat: number;
  /** กฎเวลาฉาย — หน้าเล่นคัดเองตามเวลาไทย (manifest แคชทั้งวัน) · null = ทั้งวัน */
  schedule: Schedule | null;
  /** ใช้ไฟล์อีกแนวแล้ววาดแบบไม่ใช่ขอบดำ (หมุน/เต็มจอ) — ไม่มีฟิลด์ = ขอบดำ/ไฟล์ตรงแนว (หน้าเล่นรุ่นเก่าไม่รู้จักก็ได้ขอบดำ) */
  fit?: Exclude<CrossFit, "contain">;
};

export type ManifestMediaRow = {
  id: number; name: string; kind: string; url: string | null; durationSec: number | null; repeatCount: number; schedule: unknown;
  landPath: string | null; portPath: string | null; landMeta: unknown; portMeta: unknown;
  doc?: unknown;
  letterbox?: boolean;
  crossFit?: string;
};

/** รายการสื่อแบบยังไม่เซ็น URL — ไฟล์เลือก path ตามแนวภาพของจอ, kind จาก mime */
export function toManifestItemBase(m: ManifestMediaRow, orientation: Orientation): ManifestItemBase {
  if (m.kind === "text") {
    // เอกสารที่เก็บไว้แต่ไม่ผ่านการตรวจแล้ว (เช่นแบบถูกเอาออก) = ไม่ส่ง — buildManifest ข้ามชิ้นนี้ ไม่ให้หน้าเล่นพัง
    const doc = parseSlideDoc(m.doc);
    return { id: m.id, kind: "text", path: null, webUrl: null, durationSec: m.durationSec, name: m.name, repeat: 1, schedule: parseSchedule(m.schedule), doc: doc && !validateSlideDoc(doc) ? doc : null };
  }
  if (m.kind === "web") {
    return { id: m.id, kind: "web", path: null, webUrl: m.url, durationSec: m.durationSec, name: m.name, repeat: 1, schedule: parseSchedule(m.schedule) };
  }
  // ไม่มีไฟล์แนวของจอ + letterbox = ใช้ไฟล์อีกแนว (หน้าเล่นวาดแบบ object-fit: contain บนพื้นดำอยู่แล้ว → มีขอบดำเอง)
  const own = isPortrait(orientation) ? "port" : "land";
  const use = (own === "port" ? m.portPath : m.landPath) === null && m.letterbox ? (own === "port" ? "land" : "port") : own;
  const path = use === "port" ? m.portPath : m.landPath;
  const meta = (use === "port" ? m.portMeta : m.landMeta) as { mime?: string } | null;
  const kind = meta?.mime?.startsWith("video/") ? "video" : "image";
  const repeat = kind === "video" ? Math.max(1, m.repeatCount) : 1;
  const item: ManifestItemBase = { id: m.id, kind, path, webUrl: null, durationSec: m.durationSec, name: m.name, repeat, schedule: parseSchedule(m.schedule) };
  // ใช้ไฟล์อีกแนวจริง + เลือกวาดแบบหมุน/เต็มจอ → ส่งวิธีวาดไปหน้าเล่น
  if (use !== own && isCrossFit(m.crossFit) && m.crossFit !== "contain") item.fit = m.crossFit;
  return item;
}

/** URL เซ็นของจอประชาสัมพันธ์อายุ 26 ชม. (เกินรอบรีโหลด 03:00 + เผื่อ) — ไม่แตะ TTL กลางของ media.ts */
export const SIGNAGE_SIGN_TTL_SEC = 26 * 3600;
/** ETag เปลี่ยนทุก 30 นาที เพื่อให้จอได้ URL เซ็นสดอย่างน้อยครึ่งชั่วโมงครั้ง (ไม่งั้น 304 ค้าง URL เก่า) */
export const ETAG_BUCKET_MS = 30 * 60_000;

export function etagBucket(nowMs: number, bucketMs = ETAG_BUCKET_MS): number {
  return Math.floor(nowMs / bucketMs);
}

/** ETag = hash(เนื้อหาที่ไม่มี URL เซ็น + รายการ id สุดท้าย + bucket เวลา) — นิ่งภายใน bucket เดียวกัน */
export function computeManifestEtag(content: unknown, itemIds: number[], bucket: number): string {
  return createHash("sha256").update(JSON.stringify({ content, itemIds, bucket })).digest("hex").slice(0, 32);
}

/**
 * แปลผล createSignedUrls: "batch ล้ม" (error / exception / data null / จำนวนไม่ครบ) ต่างจาก "ไฟล์เดียวหาย" (signedUrl null รายตัว)
 * batch ล้ม → route ตอบ 503 · ไฟล์หาย → ตัดรายการนั้นทิ้งแล้วส่ง 200 (ไม่งั้นทุกจอที่เป็นปลายทางจะ 503 ไม่จบ)
 */
export function interpretSignResult(
  requested: string[],
  res: { data: { path?: string | null; signedUrl?: string | null }[] | null; error?: unknown } | null,
): { batchOk: boolean; urls: Record<string, string> } {
  if (!res || res.error || !Array.isArray(res.data) || res.data.length !== requested.length) return { batchOk: false, urls: {} };
  const urls: Record<string, string> = {};
  for (const d of res.data) if (d.signedUrl && d.path) urls[d.path] = d.signedUrl;
  return { batchOk: true, urls };
}

/** path ของไฟล์ (ไม่ใช่เว็บ) ที่เซ็นไม่สำเร็จ — ถ้ามี manifest นี้ห้ามส่ง (จะลบแคชของจอ) → route ตอบ 503 */
export function missingSignedPaths(
  items: { kind: string; path: string | null }[],
  signed: Record<string, string>,
  idleLogoPath: string | null = null,
): string[] {
  const out: string[] = [];
  for (const i of items) if (i.kind !== "web" && (!i.path || !signed[i.path])) out.push(i.path ?? "(ไม่มี path)");
  if (idleLogoPath && !signed[idleLogoPath]) out.push(idleLogoPath);
  return out;
}
