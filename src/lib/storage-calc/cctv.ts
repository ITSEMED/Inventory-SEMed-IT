/**
 * สูตรของเครื่องคำนวณพื้นที่เก็บภาพ CCTV (/tools/cctv-calculator) — pure ไม่แตะฐานข้อมูล
 *
 * ทำตาม Hikvision "Storage and Network Calculator" (tools.hikvision.com/calculatorTool ซึ่งเลิกให้บริการแล้ว)
 * ให้ได้ตัวเลขเดียวกับของเขา — ค่าที่ตรวจเทียบจริงอยู่ใน cctv.test.ts และ docs/superpowers/specs/2026-10-26-it-tools-wave1-design.md
 * หน่วยแบบเดียวกับ Hikvision: 1 Kbps = 1,000 บิต/วินาที · 1 TB = 10^12 ไบต์ · จำนวนวันปัดลง
 */

export const CCTV_CODECS = ["H.264", "H.264+", "H.265", "H.265+"] as const;
export type CctvCodec = (typeof CCTV_CODECS)[number];

export const CCTV_RESOLUTIONS = [
  { key: "12mp", label: "12MP", detail: "4000×3000" },
  { key: "8mp", label: "8MP / 4K", detail: "3840×2160" },
  { key: "6mp", label: "6MP", detail: "3072×2048" },
  { key: "5mp", label: "5MP", detail: "2560×1920" },
  { key: "4mp", label: "4MP", detail: "2560×1440" },
  { key: "3mp", label: "3MP", detail: "2048×1536" },
  { key: "2mp", label: "2MP / 1080P", detail: "1920×1080" },
  { key: "720p", label: "720P", detail: "1280×720" },
] as const;
export type CctvResolution = (typeof CCTV_RESOLUTIONS)[number]["key"];

/** ตัวเลือก fps ของระบบภาพ PAL ตาม Hikvision (ไทยใช้ PAL — ไม่ทำ NTSC) */
export const CCTV_FPS = [50, 25, 22, 20, 18, 16, 15, 12, 10, 8, 6, 5, 4, 3, 2, 1] as const;

/** fps ของแต่ละคอลัมน์ในตาราง bitrate — ระหว่างจุดเฉลี่ยแบบเส้นตรง (ตรวจแล้วที่ 22/18/12 fps) */
const ANCHOR_FPS = [25, 20, 15, 12.5, 10] as const;
type Row = readonly [number, number, number, number, number];

/**
 * bitrate แนะนำ (Kbps, สตรีมหลัก) ที่ 25/20/15/12.5/10 fps — คัดจากตารางของ Hikvision เฉพาะความละเอียดที่ใช้จริง
 * เป็นค่าประมาณ กล้องจริงใช้มากหรือน้อยกว่านี้ตามความเคลื่อนไหวในภาพ (หน้าเว็บมีข้อความกำกับ ห้ามเอาออก)
 */
export const CCTV_BITRATE_PRESETS: Record<CctvResolution, Record<CctvCodec, Row>> = {
  "12mp": { "H.264": [20480, 15360, 10240, 10240, 7680], "H.264+": [10240, 7680, 5120, 5120, 3840], "H.265": [10240, 7680, 5120, 5120, 3840], "H.265+": [5120, 3840, 2560, 2560, 2000] },
  "8mp": { "H.264": [16384, 12288, 8192, 8192, 6144], "H.264+": [8192, 6144, 4096, 4096, 3072], "H.265": [8192, 6144, 4096, 4096, 3072], "H.265+": [4096, 3072, 2048, 2048, 1856] },
  "6mp": { "H.264": [10240, 7680, 5120, 5120, 3840], "H.264+": [5120, 3840, 2560, 2560, 2000], "H.265": [5120, 3840, 2560, 2560, 1920], "H.265+": [2560, 2000, 1648, 1648, 1364] },
  "5mp": { "H.264": [9216, 6912, 4608, 4608, 3456], "H.264+": [4608, 3456, 2304, 2304, 1928], "H.265": [4608, 3456, 2304, 2304, 1728], "H.265+": [2304, 1928, 1544, 1544, 1250] },
  "4mp": { "H.264": [8192, 6144, 4096, 4096, 3072], "H.264+": [4096, 3072, 2048, 2048, 1856], "H.265": [4096, 3072, 2048, 2048, 1536], "H.265+": [2048, 1856, 1440, 1440, 1136] },
  "3mp": { "H.264": [6144, 4608, 3072, 3072, 2304], "H.264+": [3072, 2304, 1856, 1856, 1544], "H.265": [3072, 2304, 1536, 1536, 1152], "H.265+": [1856, 1544, 1136, 1136, 908] },
  "2mp": { "H.264": [4096, 3072, 2048, 2048, 1536], "H.264+": [2048, 1856, 1440, 1440, 1136], "H.265": [2048, 1536, 1024, 1024, 768], "H.265+": [1440, 1136, 832, 832, 648] },
  "720p": { "H.264": [2048, 1536, 1024, 1024, 768], "H.264+": [1440, 1136, 832, 832, 648], "H.265": [1024, 768, 512, 512, 384], "H.265+": [832, 648, 464, 464, 354] },
};

/** bitrate แนะนำ: ≥25 fps คูณตามสัดส่วน · ระหว่างจุดเฉลี่ยเส้นตรง · ≤10 fps ใช้ค่าที่ 10 fps */
export function presetKbps(resolution: CctvResolution, codec: CctvCodec, fps: number): number {
  const row = CCTV_BITRATE_PRESETS[resolution][codec];
  if (fps >= ANCHOR_FPS[0]) return Math.round((row[0] * fps) / ANCHOR_FPS[0]);
  for (let i = 0; i < ANCHOR_FPS.length - 1; i++) {
    const hi = ANCHOR_FPS[i];
    const lo = ANCHOR_FPS[i + 1];
    if (fps <= hi && fps >= lo) return Math.round(row[i + 1] + ((fps - lo) / (hi - lo)) * (row[i] - row[i + 1]));
  }
  return row[ANCHOR_FPS.length - 1];
}

export type CctvGroup = {
  name: string;
  channels: number;
  codec: CctvCodec;
  resolution: CctvResolution;
  fps: number;
  /** bitrate ต่อกล้องที่ใช้คำนวณจริง (ค่าแนะนำหรือค่าที่ผู้ใช้แก้) */
  kbps: number;
};

const SECONDS_PER_HOUR = 3600;
const BYTES_PER_TB = 1e12;

export function bytesPerDay(g: CctvGroup, hoursPerDay: number): number {
  return ((g.channels * g.kbps * 1000) / 8) * hoursPerDay * SECONDS_PER_HOUR;
}

export function cctvTotals(groups: readonly CctvGroup[], hoursPerDay: number) {
  return {
    channels: groups.reduce((a, g) => a + g.channels, 0),
    kbps: groups.reduce((a, g) => a + g.channels * g.kbps, 0),
    bytesPerDay: groups.reduce((a, g) => a + bytesPerDay(g, hoursPerDay), 0),
  };
}

/** ดิสก์ diskTb เก็บภาพย้อนหลังได้กี่วัน (ปัดลง) — ข้อมูลไม่พอคำนวณคืน null */
export function retentionDays(diskTb: number, groups: readonly CctvGroup[], hoursPerDay: number): number | null {
  const daily = cctvTotals(groups, hoursPerDay).bytesPerDay;
  if (!(diskTb > 0) || !(daily > 0)) return null;
  return Math.floor((diskTb * BYTES_PER_TB) / daily);
}

/** เก็บย้อนหลัง days วันต้องใช้พื้นที่กี่ TB */
export function requiredTb(days: number, groups: readonly CctvGroup[], hoursPerDay: number): number {
  return (cctvTotals(groups, hoursPerDay).bytesPerDay * days) / BYTES_PER_TB;
}

/** ขนาดขาเข้าของ NVR รุ่นทั่วไป (Mbps) */
export const NVR_INCOMING_MBPS = [40, 80, 160, 256, 320] as const;

/** รุ่นเล็กสุดที่รับขาเข้าได้พอ — เกินรุ่นใหญ่สุดคืน null (ต้องแบ่งไปหลาย NVR) */
export function nvrIncomingClass(mbps: number): number | null {
  return NVR_INCOMING_MBPS.find((c) => c >= mbps) ?? null;
}
