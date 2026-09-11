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
  osRelease: 20,
  osLicenseChannel: 50,
  osPartialKey: 29,
  officeName: 150,
  officeChannel: 50,
  officePartialKey: 29,
  lastPatchKb: 20,
  manufacturer: 150,
  model: 150,
  serialNo: 150,
  baseboard: 150,
  baseboardSerial: 150,
  mainboardManufacturer: 150,
  biosVersion: 150,
  biosManufacturer: 150,
  chassisSerial: 150,
  cpuModel: 200,
  cpuSocket: 64,
  gpuName: 200,
  gpuBrand: 50,
  chassisType: 30,
  batteryChemistry: 50,
  batteryStatus: 20,
  macAddress: 20,
  tpmVersion: 30,
  bitlockerStatus: 30,
  loggedOnUser: 150,
  domain: 150,
  securityCenterAvNames: 255,
  diskPartitionStyle: 10,
  gpuDriverVersion: 50,
  gpuVideoProcessor: 150,
  networkAdapterName: 200,
  networkAdapterType: 20,
  peripheralName: 200,
  peripheralHardwareId: 200,
  monitorManufacturer: 100,
  monitorModel: 100,
  monitorSerialNo: 100,
  localAdminName: 150,
  localAdminSource: 30,
  autostartName: 150,
  autostartCommand: 500,
  autostartLocation: 100,
  edrProductName: 150,
  agentVersion: 20,
  diskModel: 200,
  diskSerialNo: 150,
  diskMediaType: 64,
  diskInterfaceType: 20,
  diskFirmware: 100,
  diskHealthStatus: 20,
  ramSlot: 64,
  ramManufacturer: 100,
  ramPartNumber: 100,
  ramSerialNo: 100,
  volumeDriveLetter: 4,
  volumeFileSystem: 20,
  patchKb: 20,
  patchDescription: 100,
  softwareName: 255,
  softwareVersion: 100,
  softwarePublisher: 150,
  softwareInstallDate: 20,
  flagDetail: 255,
  changeField: 50,
  changeValue: 255,
  changeDetail: 255,
} as const;

/** ตัดสตริงให้ไม่เกิน max (null/undefined/ค่าว่างคืน null) — ใช้กับทุกค่าที่มาจาก agent */
export function clamp(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.length <= max ? s : s.slice(0, max);
}

/**
 * เพดานจำนวนแถวของแต่ละ array ที่ full-scan ส่งมา — เผื่อ credential รั่วแล้วมีคนยิง payload
 * ขนาดใหญ่ผิดปกติเข้ามา (DoS/ยัดข้อมูลจนตาราง bloat) เพดานตั้งกว้างมาก ไม่ใช่ validation จริงจัง
 * เครื่องจริงไม่มีทางมี disk/RAM/software เกินนี้ — แค่กันกรณีผิดปกติสุดโต่งเท่านั้น
 */
export const AGENT_ARRAY_LIMITS = {
  disks: 32,
  ramModules: 32,
  volumes: 32,
  networkAdapters: 32,
  peripherals: 100,
  patches: 500,
  software: 3000,
  gpus: 8,
  monitors: 8,
  localAdmins: 100,
  autostarts: 500,
} as const;
