/**
 * ตรรกะของหน้าภาพรวม Agent (/agent-computers) — จัดกลุ่มและเรียงเครื่องสำหรับแต่ละการ์ด
 * client-safe (ห้าม import prisma / server-only) · กฎของโดเมน (ออนไลน์ ONLINE_THRESHOLD_MINUTES นาที, ค้างแพตช์ 60 วัน,
 * หมดการสนับสนุน, Agent เวอร์ชันเก่า) ตัดสินฝั่ง server ใน getAgentOverviewData แล้วส่งมาเป็นค่าในแถว
 * ไฟล์นี้แค่นับและเรียง ไม่ตัดสินกฎซ้ำ
 */
import type { ResolvedDeviceType } from "@/lib/agent-computers/device-type";

/** เดียวกับ OfflineTier ใน agent-computers-query.ts (ไฟล์นั้น import prisma จึงอ้างชนิดจากที่นี่แทน) */
export type SilenceTier = "online" | "offline_under_24h" | "offline_24_48h" | "offline_48_72h" | "offline_over_72h";

export type OverviewDevice = {
  id: number;
  hostname: string;
  ipAddress: string | null;
  tier: SilenceTier;
  /** นาทีตั้งแต่ heartbeat ล่าสุด · null = ไม่เคยรายงานตัว */
  silentMinutes: number | null;
  osName: string | null;
  osRelease: string | null;
  eos: boolean;
  osGenuine: boolean | null;
  officeGenuine: boolean | null;
  edrInstalled: boolean;
  stalePatch: boolean;
  patchDays: number | null;
  blacklistedCount: number;
  agentVersion: string | null;
  agentOutdated: boolean;
  /** ผูกกับเครื่องในทะเบียนอุปกรณ์แล้ว */
  linked: boolean;
  deviceType: ResolvedDeviceType;
  ramMb: number | null;
  batteryPresent: boolean;
  /** % สุขภาพแบต (ไม่ใช่ % ประจุ) · null = อ่านค่าไม่ได้ */
  batteryHealth: number | null;
  /** วันตั้งแต่สแกนเต็มล่าสุด · null = ไม่เคยสแกนเต็ม */
  scanDays: number | null;
};

export const SILENCE_TIERS: { key: SilenceTier; label: string; cell: string }[] = [
  { key: "online", label: "ออนไลน์", cell: "" },
  { key: "offline_under_24h", label: "เงียบไม่ถึง 24 ชม.", cell: "u24" },
  { key: "offline_24_48h", label: "เงียบ 24–48 ชม.", cell: "d2" },
  { key: "offline_48_72h", label: "เงียบ 48–72 ชม.", cell: "d3" },
  { key: "offline_over_72h", label: "เงียบเกิน 72 ชม.", cell: "d4" },
];

/** ช่วงเวลาที่เงียบ แบบสั้น: "12 นาที" · "3 ชม." · "21 วัน" */
export function formatSilence(minutes: number | null): string {
  if (minutes == null) return "ไม่เคยรายงานตัว";
  if (minutes < 60) return `${Math.max(1, minutes)} นาที`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} ชม.`;
  return `${Math.floor(minutes / 1440)} วัน`;
}

const reach = (d: OverviewDevice) => d.silentMinutes ?? Number.POSITIVE_INFINITY;

/** เครื่องที่ติดต่อได้ตอนนี้ขึ้นก่อน (ออนไลน์ → เพิ่งเงียบ → เงียบนาน) — ใช้กับรายชื่อ "ต้องจัดการ" */
export function byReachable(a: OverviewDevice, b: OverviewDevice): number {
  return reach(a) - reach(b) || a.hostname.localeCompare(b.hostname);
}

/** เงียบนานสุดขึ้นก่อน — ใช้กับรายชื่อของระดับความเงียบ */
export function bySilentLongest(a: OverviewDevice, b: OverviewDevice): number {
  return reach(b) - reach(a) || a.hostname.localeCompare(b.hostname);
}

export function groupByTier(devices: OverviewDevice[]): Record<SilenceTier, OverviewDevice[]> {
  const out: Record<SilenceTier, OverviewDevice[]> = {
    online: [], offline_under_24h: [], offline_24_48h: [], offline_48_72h: [], offline_over_72h: [],
  };
  for (const d of devices) out[d.tier].push(d);
  out.online.sort((a, b) => a.hostname.localeCompare(b.hostname));
  for (const t of SILENCE_TIERS) if (t.key !== "online") out[t.key].sort(bySilentLongest);
  return out;
}

export type CheckKey = "edr" | "license" | "patch" | "blacklist" | "agent";

export type OverviewCheck = {
  key: CheckKey;
  title: string;
  hint: string;
  /** สิ่งที่ต้องทำ */
  action: string;
  /** ชื่อที่ใช้ในบรรทัด "ไม่พบ" เมื่อไม่มีเครื่องเข้าข้อนี้ */
  clearLabel: string;
  hit: (d: OverviewDevice) => boolean;
  detail: (d: OverviewDevice) => string;
};

export function overviewChecks(currentAgentVersion: string): OverviewCheck[] {
  return [
    {
      key: "edr", title: "ไม่มี EDR ติดตั้ง", hint: "เครื่องที่ไม่พบโปรแกรมป้องกัน", action: "ติดตั้ง EDR ให้เครื่องเหล่านี้",
      clearLabel: "เครื่องที่ไม่มี EDR", hit: (d) => !d.edrInstalled, detail: () => "ไม่พบ EDR",
    },
    {
      key: "license", title: "Windows / Office ไม่แท้", hint: "สถานะลิขสิทธิ์ที่เครื่องรายงาน", action: "ตรวจคีย์และเปิดใช้งานให้ถูกต้อง",
      clearLabel: "Windows / Office ไม่แท้", hit: (d) => d.osGenuine === false || d.officeGenuine === false,
      detail: (d) => `${[d.osGenuine === false && "Windows", d.officeGenuine === false && "Office"].filter(Boolean).join(" และ ")} ไม่แท้`,
    },
    {
      key: "patch", title: "ค้างแพตช์เกิน 60 วัน", hint: "ไม่ได้ติดตั้ง Windows Update นาน", action: "สั่ง Windows Update แล้วรอสแกนเต็มรอบถัดไป",
      clearLabel: "เครื่องค้างแพตช์", hit: (d) => d.stalePatch,
      detail: (d) => (d.patchDays != null ? `ไม่ได้อัปเดต ${d.patchDays.toLocaleString("en-US")} วัน` : "ค้างแพตช์"),
    },
    {
      key: "blacklist", title: "พบซอฟต์แวร์ต้องสงสัย", hint: "ตรงกับคำใน Blacklist", action: "ถอนโปรแกรม หรือแก้รายการ Blacklist ถ้าเป็นของที่อนุญาต",
      clearLabel: "ซอฟต์แวร์ต้องสงสัย", hit: (d) => d.blacklistedCount > 0, detail: (d) => `พบ ${d.blacklistedCount} โปรแกรม`,
    },
    {
      key: "agent", title: "Agent เวอร์ชันเก่า", hint: `ยังไม่ใช่รุ่นล่าสุด ${currentAgentVersion}`,
      action: "เครื่องอัปเดตเองเมื่อออนไลน์ ถ้าเงียบนานต้องติดตั้งใหม่",
      clearLabel: "Agent เวอร์ชันเก่า", hit: (d) => d.agentOutdated, detail: (d) => `รุ่น ${d.agentVersion ?? "?"} → ${currentAgentVersion}`,
    },
  ];
}

export type CheckResult = OverviewCheck & { devices: OverviewDevice[] };

/** ข้อที่มีเครื่องเข้าข่าย เรียงจากมากไปน้อย (เท่ากันคงลำดับเดิม) และข้อที่ไม่พบ */
export function runChecks(devices: OverviewDevice[], currentAgentVersion: string): { open: CheckResult[]; clear: OverviewCheck[] } {
  const all = overviewChecks(currentAgentVersion).map((c) => ({ ...c, devices: devices.filter(c.hit).sort(byReachable) }));
  return {
    open: all.filter((c) => c.devices.length > 0).sort((a, b) => b.devices.length - a.devices.length),
    clear: all.filter((c) => c.devices.length === 0),
  };
}

export type OsGroup = { osName: string; devices: OverviewDevice[]; online: number; eos: number };

/** จัดกลุ่มตามชื่อ Windows ที่เครื่องรายงาน (ตัด "Microsoft " ที่ซ้ำทุกแถวออก) · เครื่องที่ยังไม่มีข้อมูล OS ไม่อยู่ในกลุ่มใด */
export function groupByOs(devices: OverviewDevice[]): { groups: OsGroup[]; unknown: number } {
  const map = new Map<string, OsGroup>();
  let unknown = 0;
  for (const d of devices) {
    if (!d.osName) { unknown++; continue; }
    const name = d.osName.replace(/^Microsoft\s+/i, "");
    const g = map.get(name) ?? { osName: name, devices: [], online: 0, eos: 0 };
    g.devices.push(d);
    if (d.tier === "online") g.online++;
    if (d.eos) g.eos++;
    map.set(name, g);
  }
  const groups = Array.from(map.values()).sort((a, b) => b.devices.length - a.devices.length || a.osName.localeCompare(b.osName));
  for (const g of groups) g.devices.sort(byReachable);
  return { groups, unknown };
}

export type BatteryView = {
  /** เครื่องที่รายงานว่ามีแบต */
  withBattery: number;
  /** อ่านค่าสุขภาพได้ (ตัวหารของผลที่รู้) */
  readable: OverviewDevice[];
  /** ต่ำกว่าเกณฑ์ แย่สุดขึ้นก่อน */
  failing: OverviewDevice[];
  /** มีแบตแต่อ่านค่าไม่ได้ — ไม่นับว่าเสื่อมและไม่นับว่าปกติ (Unreadable Battery Health ใน CONTEXT.md) */
  unreadable: number;
};

export function batteryView(devices: OverviewDevice[], minPercent: number): BatteryView {
  const withBattery = devices.filter((d) => d.batteryPresent);
  const readable = withBattery.filter((d) => d.batteryHealth != null);
  const failing = readable
    .filter((d) => (d.batteryHealth as number) < minPercent)
    .sort((a, b) => (a.batteryHealth as number) - (b.batteryHealth as number) || a.hostname.localeCompare(b.hostname));
  return { withBattery: withBattery.length, readable, failing, unreadable: withBattery.length - readable.length };
}

export type RamView = {
  /** กลุ่มตามขนาด RAM (MB) เรียงจากน้อยไปมาก */
  groups: { mb: number; count: number; below: boolean }[];
  /** ต่ำกว่าเกณฑ์ น้อยสุดขึ้นก่อน — นับทุกประเภทเครื่อง */
  failing: OverviewDevice[];
};

export function ramView(devices: OverviewDevice[], minMb: number): RamView {
  const counts = new Map<number, number>();
  for (const d of devices) if (d.ramMb != null) counts.set(d.ramMb, (counts.get(d.ramMb) ?? 0) + 1);
  const groups = Array.from(counts.entries()).sort((a, b) => a[0] - b[0]).map(([mb, count]) => ({ mb, count, below: mb < minMb }));
  const failing = devices
    .filter((d) => d.ramMb != null && d.ramMb < minMb)
    .sort((a, b) => (a.ramMb as number) - (b.ramMb as number) || a.hostname.localeCompare(b.hostname));
  return { groups, failing };
}

/** ข้อมูลฮาร์ดแวร์ที่เก่ากว่านี้ยัง **นับตามปกติ** แค่ติดป้ายบอกอายุข้อมูลในรายชื่อ — RAM/สุขภาพแบตเปลี่ยนช้ามาก
 *  การซ่อนเครื่องที่เงียบนานคือการซ่อนกลุ่มเสี่ยงที่สุดทิ้ง (ต่างจาก STALE_OFFLINE_DAYS ที่เป็นเกณฑ์แจ้งเตือน) */
export const HARDWARE_STALE_WARN_DAYS = 7;

/** ข้อความต่อท้ายบอกอายุข้อมูลฮาร์ดแวร์ ("" = ข้อมูลสดพอ) */
export function hardwareAgeNote(d: OverviewDevice): string {
  if (d.scanDays == null) return " · ยังไม่เคยสแกนเต็ม";
  return d.scanDays >= HARDWARE_STALE_WARN_DAYS ? ` · ข้อมูล ${d.scanDays} วันที่แล้ว` : "";
}
