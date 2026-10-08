/**
 * IPAM — ตรรกะล้วนของหน้า /network/ipam (ไม่มี prisma ไม่มี React) ใช้ทั้งฝั่ง server (จัดกลุ่มวง) และ client (สร้างผัง)
 *
 * วง = /24 ของสาขาหนึ่ง (ทุกสาขาใช้ 192.168.1.0/24 ซ้ำกันได้ จึงต้องแยกตามสาขาเสมอ ห้ามรวมด้วยเลข IP อย่างเดียว)
 * ข้อมูลสองชั้น: ทะเบียน (AssetNetworkDetail.ipAddress) และ Agent (AgentDevice.ipAddress ของเครื่องที่ผูกทะเบียนแล้ว
 * — จัดเข้าวงตามสาขาของอุปกรณ์ที่ผูก)
 */

/** address ที่แจกให้เครื่องได้ในวง /24: .2–.253 (.0 = หมายเลขวง · .255 = broadcast · .1/.254 กันไว้ให้ gateway) */
export const IPAM_FIRST_ASSIGNABLE = 2;
export const IPAM_LAST_ASSIGNABLE = 253;
export const IPAM_ASSIGNABLE = IPAM_LAST_ASSIGNABLE - IPAM_FIRST_ASSIGNABLE + 1;
/** เครื่องที่ Agent ไม่ได้รายงานเกินกี่วันจึงไม่นับว่าถือ IP อยู่ (สัญญาเช่า DHCP เก่าไม่ควรจองช่อง) */
export const IPAM_AGENT_FRESH_DAYS = 30;

const SYSTEM_OCTETS = new Set([0, 1, 254, 255]);

export type IpamState = "reg" | "agent" | "check" | "free" | "sys";

export interface IpamRegEntry {
  octet: number;
  /** id ภายในของ Asset — ใช้เทียบกับเครื่องที่ Agent ผูกไว้ */
  assetPk: number;
  assetId: string;
  label: string;
  kind: string;
  model: string;
  location: string;
  port: number | null;
  mac: string;
}

export interface IpamAgentEntry {
  octet: number;
  deviceId: number;
  assetPk: number;
  assetId: string;
  hostname: string;
  location: string;
  mac: string;
  dhcp: boolean | null;
  /** เวลาที่รายงานล่าสุด: ข้อความที่จัดรูปแล้วฝั่ง server (เวลาไทย) และ epoch ms ไว้เรียง */
  seenLabel: string;
  seenAt: number;
}

export interface IpamGap { label: string; href: string; count: number }

export interface IpamSubnet {
  key: string;
  siteId: number | null;
  siteName: string;
  /** สามชุดแรกของ IP เช่น "192.168.1" */
  subnet: string;
  reg: IpamRegEntry[];
  agent: IpamAgentEntry[];
  gaps: IpamGap[];
}

export interface IpamCell {
  octet: number;
  state: IpamState;
  regs: IpamRegEntry[];
  agents: IpamAgentEntry[];
}

export interface IpamModel {
  cells: IpamCell[];
  /** ช่วงที่ว่างติดกัน [เริ่ม, จบ] ภายใน .2–.253 */
  ranges: Array<[number, number]>;
  counts: Record<IpamState, number>;
  used: number;
  firstFree: number | null;
}

/** แยก IPv4 เป็นวง /24 กับเลขท้าย — คืน null เมื่อไม่ใช่ IPv4 ที่ถูกรูป */
export function parseIpv4(raw: string | null | undefined): { subnet: string; octet: number } | null {
  const parts = (raw ?? "").trim().split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n > 255)) return null;
  return { subnet: `${nums[0]}.${nums[1]}.${nums[2]}`, octet: nums[3] };
}

/**
 * สร้างผัง 256 ช่องของวง
 * - reg = อยู่ในทะเบียน · agent = Agent เห็นเครื่องที่ IP นี้แต่ทะเบียนไม่มี
 * - check = ทะเบียนซ้ำกันเอง หรือ Agent เห็นเครื่อง "อื่น" ที่ IP ที่ทะเบียนให้อีกเครื่อง
 *   (Agent เห็นเครื่องเดียวกับที่ทะเบียนระบุ = ตรงกัน นับเป็น reg)
 */
export function buildIpamModel(net: Pick<IpamSubnet, "reg" | "agent">, withAgent: boolean): IpamModel {
  const cells: IpamCell[] = Array.from({ length: 256 }, (_, octet) => ({
    octet, state: SYSTEM_OCTETS.has(octet) ? "sys" : "free", regs: [], agents: [],
  }));
  for (const r of net.reg) cells[r.octet]?.regs.push(r);
  if (withAgent) for (const a of net.agent) cells[a.octet]?.agents.push(a);

  for (const c of cells) {
    if (c.regs.length === 0 && c.agents.length === 0) continue;
    const stranger = c.agents.some((a) => !c.regs.some((r) => r.assetPk === a.assetPk));
    if (c.regs.length === 0) c.state = "agent";
    else c.state = c.regs.length > 1 || stranger ? "check" : "reg";
  }

  const ranges: Array<[number, number]> = [];
  for (let o = IPAM_FIRST_ASSIGNABLE; o <= IPAM_LAST_ASSIGNABLE; o++) {
    if (cells[o].state !== "free") continue;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === o - 1) last[1] = o;
    else ranges.push([o, o]);
  }
  const counts: Record<IpamState, number> = { reg: 0, agent: 0, check: 0, free: 0, sys: 0 };
  for (const c of cells) counts[c.state] += 1;
  return { cells, ranges, counts, used: IPAM_ASSIGNABLE - counts.free, firstFree: ranges[0]?.[0] ?? null };
}

/** จำนวน address ที่มีเครื่อง (reg/agent/check) ในช่วงเลขท้าย [from, to) — ใช้เป็นตัวเลขท้ายแถวของบล็อก /27 และ /28 */
export function usedInBlock(model: IpamModel, from: number, to: number): number {
  let n = 0;
  for (let o = from; o < to; o++) { const s = model.cells[o].state; if (s === "reg" || s === "agent" || s === "check") n += 1; }
  return n;
}

export function ipamPercent(used: number): number {
  return Math.round((used / IPAM_ASSIGNABLE) * 100);
}
