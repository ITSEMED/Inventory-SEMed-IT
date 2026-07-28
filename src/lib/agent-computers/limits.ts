/**
 * ความยาวสูงสุดของแต่ละคอลัมน์ ต้องตรงกับ @db.VarChar(...) ใน prisma/schema.prisma
 *
 * ทำไมต้องมีไฟล์นี้: agent ส่งข้อความที่ผู้ผลิตฮาร์ดแวร์เป็นคนกำหนด (disk model, RAM DeviceLocator,
 * ชื่อโปรแกรมใน registry) — เราคุมความยาวไม่ได้เลย และเดาไม่ได้ด้วยว่ารุ่นไหนจะยาวแค่ไหน
 * ถ้าปล่อยให้ยาวเกินคอลัมน์ Postgres จะ error ทั้ง transaction → full scan ทั้งเครื่องพังเพราะ
 * disk ลูกเดียว (เจอจริงตอนทดสอบ: MediaType = "External hard disk media" 24 ตัว ชน VarChar(20))
 *
 * นโยบาย: ตัดให้พอดีคอลัมน์ ดีกว่าทิ้งทั้ง scan — ข้อมูลที่ถูกตัดปลายยังใช้ดูได้ แต่ scan ที่หายไปคือไม่รู้อะไรเลย
 */
export const AGENT_FIELD_LIMITS = {
  deviceUid: 100,
  hostname: 150,
  ipAddress: 64,
  osName: 150,
  osBuild: 50,
  osLicenseChannel: 50,
  osPartialKey: 29,
  cpuModel: 200,
  edrProductName: 150,
  agentVersion: 20,
  diskModel: 200,
  diskMediaType: 64,
  ramSlot: 64,
  ramManufacturer: 100,
  softwareName: 255,
  softwareVersion: 100,
  softwarePublisher: 150,
  softwareInstallDate: 20,
  flagDetail: 255,
} as const;

/** ตัดสตริงให้ไม่เกิน max (null/undefined/ค่าว่างคืน null) — ใช้กับทุกค่าที่มาจาก agent */
export function clamp(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length <= max ? s : s.slice(0, max);
}
