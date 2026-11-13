/**
 * IPAM — ตรรกะล้วนของหน้า /network/ipam (ไม่มี prisma ไม่มี React) ใช้ทั้งฝั่ง server (จัดกลุ่มวง, ตรวจค่าที่กรอก) และ client (สร้างผัง)
 *
 * วง = /24 ของสาขาหนึ่ง (หลายสาขาใช้ 192.168.1.0/24 ซ้ำกันได้ จึงต้องแยกตามสาขาเสมอ ห้ามรวมด้วยเลข IP อย่างเดียว)
 * วงของสาขามาจาก 2 ทาง: ตั้งเองในตาราง ipam_networks (มี Gateway/ช่วง DHCP) และวงที่ทะเบียนมี IP อยู่แต่ยังไม่ได้ตั้ง
 * ข้อมูล 4 ชั้น:
 *   "เจ้าของ" IP — ทะเบียน (AssetNetworkDetail.ipAddress) · กรอกเอง (ipam_reservations — ไม่ต้องมีเครื่องในทะเบียน)
 *   "สิ่งที่เห็นจริง" — Agent (AgentDevice ที่ผูกทะเบียนแล้ว) · สแกน (ip_scan_hosts ภายใน IPAM_SCAN_FRESH_DAYS)
 * ชั้นที่เห็นจริงเข้าได้เฉพาะวงที่สาขานั้นมี — IP นอกวง (โน้ตบุ๊กที่เอาไปใช้ข้างนอก) ไม่สร้างวงใหม่ (ipam-data.ts เก็บไว้ใน outside)
 */

/** เครื่องที่ Agent ไม่ได้รายงานเกินกี่วันจึงไม่นับว่าถือ IP อยู่ (สัญญาเช่า DHCP เก่าไม่ควรจองช่อง) */
export const IPAM_AGENT_FRESH_DAYS = 30;
/** เครื่องที่การสแกนไม่เห็นเกินกี่วันจึงนับว่า IP ว่าง (ผู้ใช้ตกลง 2569-11-13) */
export const IPAM_SCAN_FRESH_DAYS = 7;
export const IPAM_DEFAULT_GATEWAY = 1;
export const IPAM_PURPOSE_MAX = 200;

export type IpamState = "reg" | "res" | "agent" | "scan" | "check" | "free" | "pool" | "sys";
/** ลำดับแสดงผลของสถานะ (แถบกรอง ตาราง) */
export const IPAM_STATE_ORDER: IpamState[] = ["reg", "res", "agent", "scan", "check", "free", "pool", "sys"];
/** สถานะที่นับว่า "ใช้แล้ว" */
export const IPAM_USED_STATES: ReadonlySet<IpamState> = new Set<IpamState>(["reg", "res", "agent", "scan", "check"]);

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

export interface IpamResEntry {
  id: number;
  octet: number;
  purpose: string;
  mac: string;
  location: string;
  note: string;
  createdBy: string;
  /** วันที่กรอก จัดรูปแล้วฝั่ง server (เวลาไทย) */
  createdLabel: string;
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

export interface IpamScanEntry {
  octet: number;
  hostname: string;
  mac: string;
  vendor: string;
  ports: number[];
  /** ชื่อ "รู้จักแล้ว" ที่ตั้งจากหน้าสแกน IP */
  label: string;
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
  /** id ใน ipam_networks — null = วงที่ทะเบียนมี IP แต่ยังไม่ได้ตั้ง */
  networkId: number | null;
  name: string;
  vlan: number | null;
  gateway: number;
  dhcp: [number, number] | null;
  note: string;
  reg: IpamRegEntry[];
  res: IpamResEntry[];
  agent: IpamAgentEntry[];
  scan: IpamScanEntry[];
  gaps: IpamGap[];
}

/** เครื่องที่ Agent เห็นนอกวงทุกวงของสาขา — มักเป็นโน้ตบุ๊กที่ใช้นอกสถานที่ */
export interface IpamOutsideEntry { ip: string; deviceId: number; hostname: string; assetId: string; location: string; seenLabel: string }

export interface IpamSiteRef { id: number; name: string }

export interface IpamPageData {
  sites: IpamSiteRef[];
  subnets: IpamSubnet[];
  outside: Record<number, IpamOutsideEntry[]>;
}

export interface IpamCell {
  octet: number;
  state: IpamState;
  regs: IpamRegEntry[];
  res: IpamResEntry | null;
  agents: IpamAgentEntry[];
  scan: IpamScanEntry | null;
}

export interface IpamModel {
  cells: IpamCell[];
  /** ช่วงที่ว่างติดกัน [เริ่ม, จบ] ภายใน .1–.254 (ไม่รวม Gateway และช่วง DHCP) */
  ranges: Array<[number, number]>;
  counts: Record<IpamState, number>;
  used: number;
  /** จำนวน address ที่แจกให้เครื่องได้ = .1–.254 ไม่รวม Gateway */
  capacity: number;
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

/** วงที่ผู้ใช้พิมพ์ ("192.168.5", "192.168.5.0", "192.168.5.0/24") → "192.168.5" · ผิดรูป → null */
export function parsePrefix(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim().replace(/\/24$/, "").replace(/\.0$/, "");
  const parts = s.split(".");
  if (parts.length !== 3 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255 || (p.length > 1 && p.startsWith("0")))) return null;
  return parts.map(Number).join(".");
}

/** MAC → "AA:BB:CC:DD:EE:FF" (รับ - : . หรือไม่มีตัวคั่น) · ว่าง → "" · ผิดรูป → null */
export function normalizeIpamMac(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return "";
  const hex = s.replace(/[\s:.-]/g, "");
  if (!/^[0-9a-fA-F]{12}$/.test(hex)) return null;
  return hex.toUpperCase().match(/.{2}/g)!.join(":");
}

/** เลขท้ายที่แจกได้ (1–254) */
export function isHostOctet(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 254;
}

/**
 * สร้างผัง 256 ช่องของวง
 * - เจ้าของ: reg (ทะเบียน) · res (กรอกเอง) — สิ่งที่เห็นจริง: agent · scan
 * - check = เจ้าของซ้ำกัน (ทะเบียนสองเครื่อง / ทะเบียน + กรอกเอง) · Agent เห็นเครื่อง "อื่น" ที่ IP ของเจ้าของ
 *   · MAC ที่กรอกเองไม่ตรงกับที่สแกนเห็น
 * - สแกนเห็นเครื่องที่ IP ของเจ้าของ = ยืนยันว่าใช้อยู่ ไม่ใช่ข้อผิดพลาด (การเทียบ MAC กับทะเบียนอยู่ที่หน้าสแกน IP)
 * - sys = .0 / .255 / Gateway ที่ไม่มีใครเป็นเจ้าของ · pool = ช่องว่างในช่วง DHCP (ไม่นับเป็นว่าง)
 */
export function buildIpamModel(
  net: Pick<IpamSubnet, "reg" | "res" | "agent" | "scan" | "gateway" | "dhcp">,
  layers: { agent: boolean; scan: boolean },
): IpamModel {
  const sys = new Set([0, 255, net.gateway]);
  const cells: IpamCell[] = Array.from({ length: 256 }, (_, octet) => ({ octet, state: "free", regs: [], res: null, agents: [], scan: null }));
  for (const r of net.reg) cells[r.octet]?.regs.push(r);
  for (const r of net.res) if (cells[r.octet]) cells[r.octet].res = r;
  if (layers.agent) for (const a of net.agent) cells[a.octet]?.agents.push(a);
  if (layers.scan) for (const s of net.scan) if (cells[s.octet]) cells[s.octet].scan = s;

  for (const c of cells) {
    const reg = c.regs.length > 0;
    const stranger = c.agents.some((a) => !c.regs.some((r) => r.assetPk === a.assetPk));
    const macBad = !!(c.res?.mac && c.scan?.mac && normalizeIpamMac(c.res.mac) !== normalizeIpamMac(c.scan.mac));
    if (reg) c.state = c.regs.length > 1 || c.res || stranger ? "check" : "reg";
    else if (c.res) c.state = c.agents.length > 0 || macBad ? "check" : "res";
    else if (c.agents.length) c.state = "agent";
    else if (c.scan) c.state = "scan";
    else if (sys.has(c.octet)) c.state = "sys";
    else if (net.dhcp && c.octet >= net.dhcp[0] && c.octet <= net.dhcp[1]) c.state = "pool";
  }

  const ranges: Array<[number, number]> = [];
  for (let o = 1; o <= 254; o++) {
    if (cells[o].state !== "free") continue;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === o - 1) last[1] = o;
    else ranges.push([o, o]);
  }
  const counts = Object.fromEntries(IPAM_STATE_ORDER.map((k) => [k, 0])) as Record<IpamState, number>;
  for (const c of cells) counts[c.state] += 1;
  let used = 0;
  for (let o = 1; o <= 254; o++) if (IPAM_USED_STATES.has(cells[o].state)) used += 1;
  const capacity = isHostOctet(net.gateway) ? 253 : 254;
  return { cells, ranges, counts, used, capacity, firstFree: ranges[0]?.[0] ?? null };
}

/** จำนวน address ที่ใช้แล้วในช่วงเลขท้าย [from, to) — ใช้เป็นตัวเลขท้ายแถวของบล็อก /27 และ /28 */
export function usedInBlock(model: IpamModel, from: number, to: number): number {
  let n = 0;
  for (let o = from; o < to; o++) if (IPAM_USED_STATES.has(model.cells[o].state)) n += 1;
  return n;
}

export function ipamPercent(model: Pick<IpamModel, "used" | "capacity">): number {
  return model.capacity ? Math.round((model.used / model.capacity) * 100) : 0;
}

// ── ค่าที่ผู้ใช้กรอก (ใช้ทั้งหน้าต่างและ server action — ห้ามตรวจซ้ำคนละแบบ) ──

export interface IpamNetworkInput {
  siteId: number;
  prefix: string;
  name: string;
  vlan: string;
  gateway: string;
  dhcpFrom: string;
  dhcpTo: string;
  note: string;
}
export interface IpamNetworkClean {
  siteId: number; prefix: string; name: string | null; vlan: number | null; gatewayOctet: number;
  dhcpFrom: number | null; dhcpTo: number | null; note: string | null;
}
export type IpamNetworkErrors = Partial<Record<"siteId" | "prefix" | "vlan" | "gateway" | "dhcp", string>>;

export function validateIpamNetwork(v: IpamNetworkInput): { ok: true; value: IpamNetworkClean } | { ok: false; errors: IpamNetworkErrors } {
  const errors: IpamNetworkErrors = {};
  if (!Number.isInteger(v.siteId) || v.siteId <= 0) errors.siteId = "เลือกสาขา";
  const prefix = parsePrefix(v.prefix);
  if (!prefix) errors.prefix = "ใส่ 3 ชุดแรกของวง เช่น 192.168.5";
  const num = (s: string) => (s.trim() === "" ? null : /^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);
  const vlan = num(v.vlan);
  if (vlan !== null && (Number.isNaN(vlan) || vlan < 1 || vlan > 4094)) errors.vlan = "VLAN ต้องเป็น 1–4094";
  const gw = num(v.gateway) ?? IPAM_DEFAULT_GATEWAY;
  if (Number.isNaN(gw) || !isHostOctet(gw)) errors.gateway = "เลขท้ายของ Gateway ต้องเป็น 1–254";
  const d1 = num(v.dhcpFrom), d2 = num(v.dhcpTo);
  if ((d1 === null) !== (d2 === null)) errors.dhcp = "ใส่ทั้งเลขเริ่มและเลขจบ หรือเว้นว่างทั้งคู่";
  else if (d1 !== null && d2 !== null) {
    if (Number.isNaN(d1) || Number.isNaN(d2) || !isHostOctet(d1) || !isHostOctet(d2)) errors.dhcp = "เลขท้ายต้องเป็น 1–254";
    else if (d1 > d2) errors.dhcp = "เลขเริ่มต้องไม่มากกว่าเลขจบ";
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      siteId: v.siteId, prefix: prefix!, name: v.name.trim().slice(0, 100) || null, vlan, gatewayOctet: gw,
      dhcpFrom: d1, dhcpTo: d2, note: v.note.trim().slice(0, 255) || null,
    },
  };
}

export interface IpamReservationInput { octet: string; purpose: string; mac: string; location: string; note: string }
export interface IpamReservationClean { octet: number; purpose: string; mac: string | null; location: string | null; note: string | null }
export type IpamReservationErrors = Partial<Record<"octet" | "purpose" | "mac", string>>;

export function validateIpamReservation(v: IpamReservationInput): { ok: true; value: IpamReservationClean } | { ok: false; errors: IpamReservationErrors } {
  const errors: IpamReservationErrors = {};
  const o = v.octet.trim();
  const octet = /^\d{1,3}$/.test(o) ? Number(o) : NaN;
  if (!isHostOctet(octet)) errors.octet = "ใส่เลขท้าย 1–254";
  const purpose = v.purpose.trim();
  if (!purpose) errors.purpose = "กรอกว่า IP นี้ใช้ทำอะไร";
  else if (purpose.length > IPAM_PURPOSE_MAX) errors.purpose = `ยาวได้ไม่เกิน ${IPAM_PURPOSE_MAX} ตัวอักษร`;
  const mac = normalizeIpamMac(v.mac);
  if (mac === null) errors.mac = "MAC ไม่ถูกรูป เช่น AA:BB:CC:DD:EE:FF";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { octet, purpose, mac: mac || null, location: v.location.trim().slice(0, 150) || null, note: v.note.trim().slice(0, 255) || null } };
}

export interface IpamBulkLine { line: string; ip: string; octet: number | null; purpose: string; mac: string; error: string }

/**
 * วางหลายบรรทัด: "IP ใช้สำหรับ" หรือ "เลขท้าย ใช้สำหรับ" ต่อท้ายด้วย MAC ได้ (คั่นด้วยช่องว่างหรือจุลภาค)
 * บรรทัดว่างข้าม · บรรทัดที่ผิดคืน error (ไม่บันทึก) · เลขซ้ำในรายการเดียวกันนับเฉพาะบรรทัดแรก
 */
export function parseIpamBulk(text: string, prefix: string): IpamBulkLine[] {
  const seen = new Set<number>();
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line): IpamBulkLine => {
    const m = /^(\d{1,3}(?:\.\d{1,3}){3}|\d{1,3})[\s,]+(.+)$/.exec(line);
    if (!m) return { line, ip: "", octet: null, purpose: "", mac: "", error: "ไม่มี IP นำหน้า" };
    let rest = m[2].trim(), mac = "";
    const mm = /[\s,]+([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})$/.exec(rest);
    if (mm) { mac = normalizeIpamMac(mm[1]) ?? ""; rest = rest.slice(0, mm.index).replace(/[\s,]+$/, "").trim(); }
    let octet: number;
    if (m[1].includes(".")) {
      const ip = parseIpv4(m[1]);
      if (!ip) return { line, ip: m[1], octet: null, purpose: rest, mac, error: "IP ไม่ถูกรูป" };
      if (ip.subnet !== prefix) return { line, ip: m[1], octet: null, purpose: rest, mac, error: "ไม่อยู่ในวงนี้" };
      octet = ip.octet;
    } else octet = Number(m[1]);
    const ip = `${prefix}.${octet}`;
    if (!isHostOctet(octet)) return { line, ip, octet: null, purpose: rest, mac, error: "เลขท้ายต้องเป็น 1–254" };
    if (!rest) return { line, ip, octet: null, purpose: "", mac, error: "ไม่มีว่าใช้ทำอะไร" };
    if (rest.length > IPAM_PURPOSE_MAX) return { line, ip, octet: null, purpose: rest, mac, error: `ยาวเกิน ${IPAM_PURPOSE_MAX} ตัวอักษร` };
    if (seen.has(octet)) return { line, ip, octet: null, purpose: rest, mac, error: "ซ้ำในรายการที่วาง" };
    seen.add(octet);
    return { line, ip, octet, purpose: rest, mac, error: "" };
  });
}
