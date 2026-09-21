/**
 * "Resolved Device Type" — ประเภทเครื่องที่สรุปได้จาก 2 แหล่งที่ไม่สมบูรณ์ทั้งคู่ (ดู CONTEXT.md)
 *
 *  1. ทะเบียนอุปกรณ์ (`AssetComputerSpec.deviceType`) — คนยืนยันด้วยตาแล้ว และเป็นแหล่งเดียวที่
 *     แยก AIO / Mini PC ออกจาก PC ตั้งโต๊ะได้ แต่มีเฉพาะเครื่องที่ผูก Agent เข้าทะเบียนแล้ว
 *  2. `AgentDevice.chassisType` — มีเสมอทุกเครื่อง แต่ยุบทุกอย่างที่ไม่ใช่โน้ตบุ๊กเป็น
 *     Desktop/Other (เครื่อง AIO จริงในฝูงนี้รายงานมาเป็น "Other") จึงเป็นแค่ตัวสำรอง
 *
 * เครื่องที่สรุปไม่ได้ตกเป็น "unknown" ตรงๆ **ห้ามเดาเป็น PC** — เลขในถังนี้คือสัญญาณว่ายังไม่มี
 * ใครผูกเครื่องนั้นเข้าทะเบียน ถ้ากลบไว้ในถัง PC ช่องโหว่การผูกทะเบียนจะหายไปจากสายตาถาวร
 *
 * client-safe (ไม่ import prisma / server-only) — ป้ายชื่อใช้ร่วมกับ component ฝั่ง client ได้
 */

export type ResolvedDeviceType = "PC" | "Notebook" | "AIO" | "Mini PC" | "SERVER" | "unknown";

/** ลำดับที่ใช้แสดงผลเสมอ (ไม่เรียงตามจำนวน) — "ไม่ระบุ" อยู่ท้ายสุดตลอด */
export const RESOLVED_DEVICE_TYPE_ORDER: ResolvedDeviceType[] = ["Notebook", "PC", "AIO", "Mini PC", "SERVER", "unknown"];

export const RESOLVED_DEVICE_TYPE_LABEL: Record<ResolvedDeviceType, string> = {
  Notebook: "โน้ตบุ๊ก",
  PC: "PC",
  AIO: "AIO",
  "Mini PC": "Mini PC",
  SERVER: "เซิร์ฟเวอร์",
  unknown: "ไม่ระบุ",
};

/** ค่าที่ทะเบียนใช้จริง (ดู CLAUDE.md § Device Types) — เทียบแบบไม่สนตัวพิมพ์/ช่องว่าง */
const REGISTRY_ALIASES: Record<string, ResolvedDeviceType> = {
  pc: "PC",
  notebook: "Notebook",
  aio: "AIO",
  minipc: "Mini PC",
  server: "SERVER",
};

/** chassisType ที่ Agent ส่งมา (ดู Get-ChassisType ใน agent-script-template.ts) — "Other"/"Tablet"
 *  จงใจไม่ map เป็นอะไรเลย เพราะ "Other" คือถังรวมที่ AIO/Mini PC ตกลงไปปนกับของจริงที่ไม่รู้จัก */
const CHASSIS_ALIASES: Record<string, ResolvedDeviceType> = {
  laptop: "Notebook",
  desktop: "PC",
  server: "SERVER",
};

function normalize(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
}

/** ทะเบียนก่อนเสมอ → chassis ของ Agent → unknown */
export function resolveDeviceType(registryDeviceType: string | null | undefined, chassisType: string | null | undefined): ResolvedDeviceType {
  return REGISTRY_ALIASES[normalize(registryDeviceType)] ?? CHASSIS_ALIASES[normalize(chassisType)] ?? "unknown";
}

/** นับแยกถัง แล้วคืนเฉพาะถังที่มีของจริง เรียงตาม RESOLVED_DEVICE_TYPE_ORDER */
export function countByDeviceType(types: ResolvedDeviceType[]): { type: ResolvedDeviceType; label: string; count: number }[] {
  const counts = new Map<ResolvedDeviceType, number>();
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1);
  return RESOLVED_DEVICE_TYPE_ORDER.filter((t) => (counts.get(t) ?? 0) > 0).map((t) => ({
    type: t,
    label: RESOLVED_DEVICE_TYPE_LABEL[t],
    count: counts.get(t) ?? 0,
  }));
}
