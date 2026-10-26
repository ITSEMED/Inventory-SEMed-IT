/**
 * วง VLAN ที่หน้าสแกน IP (/tools/ip-scanner) ดูแล — แหล่งเดียวทั้งฝั่ง server และสคริปต์ Agent
 * (agent-script-template.ts ฝังรายการนี้เป็น JSON ลงสคริปต์ — แก้ที่นี่แล้วต้องเพิ่ม AGENT_CURRENT_VERSION
 * ให้เครื่องสแกนโหลดสคริปต์ใหม่)
 *
 * ทุกวงเป็น /24 (ผู้ใช้ยืนยัน 2569-10-26) จึงเก็บแค่ 3 octet แรก แบบเดียวกับ IPAM (ipam.pure.ts)
 * source: "local" = เครื่องสแกน (PC-50-01 ต่อสายอยู่ VLAN 1 วงเดียว) ping/ARP เอง ·
 *         "fortigate" = เครื่องสแกนเข้าไม่ถึง ดึงตาราง ARP + DHCP lease จาก FortiGate แทน (ไม่รู้พอร์ตที่เปิด)
 */
export type ScanVlan = {
  id: number;
  prefix: string;
  label: string;
  source: "local" | "fortigate";
  /** วงแขก — ไม่เทียบทะเบียน (ไม่มีทรัพย์สินอยู่วงนี้) เก็บ 90 วันตาม พ.ร.บ.คอมพิวเตอร์ ม.26 */
  guest: boolean;
};

export const SCAN_VLANS: readonly ScanVlan[] = [
  { id: 1, prefix: "192.168.1", label: "พนักงาน", source: "local", guest: false },
  { id: 20, prefix: "192.168.20", label: "Wi-Fi แขก", source: "fortigate", guest: true },
  { id: 100, prefix: "192.168.100", label: "IP Phone", source: "fortigate", guest: false },
];

export const SCAN_VLAN_IDS = SCAN_VLANS.map((v) => v.id);

/** พอร์ตที่เครื่องสแกนลองเชื่อมต่อ (เฉพาะวง local) — ผู้ใช้เลือกชุดที่ "ยังปลอดภัยต่อองค์กร" 2569-10-26 */
export const SCAN_PORTS = [22, 80, 443, 445, 3389, 554, 9100] as const;
export const SCAN_PORT_NAMES: Record<(typeof SCAN_PORTS)[number], string> = { 22: "SSH", 80: "HTTP", 443: "HTTPS", 445: "SMB", 3389: "RDP", 554: "RTSP", 9100: "พิมพ์" };

/**
 * ตารางสแกนอัตโนมัติ (เวลาไทย) — สคริปต์ Agent ลงงานตั้งเวลาตามนี้ (agent-script-template.ts) และหน้าเว็บใช้คิดว่าข้อมูลสดไหม (match.ts)
 * days: 1=จันทร์ … 6=เสาร์ · สแกนทุก everyHours ชั่วโมงตั้งแต่ startHour ถึง endHour
 */
export const SCAN_SCHEDULE = { days: [1, 2, 3, 4, 5, 6], startHour: 8, endHour: 18, everyHours: 1 } as const;
export const SCAN_SCHEDULE_LABEL = `ทุก ${SCAN_SCHEDULE.everyHours} ชม. จ.–ส. ${String(SCAN_SCHEDULE.startHour).padStart(2, "0")}:00–${SCAN_SCHEDULE.endHour}:00`;

/** คำสั่ง "สแกนตอนนี้" ที่รอเครื่องรับ หรือส่งให้เครื่องแล้วแต่ผลไม่มา เกินเวลานี้ = หมดอายุ ให้กดใหม่ได้ */
export const SCAN_DISPATCH_TIMEOUT_MS = 10 * 60_000;

/** วงที่เครื่องสแกนต่อสายอยู่ (สแกนเอง) */
export const LOCAL_SCAN_VLAN = SCAN_VLANS.find((v) => v.source === "local")!;

/** "a.b.c.d" ที่ถูกรูปแบบ (ไม่มีศูนย์นำหน้า) → คืนค่าเดิม · ผิดรูป → null */
export function parseIpv4(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  for (const part of m.slice(1)) {
    if ((part.length > 1 && part.startsWith("0")) || Number(part) > 255) return null;
  }
  return s;
}

/** VLAN ของ IP (เทียบ 3 octet แรก) ในชุดวงที่ให้มา (ไม่ส่ง = วงของโรงพยาบาล) — ไม่อยู่ในวงที่ดูแล หรือเป็น .0/.255 → null */
export function vlanOfIp(raw: unknown, nets: readonly ScanVlan[] = SCAN_VLANS): number | null {
  const ip = parseIpv4(raw);
  if (!ip) return null;
  const cut = ip.lastIndexOf(".");
  const last = Number(ip.slice(cut + 1));
  if (last === 0 || last === 255) return null;
  return nets.find((v) => v.prefix === ip.slice(0, cut))?.id ?? null;
}

// ── หลายสาขา (2569-10-26) ──
// SCAN_VLANS ข้างบนคือวงของโรงพยาบาล (สาขา HOSPITAL) · คลินิกสาขา/โรงเรียนเป็นวงเดียวต่อสาขา (ผู้ใช้ยืนยัน)
// เครื่องสแกนของสาขาจำ 3 octet แรกของวงไว้ที่ AgentDevice.scanPrefix ตอนถูกตั้งเป็นเครื่องสแกน (จาก IP ของเครื่องเอง)
// เลขวงของสาขา = BRANCH_NET_BASE + Site.id — คงที่แม้เปลี่ยนเครื่องสแกน ประวัติใน ip_scan_hosts จึงไม่ขาด
// สาขาไม่ดึงข้อมูลจากเราเตอร์ (ผู้ใช้ตกลง) — สแกนเองอย่างเดียว พอร์ตชุดเดียวกับโรงพยาบาล

export const BRANCH_NET_BASE = 1000;
export const HOSPITAL_SITE_CODE = "HOSPITAL";

export function branchNet(siteId: number, prefix: string): ScanVlan {
  return { id: BRANCH_NET_BASE + siteId, prefix, label: "วงสาขา", source: "local", guest: false };
}

/** วงที่เครื่องสแกนเครื่องหนึ่งดูแล — มี scanPrefix = เครื่องของสาขา · ไม่มี = เครื่องของโรงพยาบาล (3 วงเดิม) */
export function netsForScanner(scanPrefix: string | null | undefined, siteId: number | null | undefined): ScanVlan[] {
  return scanPrefix && siteId != null ? [branchNet(siteId, scanPrefix)] : [...SCAN_VLANS];
}

/** 3 octet แรกของ IP (วง /24) — ผิดรูป → null */
export function prefixOfIp(raw: unknown): string | null {
  const ip = parseIpv4(raw);
  return ip ? ip.slice(0, ip.lastIndexOf(".")) : null;
}

/** ใช้เรียง IP ตามตัวเลขจริง (ไม่ใช่ตามตัวอักษรที่ 192.168.1.10 มาก่อน .2) */
export function ipToInt(ip: string): number {
  return ip.split(".").reduce((n, p) => n * 256 + Number(p), 0);
}
