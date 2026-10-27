// ฟังก์ชัน pure ของหน้าเล่น /tv — แยกออกมาเพื่อเทสต์ได้ (ตัวหน้าเล่นเป็น client component ที่ผูกกับ DOM)
// ห้ามพึ่ง window/DOM ในไฟล์นี้

const TH_OFFSET_MS = 7 * 3600_000;
const DAY_MS = 86400_000;

/** `autoStart()` ของแอปคืนข้อความ เช่น "หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=มี" — เปิดเองตอนเสียบปลั๊กได้ถ้าอย่างใดอย่างหนึ่งเป็นจริง */
export function canAutoStart(text: string | null | undefined): boolean {
  if (!text) return false;
  return text.includes("หน้าแรกของทีวี=ใช่") || text.includes("สิทธิ์แสดงทับ=มี");
}

/** วันที่ (yyyy-mm-dd) ตามเวลาไทย — Asia/Bangkok ไม่มี DST จึงบวก 7 ชม. ตรง ๆ ได้ (ไม่พึ่ง Intl บนทีวีเก่า) */
export function thaiDayKey(now: Date): string {
  return new Date(now.getTime() + TH_OFFSET_MS).toISOString().slice(0, 10);
}

/** อีกกี่ ms ถึงตี 3 เวลาไทยรอบถัดไป (ใช้ตั้งรีโหลดตัวเองวันละครั้ง) */
export function msUntilNextReload(now: Date, hourTh = 3): number {
  const shifted = now.getTime() + TH_OFFSET_MS;
  let target = Math.floor(shifted / DAY_MS) * DAY_MS + hourTh * 3600_000;
  if (target <= shifted) target += DAY_MS;
  return target - shifted;
}

/** เวลา beat แรกของแต่ละวัน (เวลาไทย) เก็บ 3 วันล่าสุด — Task 8 ใช้ตัดสินว่าจอเปิดเองตอนเช้าหรือไม่ (needsBox) */
export type BootLog = Record<string, string>;
export function recordFirstBeat(log: BootLog | null | undefined, now: Date, keep = 3): BootLog {
  const next: BootLog = { ...(log ?? {}) };
  const day = thaiDayKey(now);
  if (!next[day]) next[day] = now.toISOString();
  const days = Object.keys(next).sort();
  for (const d of days.slice(0, Math.max(0, days.length - keep))) delete next[d];
  return next;
}

/** ลายเซ็นของรายการเล่น — ถ้าไม่เปลี่ยนไม่ต้องเริ่มเล่นใหม่ตอน manifest ใหม่มา (url เซ็นเปลี่ยนทุกครั้ง จึงไม่เอามาเทียบ) */
export function playlistSignature(items: { id: number; kind: string; path: string | null; url: string; durationSec: number | null; repeat?: number; schedule?: unknown; doc?: unknown }[]): string {
  return items.map((i) => `${i.id}:${i.kind}:${i.kind === "web" ? i.url : i.path ?? ""}:${i.durationSec ?? "-"}:${i.repeat ?? 1}:${i.schedule ? JSON.stringify(i.schedule) : ""}${i.doc ? `:${JSON.stringify(i.doc)}` : ""}`).join("|");
}

/** คลิปต้องเล่นต่ออีกกี่รอบหลังรอบแรก — manifest เก่าในเครื่องไม่มี repeat = เล่นรอบเดียว */
export function extraPlays(repeat: number | undefined): number {
  return Number.isInteger(repeat) && repeat! > 1 ? Math.min(repeat!, 10) - 1 : 0;
}

/**
 * คำสั่ง "รีโหลดจอ": รีโหลดเมื่อ manifest มีเวลาสั่งที่ต่างจากค่าที่จอจำไว้ (จำก่อนรีโหลด จึงไม่วน)
 * ไม่มีเวลาสั่ง = ไม่ทำอะไร
 */
export function shouldReload(reloadAt: string | null | undefined, remembered: string | null): boolean {
  return !!reloadAt && reloadAt !== remembered;
}

/** path ที่ควรเก็บในแคช (วิดีโอ/รูปที่มี path + รูปในสไลด์ข้อความ) */
export function cachePaths(items: { kind: string; path: string | null; assets?: Record<string, string> }[]): string[] {
  return Array.from(new Set(items.flatMap((i) => [...(i.kind !== "web" && i.path ? [i.path] : []), ...Object.keys(i.assets ?? {})])));
}

/** ระยะ backoff ของ WebSocket: 5s → 10s → … เพดาน 60s */
export function backoffMs(attempt: number): number {
  return Math.min(60_000, 5_000 * 2 ** Math.max(0, attempt));
}

/** รหัสผูกจออายุในเครื่อง 10 นาที นับจากตอนได้รับรหัส — ไม่เชื่อนาฬิกาของทีวี (อาจเพี้ยน) */
export const PAIR_LOCAL_TTL_MS = 10 * 60_000;
export function pairExpired(receivedAtMs: number, nowMs: number, ttlMs = PAIR_LOCAL_TTL_MS): boolean {
  return nowMs - receivedAtMs >= ttlMs;
}

/** รีโหลดตี 3: ต้องเช็กว่าเซิร์ฟเวอร์ตอบก่อน ไม่งั้นทีวีเบราว์เซอร์ค้างหน้า error — ไม่ OK → ลองใหม่ใน 10 นาที */
export const RELOAD_RETRY_MS = 10 * 60_000;
export function reloadDecision(probeOk: boolean): { reload: boolean; retryInMs: number | null } {
  return probeOk ? { reload: true, retryInMs: null } : { reload: false, retryInMs: RELOAD_RETRY_MS };
}

type SigItem = { id: number; kind: string; path: string | null; url: string; durationSec: number | null; repeat?: number; schedule?: unknown; doc?: unknown };
/**
 * ลายเซ็นของสิ่งที่จอต้องแสดง — เปลี่ยน = เริ่มรายการใหม่ · นับเฉพาะประกาศด่วนที่ "มีผลอยู่" (และเนื้อหาของมัน)
 * ประกาศที่ตั้งเวลาไว้ล่วงหน้าไม่นับ (ไม่งั้นทุกจอตัดคลิปทิ้งตอนมีคนตั้งเวลาประกาศพรุ่งนี้) — การเริ่ม/จบให้ scheduleTick จัดการ
 */
export function manifestSignature(items: SigItem[], overrideUrl: string | null, active: { id: number; content: SigItem } | null): string {
  return `${active ? `B:${active.id}:${playlistSignature([active.content])}|` : ""}${overrideUrl ? `O:${overrideUrl}|` : ""}${playlistSignature(items)}`;
}

/** สเกลของผืนสไลด์บนทีวี จากขนาดหน้าต่าง (จอตั้งหมุน 90° ด้วย CSS → กว้าง/สูงสลับ) — ไม่พึ่ง ResizeObserver (WebView เก่า) */
export function tvSlideScale(orientation: "land" | "port_right" | "port_left", innerW: number, innerH: number): number {
  const land = orientation === "land";
  const [w, h] = land ? [innerW, innerH] : [innerH, innerW];
  const [rw, rh] = land ? [1920, 1080] : [1080, 1920];
  return Math.max(0.01, Math.min(w / rw, h / rh));
}

/** ระยะเลื่อนให้ผืนสไลด์อยู่กลางจอ (จอที่สัดส่วนไม่ใช่ 16:9 / 9:16 เหลือแถบดำสองข้างเท่ากัน) */
export function tvSlideOffset(orientation: "land" | "port_right" | "port_left", innerW: number, innerH: number): { x: number; y: number } {
  const land = orientation === "land";
  const [w, h] = land ? [innerW, innerH] : [innerH, innerW];
  const [rw, rh] = land ? [1920, 1080] : [1080, 1920];
  const s = tvSlideScale(orientation, innerW, innerH);
  return { x: Math.round((w - rw * s) / 2), y: Math.round((h - rh * s) / 2) };
}
