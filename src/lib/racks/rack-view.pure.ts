/**
 * ตรรกะล้วนของหน้า Rack & Port Mapping (/network/racks) — แหล่งเดียว ห้ามคิดซ้ำในหน้าจอ
 * ผังหน้าตู้ (แถว U) · รูปแบบหน้าเครื่องของสวิตช์ · ตำแหน่งแสดงผลของพอร์ต · จำนวนตามสถานะ · แถวของตารางพอร์ต
 * หน้าจอ: src/components/network/nx-racks.tsx, nx-rack-detail.tsx · ข้อมูล: src/lib/racks/rack-data.ts
 */

export type PortStatus = "empty" | "in_use" | "faulty";
export type PortMode = "access" | "trunk" | "uplink" | "other";

export interface RackPort {
  portNumber: number;
  label: string | null;
  wallJack: string | null;
  roomLabel: string | null;
  connectedAssetId: number | null;
  connectedAssetLabel: string | null;
  status: PortStatus;
  portMode: PortMode | null;
  vlanIds: string | null;
  notes: string | null;
  /** ตำแหน่งแสดงผลบนหน้าเครื่อง (ลากสลับได้) — null = ยังไม่เคยลาก ใช้ portNumber - 1 */
  slotIndex: number | null;
}

export interface RackDeviceView {
  /** RackDevice.id */
  id: number;
  /** Asset.id (คีย์ของ NetworkPort.switchAssetId) */
  assetPk: number;
  /** รหัสทรัพย์สินที่คนอ่าน เช่น "13010" */
  assetId: string;
  name: string;
  kind: string;
  startU: number;
  heightU: number;
  ports: RackPort[];
  /** ยี่ห้อ + รุ่น + ชื่อเครื่อง — ใช้จับแบบหน้าเครื่องของมุมมอง 3 มิติ (src/lib/racks/device-model.pure.ts) */
  modelText?: string;
  /** ข้อมูลจากหน้า /network/nas เมื่อทรัพย์สินนี้ผูกกับ NAS ที่ส่งรายงานเข้ามา (NasDevice.assetId) */
  nas?: RackNasView | null;
}

export interface RackNasDisk {
  slot: number;
  vendor: string | null;
  model: string | null;
  /** เลขซีเรียลแสดงแค่ 4 ตัวแรก */
  serialMasked: string | null;
  nominalTb: number;
  isSsd: boolean;
  /** ok | warn | fail | rebuild */
  health: string;
  status: string;
  temperatureC: number | null;
  powerOnHours: number | null;
  poolName: string | null;
}
export interface RackNasView {
  name: string;
  model: string | null;
  dsmVersion: string | null;
  bayCount: number;
  /** ok | degraded */
  health: string;
  /** เวลาที่ NAS เก็บข้อมูลชุดนี้ (ISO) */
  collectedAt: string | null;
  pools: Array<{ name: string; raidType: string; ok: boolean }>;
  disks: RackNasDisk[];
}

export interface RackView {
  id: number;
  name: string;
  siteId: number;
  siteName: string;
  location: string | null;
  notes: string | null;
  totalU: number;
  devices: RackDeviceView[];
}

export const PORT_STATUS_LABEL: Record<PortStatus, string> = { empty: "ว่าง", in_use: "ใช้งานอยู่", faulty: "เสีย/มีปัญหา" };
export const PORT_MODE_LABEL: Record<PortMode, string> = { access: "Access", trunk: "Trunk", uplink: "Uplink", other: "อื่นๆ" };

// พรีเซ็ตให้ตรงกับสวิตช์ที่ใช้จริงในองค์กร (Ruijie RG-NBS3100-24GT4SFP = 24 Gigabit + 4 SFP)
export interface PortPreset { total: number; sfp: number; label: string }
export const PORT_PRESETS: PortPreset[] = [
  { total: 24, sfp: 0, label: "24 พอร์ต" },
  { total: 28, sfp: 4, label: "24 + 4 SFP" },
  { total: 48, sfp: 0, label: "48 พอร์ต" },
  { total: 52, sfp: 4, label: "48 + 4 SFP" },
];

/** ตู้ที่สูงกว่านี้ ยุบช่วงว่างที่ยาวกว่า RACK_COLLAPSE_RUN เป็นแถบเดียว */
export const RACK_COLLAPSE_OVER_U = 16;
export const RACK_COLLAPSE_RUN = 3;

/** พอร์ตที่มีข้อมูลจริง — แถวที่เกิดจากการลากสลับตำแหน่งอย่างเดียว (สถานะว่าง ไม่มีข้อความ) ไม่นับ */
export function isRecordedPort(p: RackPort): boolean {
  return p.status !== "empty" || !!(p.wallJack || p.roomLabel || p.label || p.connectedAssetId != null || p.vlanIds || p.portMode || p.notes);
}

export function emptyPort(portNumber: number): RackPort {
  return { portNumber, label: null, wallJack: null, roomLabel: null, connectedAssetId: null, connectedAssetLabel: null, status: "empty", portMode: null, vlanIds: null, notes: null, slotIndex: null };
}

/** รูปแบบหน้าเครื่องตั้งต้น = แบบเล็กสุดที่ครอบพอร์ตที่มีข้อมูลจริงทุกพอร์ต (ไม่มีข้อมูล = 24 พอร์ต) — ระบบไม่ได้เก็บรูปแบบที่ผู้ใช้เลือก */
export function defaultPreset(ports: RackPort[]): PortPreset {
  const max = ports.filter(isRecordedPort).reduce((m, p) => Math.max(m, p.portNumber), 0);
  return PORT_PRESETS.find((p) => p.total >= max) ?? PORT_PRESETS[PORT_PRESETS.length - 1];
}

const slotOf = (p: RackPort) => p.slotIndex ?? p.portNumber - 1;

export interface FaceplateModel {
  /** ทุกพอร์ตของรูปแบบนี้ เรียงตามเลขพอร์ต */
  cells: RackPort[];
  /** พอร์ต Gigabit เรียงตามตำแหน่งแสดงผล จัดกลุ่มละ 4 = [บนซ้าย, ล่างซ้าย, บนขวา, ล่างขวา] (บน = เลขคี่ ล่าง = เลขคู่ เหมือนเครื่องจริง) */
  groups: RackPort[][];
  sfp: RackPort[];
  sfpNumbers: Set<number>;
}

/** รูปทรง Gigabit/SFP เป็นสมบัติของตำแหน่งบนเครื่อง ไม่ใช่ของเลขพอร์ต จึงตัดตามตำแหน่งหลังเรียงแล้ว */
export function buildFaceplate(ports: RackPort[], preset: PortPreset): FaceplateModel {
  const by = new Map(ports.map((p) => [p.portNumber, p]));
  const cells = Array.from({ length: preset.total }, (_, i) => by.get(i + 1) ?? emptyPort(i + 1));
  const ordered = [...cells].sort((a, b) => slotOf(a) - slotOf(b) || a.portNumber - b.portNumber);
  const gigN = preset.total - preset.sfp;
  const gig = ordered.slice(0, gigN), sfp = ordered.slice(gigN);
  const groups: RackPort[][] = [];
  for (let i = 0; i < gig.length; i += 4) groups.push(gig.slice(i, i + 4));
  return { cells, groups, sfp, sfpNumbers: new Set(sfp.map((p) => p.portNumber)) };
}

export function countPorts(ports: RackPort[]): Record<PortStatus, number> {
  const c: Record<PortStatus, number> = { empty: 0, in_use: 0, faulty: 0 };
  for (const p of ports) c[p.status] += 1;
  return c;
}

/**
 * อุปกรณ์ที่ "วางข้างตู้" (เช่น UPS ทรงตั้ง) — ผูกกับตู้แต่ไม่ใช้ช่อง U: เก็บเป็น startU = 0 และ heightU = 0 ใน RackDevice (ไม่มีคอลัมน์แยก)
 * ไม่เข้าผังหน้าตู้ ไม่นับ U ที่ใช้ และย้ายตำแหน่ง U ไม่ได้ (เอาออกแล้วเพิ่มใหม่)
 */
export const isBeside = (d: { startU: number }): boolean => d.startU === 0;
/** ข้อความตำแหน่งของอุปกรณ์ในตู้ */
export const uRangeLabel = (d: { startU: number; heightU: number }): string => (isBeside(d) ? "ข้างตู้" : `U${d.startU}${d.heightU > 1 ? `–U${d.startU + d.heightU - 1}` : ""}`);

export function usedU(devices: Array<{ heightU: number }>): number {
  return devices.reduce((n, d) => n + d.heightU, 0);
}

/** ไฟสถานะบนตู้ — ไม่มีพอร์ตที่บันทึก = idle · เสียเกิน 15% = err · มีเสีย = warn · นอกนั้น ok */
export type RackLed = "idle" | "ok" | "warn" | "err";
export function rackLed(recorded: RackPort[]): RackLed {
  if (recorded.length === 0) return "idle";
  const faulty = recorded.filter((p) => p.status === "faulty").length;
  if (faulty / recorded.length > 0.15) return "err";
  return faulty > 0 ? "warn" : "ok";
}

/** ลายบนแผ่นหน้าอุปกรณ์ในผังหน้าตู้ — เดาจากชื่อ/หมวด เป็นภาพประกอบเท่านั้น ไม่ใช่ข้อมูล */
export type DeviceFace = "sw" | "srv" | "nas" | "ups" | "gen";
export function deviceFace(name: string, kind: string): DeviceFace {
  const s = `${name} ${kind}`;
  if (/ups|สำรองไฟ/i.test(s)) return "ups";
  if (/\bnas\b|synology|qnap/i.test(s)) return "nas";
  if (/^sv-|server|เซิร์ฟเวอร์/i.test(s)) return "srv";
  if (/switch|nbs|forti|firewall|router|เครือข่าย/i.test(s)) return "sw";
  return "gen";
}

export type ElevationRow =
  | { type: "device"; row: number; device: RackDeviceView; us: number[] }
  | { type: "empty"; row: number; u: number }
  | { type: "band"; row: number; fromU: number; toU: number; size: number };

/**
 * แถวของผังหน้าตู้ — U สูงสุดอยู่บน (row 1) อุปกรณ์กินแถวเท่าความสูง U
 * ตู้ที่สูงกว่า RACK_COLLAPSE_OVER_U: ช่วงว่างที่ยาวกว่า RACK_COLLAPSE_RUN ยุบเป็นแถบเดียว (คีย์ของแถบ = U บนสุดของช่วง ส่งใน expanded เพื่อกาง)
 */
export function buildElevation(totalU: number, devices: RackDeviceView[], expanded: ReadonlySet<number> = new Set()): ElevationRow[] {
  const top = new Map(devices.map((d) => [d.startU + d.heightU - 1, d]));
  const occupied = new Set<number>();
  for (const d of devices) for (let u = d.startU; u < d.startU + d.heightU; u++) occupied.add(u);
  const collapse = totalU > RACK_COLLAPSE_OVER_U;
  const rows: ElevationRow[] = [];
  let row = 1;
  for (let u = totalU; u >= 1;) {
    const d = top.get(u);
    if (d) {
      rows.push({ type: "device", row, device: d, us: Array.from({ length: d.heightU }, (_, i) => u - i) });
      row += d.heightU; u -= d.heightU;
      continue;
    }
    if (occupied.has(u)) { u -= 1; continue; } // อุปกรณ์ที่ซ้อนทับกันในข้อมูล (ไม่ควรมี) — ข้ามไป ไม่วาดทับ
    let end = u;
    while (end - 1 >= 1 && !occupied.has(end - 1)) end -= 1;
    const size = u - end + 1;
    if (collapse && size > RACK_COLLAPSE_RUN && !expanded.has(u)) {
      rows.push({ type: "band", row, fromU: end, toU: u, size });
      row += 1;
    } else {
      for (let x = u; x >= end; x--) { rows.push({ type: "empty", row, u: x }); row += 1; }
    }
    u = end - 1;
  }
  return rows;
}

export type PortTableRow = { type: "port"; port: RackPort } | { type: "gap"; from: number; to: number };

/** ตารางพอร์ตทั้งเครื่อง เรียงตามเลขพอร์ต — พอร์ตที่ยังไม่มีข้อมูลและเลขติดกันยุบเป็นแถวเดียว */
export function collapsePortRows(cells: RackPort[]): PortTableRow[] {
  const out: PortTableRow[] = [];
  for (let i = 0; i < cells.length;) {
    if (isRecordedPort(cells[i])) { out.push({ type: "port", port: cells[i] }); i += 1; continue; }
    let j = i;
    while (j + 1 < cells.length && !isRecordedPort(cells[j + 1]) && cells[j + 1].portNumber === cells[j].portNumber + 1) j += 1;
    out.push({ type: "gap", from: cells[i].portNumber, to: cells[j].portNumber });
    i = j + 1;
  }
  return out;
}

export function portMatches(p: RackPort, q: string, extra: string[] = []): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [p.wallJack, p.roomLabel, p.connectedAssetLabel, p.label, p.vlanIds, String(p.portNumber), ...extra].some((v) => !!v && v.toLowerCase().includes(needle));
}

export const compareText = (a: string | number | null, b: string | number | null): number =>
  typeof a === "number" && typeof b === "number" ? a - b : String(a ?? "").localeCompare(String(b ?? ""), "th", { numeric: true });
