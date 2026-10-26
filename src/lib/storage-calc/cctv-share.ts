/**
 * ชุดค่าในเครื่องคำนวณ CCTV ↔ query string ของลิงก์ — pure (ใช้ทั้งฝั่ง server ตอนเปิดหน้า และ client ตอนคัดลอกลิงก์)
 * แบบเดียวกับ raid-share.ts: ลิงก์มีแต่ตัวเลขของการคำนวณ · ค่าที่อ่านไม่ออกหรือเกินช่วงถูกทิ้งทีละช่อง
 * กลุ่มกล้อง 1 กลุ่ม = พารามิเตอร์ g 1 ตัว: จำนวน~codec~ความละเอียด~fps~bitrate~ชื่อ
 * (bitrate "a" = ใช้ค่าแนะนำ คิดใหม่ตอนเปิด · ชื่ออยู่ท้ายสุด จึงมี "~" ในชื่อได้)
 */
import { CCTV_CODECS, CCTV_FPS, CCTV_RESOLUTIONS, presetKbps, type CctvGroup } from "./cctv";

export type CctvMode = "days" | "disk" | "bw";
export const CCTV_KEEP_UNITS = [1, 7, 30] as const;
export type CctvKeepUnit = (typeof CCTV_KEEP_UNITS)[number];
/** manual = ผู้ใช้แก้ bitrate เอง (ไม่ถูกเขียนทับเมื่อเปลี่ยน codec/ความละเอียด/fps จนกว่าจะกดคืนค่าแนะนำ) */
export type CctvGroupState = CctvGroup & { manual: boolean };

export type CctvShareState = {
  mode: CctvMode;
  diskTb: number;
  keep: number;
  keepUnit: CctvKeepUnit;
  hours: number;
  groups: CctvGroupState[];
};

const MODES: readonly CctvMode[] = ["days", "disk", "bw"];
export const MAX_CHANNELS = 256;
const MAX_KBPS = 100_000;
const MAX_DISK_TB = 10_000;
const MAX_KEEP = 3650;
const MAX_NAME = 60;

export function buildCctvShareQuery(s: CctvShareState): string {
  const q = new URLSearchParams();
  q.set("m", s.mode);
  q.set("disk", String(s.diskTb));
  q.set("keep", String(s.keep));
  q.set("ku", String(s.keepUnit));
  q.set("h", String(s.hours));
  for (const g of s.groups) {
    q.append("g", [g.channels, CCTV_CODECS.indexOf(g.codec), g.resolution, g.fps, g.manual ? g.kbps : "a", g.name.slice(0, MAX_NAME)].join("~"));
  }
  return q.toString();
}

function parseGroup(raw: string): CctvGroupState | null {
  const [ch, codecIdx, res, fps, kbps, ...name] = raw.split("~");
  const channels = Number(ch);
  const codec = CCTV_CODECS[Number(codecIdx)];
  const resolution = CCTV_RESOLUTIONS.find((r) => r.key === res)?.key;
  const f = Number(fps);
  if (!Number.isInteger(channels) || channels < 1 || channels > MAX_CHANNELS || !codec || !resolution) return null;
  if (!(CCTV_FPS as readonly number[]).includes(f)) return null;
  const manualKbps = Number(kbps);
  const manual = kbps !== "a" && Number.isFinite(manualKbps) && manualKbps > 0 && manualKbps <= MAX_KBPS;
  return { name: name.join("~").slice(0, MAX_NAME), channels, codec, resolution, fps: f, kbps: manual ? manualKbps : presetKbps(resolution, codec, f), manual };
}

export function parseCctvShareQuery(params: Record<string, string | string[] | undefined>): Partial<CctvShareState> {
  const get = (k: string) => {
    const v = params[k];
    return typeof v === "string" ? v : undefined;
  };
  const out: Partial<CctvShareState> = {};

  const m = get("m");
  if (MODES.includes(m as CctvMode)) out.mode = m as CctvMode;
  const disk = Number(get("disk"));
  if (Number.isFinite(disk) && disk > 0 && disk <= MAX_DISK_TB) out.diskTb = disk;
  const keep = Number(get("keep"));
  if (Number.isInteger(keep) && keep >= 1 && keep <= MAX_KEEP) out.keep = keep;
  const ku = Number(get("ku"));
  if ((CCTV_KEEP_UNITS as readonly number[]).includes(ku)) out.keepUnit = ku as CctvKeepUnit;
  const h = Number(get("h"));
  if (Number.isInteger(h) && h >= 1 && h <= 24) out.hours = h;

  const g = params.g;
  const raws = typeof g === "string" ? [g] : Array.isArray(g) ? g : [];
  const groups = raws.map(parseGroup).filter((x): x is CctvGroupState => x != null);
  if (groups.length > 0) out.groups = groups;
  return out;
}
