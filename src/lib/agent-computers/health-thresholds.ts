/**
 * เกณฑ์ "สุขภาพฮาร์ดแวร์" ของฝูงเครื่อง Agent — ใช้ตัดสินว่าเครื่องไหนขึ้นการ์ดบนหน้าภาพรวม
 * (`/agent-computers`) เท่านั้น **ไม่เขียนอะไรกลับลงฐานข้อมูล ไม่ติ๊ก checklist ให้ใคร**
 *
 * คนละเรื่องกับเกณฑ์ของ PM Auto-Check (`src/lib/pm-auto-check.ts`) ที่ตัดสินว่ารายการในใบ PM จะ
 * ติ๊กตัวเองไหม — อันนั้นแตะข้อมูลจริง เลยต้องแยกเกณฑ์ตาม deviceType และระวังข้อมูลเก่า ส่วนอันนี้
 * แค่นับให้คนอ่าน จึงเป็นค่าเดียวทั้งฝูง ไม่มีการแยกตามประเภทเครื่อง
 *
 * ไฟล์นี้ต้อง client-safe (ห้าม import prisma / server-only) เพราะการ์ดหน้าตั้งค่าเป็น client
 * component ที่ต้องใช้ default + ขอบเขตค่าชุดเดียวกับฝั่ง server
 */

/** คีย์ใน AppSetting (JSON ก้อนเดียว) — ไม่มี migration ไม่มีตารางใหม่ */
export const AGENT_HEALTH_THRESHOLDS_KEY = "agent_health_thresholds";

export type AgentHealthThresholds = {
  /** สุขภาพแบตต่ำกว่าค่านี้ (%) = ขึ้นการ์ด "แบตเตอรี่เสื่อม" */
  batteryHealthMinPercent: number;
  /** RAM รวมต่ำกว่าค่านี้ (MB) = ขึ้นการ์ด "RAM น้อยกว่าเกณฑ์" */
  ramMinMb: number;
};

/**
 * 70% = เส้นที่ผู้ผลิตโน้ตบุ๊กส่วนใหญ่ถือว่าแบต "เสื่อมผิดปกติ" ภายในระยะประกัน (ตกลงกับผู้ใช้
 * 2569-09-21) · 8 GB = พื้นขั้นต่ำที่ Windows 11 + Office + เบราว์เซอร์หลายแท็บยังทำงานไหว
 */
export const DEFAULT_AGENT_HEALTH_THRESHOLDS: AgentHealthThresholds = {
  batteryHealthMinPercent: 70,
  ramMinMb: 8192,
};

/** ขอบเขตที่ยอมรับ — กันค่าพิมพ์ผิดที่ทำให้การ์ดนับทั้งฝูงหรือไม่นับใครเลย */
export const AGENT_HEALTH_LIMITS = {
  batteryHealthMinPercent: { min: 1, max: 100 },
  /** เก็บเป็น MB แต่หน้าตั้งค่าให้กรอกเป็น GB (1-256 GB) */
  ramMinGb: { min: 1, max: 256 },
} as const;

/** parse ค่าจาก AppSetting อย่างปลอดภัย — พัง/ว่าง/นอกขอบเขต → ใช้ค่าเริ่มต้นเฉพาะช่องนั้น
 *  (เหมือน parseUsefulLifeConfig/parsePmAutoCheckConfig — ค่าเสียต้องไม่ทำให้ทั้งหน้าพัง) */
export function parseAgentHealthThresholds(raw: string | null): AgentHealthThresholds {
  const out = { ...DEFAULT_AGENT_HEALTH_THRESHOLDS };
  if (!raw) return out;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return out;
    const pct = Math.floor(Number(obj.batteryHealthMinPercent));
    if (Number.isFinite(pct) && pct >= AGENT_HEALTH_LIMITS.batteryHealthMinPercent.min && pct <= AGENT_HEALTH_LIMITS.batteryHealthMinPercent.max) {
      out.batteryHealthMinPercent = pct;
    }
    const mb = Math.floor(Number(obj.ramMinMb));
    if (Number.isFinite(mb) && mb >= AGENT_HEALTH_LIMITS.ramMinGb.min * 1024 && mb <= AGENT_HEALTH_LIMITS.ramMinGb.max * 1024) {
      out.ramMinMb = mb;
    }
    return out;
  } catch {
    return out;
  }
}

/** MB → ข้อความ GB สั้นๆ (8192 → "8 GB", 6144 → "6 GB", 1536 → "1.5 GB") — ใช้ทั้ง 2 ฝั่ง */
export function formatMbAsGb(mb: number): string {
  const gb = mb / 1024;
  return `${Number.isInteger(gb) ? gb : Math.round(gb * 10) / 10} GB`;
}
