import { isLocallyAdministered } from "./mac";
import type { ScanObservation } from "./payload";

/**
 * วางแผนว่าผลสแกน 1 วงจะเขียนอะไรลงตาราง ip_scan_hosts — ตัวตนของเครื่องคือ (VLAN, MAC) ส่วน IP เปลี่ยนได้
 * (Wi-Fi พนักงานแจก IP ด้วย DHCP ถ้ายึด IP เครื่องเดิมจะกลายเป็นหลายเครื่องทุกครั้งที่ IP เปลี่ยน)
 * · MAC เดิม IP ใหม่ → แก้ ip เก็บ prevIp/ipChangedAt
 * · IP เดิม MAC ใหม่ → แถวใหม่ (หน้าจอเลือกแถวที่เห็นล่าสุดเป็นเจ้าของ IP — match.ts)
 * · แถวที่ไม่เห็นรอบนี้ → missedScans + 1 (ทำใน SQL ทีเดียว) ยกเว้นรอบนี้เห็นเครื่องน้อยผิดปกติ (suspectLow)
 */

export type ExistingHost = {
  id: number;
  mac: string;
  ip: string | null;
  hostname: string | null;
  openPorts: number[];
  sources: string[];
  alive: boolean;
  missedScans: number;
};

export type HostCreate = {
  mac: string; ip: string; hostname: string | null; openPorts: number[]; sources: string[]; alive: boolean; isRandomMac: boolean;
};
export type HostChange = {
  id: number;
  data: { ip?: string; prevIp?: string | null; ipChangedAt?: Date; hostname?: string; openPorts?: number[]; sources?: string[]; alive?: boolean };
};

export type VlanPlan = { create: HostCreate[]; changed: HostChange[]; seenIds: number[]; suspectLow: boolean };

/** เห็นเครื่องไม่ถึง 30% ของรอบก่อน (วงที่เคยมี ≥10 เครื่อง) = เครื่องสแกนน่าจะหลุดเน็ตกลางรอบ ไม่ใช่เครื่องดับพร้อมกัน */
export const SUSPECT_LOW_RATIO = 0.3;
export const SUSPECT_LOW_MIN_PREV = 10;

const sameSet = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * prevSuspect = รอบก่อนก็ถูกข้ามด้วยเหตุนี้แล้ว — ข้ามได้ไม่เกิน 1 รอบติดกัน ไม่งั้นถ้าเครื่องหายไปจริงถาวร
 * (เลิกใช้พื้นที่ทั้งโซน) ตัวนับไม่ขยับเลยและเครื่องที่หายไปจะค้างว่า "ออนไลน์" ตลอดไป
 */
export function planVlanUpdate(existing: ExistingHost[], observed: ScanObservation[], now: Date, opts: { local: boolean; prevSuspect?: boolean }): VlanPlan {
  const byMac = new Map(existing.map((e) => [e.mac, e]));
  const prevOnline = existing.filter((e) => e.missedScans === 0).length;
  const suspectLow = !opts.prevSuspect && prevOnline >= SUSPECT_LOW_MIN_PREV && observed.length < prevOnline * SUSPECT_LOW_RATIO;

  const plan: VlanPlan = { create: [], changed: [], seenIds: [], suspectLow };
  for (const o of observed) {
    const cur = byMac.get(o.mac);
    if (!cur) {
      plan.create.push({ mac: o.mac, ip: o.ip, hostname: o.hostname, openPorts: o.ports, sources: o.sources, alive: o.alive, isRandomMac: isLocallyAdministered(o.mac) });
      continue;
    }
    plan.seenIds.push(cur.id);
    const data: HostChange["data"] = {};
    if (cur.ip !== o.ip) { data.ip = o.ip; data.prevIp = cur.ip; data.ipChangedAt = now; }
    // ชื่อเครื่องหาไม่ได้ทุกรอบ (DNS/DHCP) — รอบที่ไม่ได้ชื่อไม่ลบชื่อเดิม
    if (o.hostname && o.hostname !== cur.hostname) data.hostname = o.hostname;
    // วงที่ดึงจาก FortiGate ไม่มีข้อมูลพอร์ต — ไม่แตะค่าเดิม
    if (opts.local && !sameSet(cur.openPorts, o.ports)) data.openPorts = o.ports;
    if (!sameSet(cur.sources, o.sources)) data.sources = o.sources;
    if (cur.alive !== o.alive) data.alive = o.alive;
    if (Object.keys(data).length) plan.changed.push({ id: cur.id, data });
  }
  return plan;
}
