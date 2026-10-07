/**
 * ตรรกะของหน้ารายละเอียดเครื่อง (/agent-computers/[deviceId]) — รวม "ข้อที่ต้องจัดการกับเครื่องนี้" ไว้ที่เดียว
 * client-safe (ห้าม import prisma / server-only) · ผลตัดสินกฎของโดเมน (ค้างแพตช์, หมดการสนับสนุน) รับเข้ามาเป็นค่าสำเร็จ
 * เกณฑ์ RAM/แบตใช้ชุดเดียวกับการ์ด "สุขภาพฮาร์ดแวร์" ของหน้าภาพรวม (AgentHealthThresholds)
 */

export type DeviceTodoInput = {
  linked: boolean;
  edrInstalled: boolean;
  /** ชื่อ AV/EDR ที่ Windows Security Center เห็น (null = ไม่เห็นอะไรเลย) */
  securityCenterAvNames: string | null;
  osLabel: string | null;
  eos: boolean;
  osGenuine: boolean | null;
  officeGenuine: boolean | null;
  officeName: string | null;
  stalePatch: boolean;
  patchDays: number | null;
  blacklistedCount: number;
  agentVersion: string | null;
  currentAgentVersion: string;
  pendingReboot: boolean;
  /** วันตั้งแต่บูตล่าสุด · null = ไม่ทราบ */
  uptimeDays: number | null;
  ramMb: number | null;
  ramMinMb: number;
  batteryPresent: boolean;
  batteryHealth: number | null;
  batteryMinPercent: number;
  /** พาร์ทิชันที่ใช้ไปแล้วกี่ % */
  volumes: { driveLetter: string | null; usedPercent: number | null }[];
  disks: { model: string | null; healthStatus: string | null }[];
};

export type DeviceTodo = { key: string; tone: "crit" | "warn"; title: string; detail: string };

/** พาร์ทิชันใช้เกินนี้ถือว่าใกล้เต็ม — ค่าเดียวกับแถบแดงของพาร์ทิชันในหน้าเดิม */
export const VOLUME_FULL_PERCENT = 90;

const gbLabel = (mb: number) => `${Number.isInteger(mb / 1024) ? mb / 1024 : Math.round((mb / 1024) * 10) / 10} GB`;

/** ข้อที่ต้องจัดการกับเครื่องนี้ เรียงร้ายแรงก่อน และข้อที่ผ่าน (ใช้ทำบรรทัด "ผ่าน:") */
export function deviceTodo(d: DeviceTodoInput): { todo: DeviceTodo[]; passed: string[] } {
  const crit: DeviceTodo[] = [], warn: DeviceTodo[] = [], passed: string[] = [];
  const add = (list: DeviceTodo[], tone: "crit" | "warn", key: string, title: string, detail: string) => list.push({ key, tone, title, detail });

  if (!d.edrInstalled) {
    add(crit, "crit", "edr", "ไม่มี EDR ติดตั้ง", d.securityCenterAvNames
      ? `Windows เห็นเฉพาะ ${d.securityCenterAvNames} · ติดตั้ง EDR ให้เครื่องนี้ หรือเพิ่มชื่อในแท็บตั้งค่าถ้าตัวนี้คือ EDR ขององค์กร`
      : "ไม่พบโปรแกรมป้องกันที่ระบบรู้จัก · ติดตั้ง EDR ให้เครื่องนี้");
  } else passed.push("มี EDR");

  const notGenuine = [d.osGenuine === false && "Windows", d.officeGenuine === false && "Office"].filter(Boolean) as string[];
  if (notGenuine.length) {
    add(crit, "crit", "license", `${notGenuine.join(" และ ")} ไม่แท้`,
      `${d.officeGenuine === false && d.officeName ? `${d.officeName} · ` : ""}ตรวจคีย์และเปิดใช้งานให้ถูกต้อง`);
  } else if (d.osGenuine === true) passed.push(d.officeGenuine === true ? "Windows และ Office แท้" : "Windows แท้");

  if (d.blacklistedCount > 0) add(crit, "crit", "blacklist", `พบซอฟต์แวร์ต้องสงสัย ${d.blacklistedCount} โปรแกรม`, "ดูรายชื่อในแท็บซอฟต์แวร์ · ถอนโปรแกรม หรือแก้ Blacklist ถ้าเป็นของที่อนุญาต");
  else passed.push("ไม่พบซอฟต์แวร์ต้องสงสัย");

  for (const k of d.disks) {
    if (k.healthStatus === "Unhealthy") add(crit, "crit", `disk-${k.model}`, "ดิสก์รายงานว่าผิดปกติ", `${k.model ?? "ไม่ทราบรุ่น"} · สำรองข้อมูลและเปลี่ยนดิสก์`);
    else if (k.healthStatus === "Warning") add(warn, "warn", `disk-${k.model}`, "ดิสก์อยู่ในสถานะเฝ้าระวัง", `${k.model ?? "ไม่ทราบรุ่น"} · สำรองข้อมูลและเตรียมดิสก์สำรอง`);
  }

  if (d.stalePatch) add(warn, "warn", "patch", "ค้างแพตช์เกิน 60 วัน", `${d.patchDays != null ? `ไม่ได้อัปเดต ${d.patchDays.toLocaleString("en-US")} วัน · ` : ""}สั่ง Windows Update แล้วรอสแกนเต็มรอบถัดไป`);
  else if (d.patchDays != null) passed.push(`แพตช์ล่าสุด ${d.patchDays} วันก่อน`);

  if (d.eos) add(warn, "warn", "eos", "Windows หมดการสนับสนุน", `${d.osLabel ?? "รุ่นที่ใช้อยู่"} · วางแผนอัปเกรดหรือเปลี่ยนเครื่อง`);

  if (d.pendingReboot) add(warn, "warn", "reboot", "ค้างรีสตาร์ต", `${d.uptimeDays != null ? `เปิดเครื่องต่อเนื่อง ${d.uptimeDays} วัน ` : ""}มีอัปเดตรอรีสตาร์ต · แจ้งผู้ใช้ให้รีสตาร์ต`);

  for (const v of d.volumes) {
    if (v.usedPercent != null && v.usedPercent >= VOLUME_FULL_PERCENT) add(warn, "warn", `vol-${v.driveLetter}`, `ไดรฟ์ ${v.driveLetter ?? "?"} ใกล้เต็ม`, `ใช้ไปแล้ว ${v.usedPercent}% · ล้างไฟล์หรือเพิ่มพื้นที่`);
  }

  if (d.agentVersion != null && d.agentVersion !== d.currentAgentVersion) {
    add(warn, "warn", "agent", "Agent เวอร์ชันเก่า", `รุ่น ${d.agentVersion} (ล่าสุด ${d.currentAgentVersion}) · อัปเดตเองเมื่อออนไลน์ ถ้าเงียบนานต้องติดตั้งใหม่`);
  } else if (d.agentVersion != null) passed.push("Agent รุ่นล่าสุด");

  if (d.ramMb != null && d.ramMb < d.ramMinMb) add(warn, "warn", "ram", `RAM ต่ำกว่าเกณฑ์ ${gbLabel(d.ramMinMb)}`, `มี ${gbLabel(d.ramMb)} · ข้อมูลสำหรับตั้งงบเพิ่ม RAM หรือเปลี่ยนเครื่อง`);
  if (d.batteryPresent && d.batteryHealth != null && d.batteryHealth < d.batteryMinPercent) {
    add(warn, "warn", "battery", `สุขภาพแบตต่ำกว่าเกณฑ์ ${d.batteryMinPercent}%`, `เหลือ ${d.batteryHealth}% ของความจุที่ออกแบบไว้ · ข้อมูลสำหรับตั้งงบเปลี่ยนแบต`);
  }

  if (!d.linked) add(warn, "warn", "link", "ยังไม่ผูกกับทะเบียนอุปกรณ์", "ผูกแล้วสเปกในทะเบียนจะอัปเดตตามที่ Agent เห็น · ผูกได้จากการ์ดด้านบน");

  return { todo: [...crit, ...warn], passed };
}

/** เครื่องพิมพ์เสมือนที่มากับ Windows/โปรแกรม PDF — ไม่ใช่ของที่ต่ออยู่จริง พับไว้ท้ายรายการ */
export function isVirtualPeripheral(p: { kind: string; name: string | null; hardwareId: string | null }): boolean {
  if (p.kind !== "printer") return false;
  const port = (p.hardwareId ?? "").toUpperCase();
  const name = (p.name ?? "").toLowerCase();
  return /^(PORTPROMPT:|SHRFAX:|FOXIT_|NUL:|FILE:|XPSPORT:)/.test(port) || /print to pdf|xps document writer|onenote|^fax$|pdf.*printer|print to evernote/.test(name);
}
