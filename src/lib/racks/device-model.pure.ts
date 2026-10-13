/**
 * แบบหน้าเครื่องตามรุ่นของอุปกรณ์ในตู้ Rack (มุมมอง 3 มิติ) — แหล่งเดียวของ "เครื่องนี้คือรุ่นไหน" และ "พอร์ตอยู่ตรงไหนบนหน้าเครื่อง"
 * รุ่นจับจากข้อความของทรัพย์สิน (ยี่ห้อ + รุ่น + ชื่อเครื่อง) ไม่มีคอลัมน์เก็บแบบหน้าเครื่องในฐานข้อมูล
 * พิกัดพอร์ตหน่วยมิลลิเมตร วัดจากกึ่งกลางหน้าเครื่อง (แกน y ชี้ขึ้น) — วัดจากรูปเครื่องจริงที่ผู้ใช้ส่ง (2569-10-09)
 * ฉาก: src/lib/racks/scene/* · หน้าจอ: src/components/network/rack-3d.tsx
 */
import { PORT_PRESETS, buildFaceplate, defaultPreset, emptyPort, isBeside, isRecordedPort, type FaceplateModel, type RackDeviceView, type RackPort } from "./rack-view.pure";
import type { SceneDevice, SceneDisk } from "./scene/devices";

export type DeviceModel =
  | "fortigate-120g" // FortiGate 120G / 121G (1U)
  | "ruijie-nbs-24gt4" // Ruijie Reyee RG-NBS3100/3200 24 พอร์ต + 4 SFP (1U)
  | "synology-rs1221" // Synology RackStation RS1221+ / RS1221RP+ (2U 8 ช่อง)
  | "dell-r450" // Dell PowerEdge R450 (1U)
  | "patch-panel" // แผงพักสาย 24 พอร์ต (1U)
  | "cable-manager" // ที่จัดสาย (1U)
  | "fiber-panel" // แผงพักสายใยแก้ว (Fiber Optic Rack Panel) ตัวขาว 24 ช่อง SC (1U)
  | "router" // เราเตอร์ของผู้ให้บริการอินเทอร์เน็ต (1U) — WAN ใยแก้ว 1 ช่อง + LAN 4 ช่อง
  | "ups-tower" // UPS ทรงตั้ง Syndome HE-xK-IoT (วางข้างตู้)
  | "tower" // อุปกรณ์อื่นที่วางข้างตู้ — กล่องตั้งพื้นเรียบ
  | "switch" // สวิตช์/อุปกรณ์เครือข่ายที่ไม่มีแบบตามรุ่น — วาดตามรูปแบบหน้าเครื่องที่เลือก
  | "blank"; // อื่น ๆ — แผ่นหน้าเรียบ

export interface ScenePort {
  n: number;
  /** ชื่อที่พิมพ์บนเครื่อง เช่น "X1", "MGMT", "25F" — พอร์ตทั่วไปคือเลขพอร์ต */
  name: string;
  x: number;
  y: number;
  type: "rj" | "sfp";
  /** แถวล่าง: ช่องเสียบกลับหัว (คลิปล็อกอยู่ด้านล่าง) */
  flip: boolean;
  /** พอร์ต 10G (พิมพ์ชื่อสีน้ำเงิน) */
  ten?: boolean;
}

/** ความสูงจริงของรุ่น (U) — ฉากวาดตามนี้เสมอ แม้ในระบบจะบันทึกความสูงไว้ต่างกัน */
export const MODEL_HEIGHT_U: Record<DeviceModel, number | null> = {
  "fortigate-120g": 1, "ruijie-nbs-24gt4": 1, "synology-rs1221": 2, "dell-r450": 1, "patch-panel": 1, "cable-manager": 1, "fiber-panel": 1, router: 1, "ups-tower": null, tower: null, switch: null, blank: null,
};

export function matchDeviceModel(text: string, kind: string, hasRecordedPorts: boolean): DeviceModel {
  const s = text.toLowerCase();
  if (/forti\s*gate|\bfg-?\d|fortinet/.test(s) && /12[01]\s*g/.test(s)) return "fortigate-120g";
  if (/nbs3[12]00-?24g/.test(s)) return "ruijie-nbs-24gt4";
  if (/rs1221/.test(s)) return "synology-rs1221";
  if (/\br450\b/.test(s)) return "dell-r450";
  if (/fib(er|re)\s*optic|ไฟเบอร์|ใยแก้ว|\bodf\b|\bfdu\b/.test(s)) return "fiber-panel";
  if (/patch\s*panel|แผงพักสาย|แพทช์พาเนล/.test(s)) return "patch-panel";
  if (/cable\s*manage|ที่จัดสาย|จัดสาย|รางจัดสาย/.test(s)) return "cable-manager";
  if (/\b3bb\b|rou?n?ter|เราเตอร์/.test(s) && !/switch|สวิตช์/.test(s)) return "router";
  if (hasRecordedPorts || /switch|สวิตช์|router|เราเตอร์|firewall|ไฟร์วอลล์|\bnbs|forti/.test(s) || /เครือข่าย/.test(kind)) return "switch";
  return "blank";
}

const pairs = (cols: number[], first: number, type: "rj" | "sfp", yT: number, yB: number, name?: (n: number) => string, ten?: boolean): ScenePort[] =>
  cols.flatMap((x, i) => {
    const a = first + i * 2, b = a + 1;
    return [{ n: a, name: name ? name(a) : String(a), x, y: yT, type, flip: false, ten }, { n: b, name: name ? name(b) : String(b), x, y: yB, type, flip: true, ten }];
  });

/** FortiGate 120G/121G: 1–16 RJ45 · 17–24 SFP · 25–28 = X1–X4 (SFP+ 10G) · 29 = MGMT · 30 = HA */
const FORTIGATE: ScenePort[] = [
  { n: 30, name: "HA", x: -79.3, y: 7.67, type: "rj", flip: false }, { n: 29, name: "MGMT", x: -79.3, y: -7.44, type: "rj", flip: true },
  ...pairs([-56.5, -41.8, -27.6, -13.4], 1, "rj", 7.67, -7.44), ...pairs([17.9, 32.1, 46.3, 60.7], 9, "rj", 7.67, -7.44),
  ...pairs([81.7, 96.9], 25, "sfp", 7.67, -7.44, (n) => `X${n - 24}`, true), ...pairs([116.5, 131.4, 145.6, 160.0], 17, "sfp", 7.67, -7.44),
];
/** Ruijie RG-NBS3100-24GT4SFP-P: 1–24 RJ45 สองบล็อก · 25–28 = SFP 25F–28F */
const RUIJIE: ScenePort[] = [
  ...pairs([-159.4, -145.5, -131.6, -117.5, -103.4, -89.5], 1, "rj", 5.04, -8.38), ...pairs([-68.3, -54.4, -40.5, -26.6, -12.5, 1.5], 13, "rj", 5.04, -8.38),
  ...[19.9, 39.1, 58.4, 77.4].map((x, i): ScenePort => ({ n: 25 + i, name: `${25 + i}F`, x, y: -9.17, type: "sfp", flip: false })),
];

/** เราเตอร์ของผู้ให้บริการ (แบบทั่วไป ยังไม่ได้วัดจากเครื่องจริง): 1 = WAN (ใยแก้ว) · 2–5 = LAN1–LAN4 */
const ROUTER: ScenePort[] = [
  { n: 1, name: "WAN", x: -20, y: -1, type: "sfp", flip: false },
  ...[20, 36, 52, 68].map((x, i): ScenePort => ({ n: 2 + i, name: `LAN${i + 1}`, x, y: -1, type: "rj", flip: false })),
];

/** ผังพอร์ตตายตัวของรุ่น (null = รุ่นนี้ไม่มีผังตายตัว) */
export function fixedPorts(model: DeviceModel): ScenePort[] | null {
  return model === "fortigate-120g" ? FORTIGATE : model === "ruijie-nbs-24gt4" ? RUIJIE : model === "router" ? ROUTER : null;
}

/** พอร์ตของรุ่นที่มีผังตายตัว ในรูปเดียวกับ buildFaceplate — เลขพอร์ตผูกกับตำแหน่งจริงบนเครื่อง จึงไม่ใช้ slotIndex */
export function fixedFaceplate(model: DeviceModel, ports: RackPort[]): FaceplateModel | null {
  const layout = fixedPorts(model);
  if (!layout) return null;
  const by = new Map(ports.map((p) => [p.portNumber, p]));
  const cells = [...layout].sort((a, b) => a.n - b.n).map((l) => by.get(l.n) ?? emptyPort(l.n));
  const sfpNumbers = new Set(layout.filter((l) => l.type === "sfp").map((l) => l.n));
  return { cells, groups: [], sfp: cells.filter((c) => sfpNumbers.has(c.portNumber)), sfpNumbers };
}

/** ชื่อพอร์ตตามที่พิมพ์บนเครื่อง (null = ไม่มีชื่อพิเศษ ใช้เลขพอร์ต) */
export function portPrintName(model: DeviceModel, portNumber: number): string | null {
  const hit = fixedPorts(model)?.find((p) => p.n === portNumber);
  return hit && hit.name !== String(portNumber) ? hit.name : null;
}

/**
 * ตำแหน่งพอร์ตของสวิตช์ที่ไม่มีแบบตามรุ่น — เรียงตามรูปแบบหน้าเครื่องที่เลือก (กลุ่มละ 4 = [บนซ้าย, ล่างซ้าย, บนขวา, ล่างขวา] จาก buildFaceplate)
 * 24 พอร์ต = สองบล็อก × 6 คอลัมน์ · 48 พอร์ต = สี่บล็อก · SFP 4 ช่อง: แถวเดียว (24+4) หรือ 2×2 (48+4)
 */
export function genericSwitchPorts(face: FaceplateModel): ScenePort[] {
  const cols = face.groups.length * 2, wide = cols > 12;
  const pitch = wide ? 13.7 : 14.2, gap = wide ? 4 : 9, blocks = Math.ceil(cols / 6);
  const span = cols * pitch + (blocks - 1) * gap;
  const sfpSpan = face.sfp.length ? (wide ? 2 : face.sfp.length) * 15.4 + 10 : 0;
  const x0 = -(span + sfpSpan) / 2 + pitch / 2;
  const colX = (c: number) => x0 + c * pitch + Math.floor(c / 6) * gap;
  const out: ScenePort[] = [];
  face.groups.forEach((g, gi) => {
    g.forEach((p, k) => {
      const col = gi * 2 + (k >= 2 ? 1 : 0), bottom = k % 2 === 1;
      out.push({ n: p.portNumber, name: String(p.portNumber), x: colX(col), y: bottom ? -6.9 : 6.9, type: "rj", flip: bottom });
    });
  });
  const sx = x0 + span - pitch / 2 + 10 + 7.7;
  face.sfp.forEach((p, i) => {
    const col = wide ? Math.floor(i / 2) : i, bottom = wide && i % 2 === 1;
    out.push({ n: p.portNumber, name: String(p.portNumber), x: sx + col * 15.4, y: wide ? (bottom ? -6.9 : 6.9) : -6.9, type: "sfp", flip: bottom });
  });
  return out;
}

const ST = { in_use: "up", faulty: "bad", empty: "down" } as const;

/**
 * สายตัวอย่างของมุมมอง 3 มิติ — เฉพาะเครื่องที่ยังไม่มีพอร์ตที่บันทึกเลยสักพอร์ต (fresh) เพื่อให้ตู้ดูเหมือนของจริงก่อนผู้ใช้บันทึกผังพอร์ต
 * บันทึกพอร์ตของเครื่องไหนแม้พอร์ตเดียว เครื่องนั้นกลับไปแสดงตามข้อมูลจริงทั้งเครื่อง · พอร์ตตัวอย่างติดธง sample ไม่ถูกเขียนลงฐานข้อมูล และไม่นับเป็นพอร์ตใช้งาน
 * เส้นทาง: แผงใยแก้วที่อยู่เหนือเราเตอร์ติดกัน → WAN ของเราเตอร์ · LAN1 ของเราเตอร์ → พอร์ต 1 ของ FortiGate · X1 ของ FortiGate → 25F ของสวิตช์ (สาย DAC)
 * · พอร์ต 1–24 ของสวิตช์ → แผงพักสายที่อยู่ใต้ติดกัน
 */
function addSampleCables(devices: SceneDevice[], fresh: ReadonlySet<number>): void {
  const inRack = devices.filter((d) => !d.beside), h = (d: SceneDevice) => MODEL_HEIGHT_U[d.model] ?? d.heightU;
  const first = (...models: DeviceModel[]) => inRack.filter((d) => models.includes(d.model) && fresh.has(d.key)).sort((a, b) => b.startU - a.startU)[0];
  const up = (d: SceneDevice, n: number, peer: SceneDevice | null = null) => { const p = d.ports.find((x) => x.n === n); if (p) { p.st = "up"; p.sample = true; p.peer = peer?.key ?? null; } };
  const router = first("router"), fw = first("fortigate-120g"), sw = first("ruijie-nbs-24gt4", "switch");
  if (router && inRack.some((o) => o.model === "fiber-panel" && o.startU === router.startU + h(router))) up(router, 1);
  if (router && fw) { up(router, 2, fw); up(fw, 1, router); }
  if (fw && sw && sw.ports.some((p) => p.n === 25)) { up(fw, 25, sw); up(sw, 25, fw); }
  if (sw && inRack.some((o) => o.model === "patch-panel" && o.startU + h(o) === sw.startU)) for (const p of sw.ports) if (p.type === "rj" && p.n <= 24) up(sw, p.n);
}

/**
 * อุปกรณ์ของตู้ในรูปที่ฉาก 3 มิติใช้ — รุ่น ผังพอร์ต + สถานะของแต่ละพอร์ต ดิสก์ของ NAS และสายตัวอย่างของเครื่องที่ยังไม่ได้บันทึกพอร์ต (addSampleCables)
 * presets = รูปแบบหน้าเครื่องที่ผู้ใช้เลือกในหน้านี้ ต่อ Asset.id (มีผลเฉพาะสวิตช์ที่ไม่มีแบบตามรุ่น)
 */
export function toSceneDevices(devices: RackDeviceView[], presets: Record<number, number> = {}): SceneDevice[] {
  const fresh = new Set(devices.filter((d) => !d.ports.some(isRecordedPort)).map((d) => d.assetPk));
  const out = devices.map((d): SceneDevice => {
    const beside = isBeside(d);
    const matched = matchDeviceModel(d.modelText || d.name, d.kind, d.ports.some(isRecordedPort));
    // วางข้างตู้ = ทรงตั้งเสมอ (แบบในตู้ใช้ไม่ได้) · UPS Syndome รุ่น HE มีแบบของตัวเอง
    const model: DeviceModel = beside ? (/syndome/i.test(d.modelText || d.name) ? "ups-tower" : "tower") : matched;
    const by = new Map(d.ports.map((p) => [p.portNumber, p]));
    const layout = fixedPorts(model) ?? (model === "switch" ? genericSwitchPorts(buildFaceplate(d.ports, PORT_PRESETS.find((p) => p.total === presets[d.assetPk]) ?? defaultPreset(d.ports))) : []);
    const disks: Record<number, SceneDisk> = {};
    for (const x of d.nas?.disks ?? []) disks[x.slot] = { vendor: x.vendor, model: x.model, nominalTb: x.nominalTb, ok: x.health === "ok" };
    return {
      key: d.assetPk, assetId: d.assetId, name: d.name, model, modelText: d.modelText || d.name, startU: d.startU, heightU: d.heightU, beside,
      ports: layout.map((l) => { const p = by.get(l.n); return { ...l, st: ST[p?.status ?? "empty"], peer: p?.connectedAssetId ?? null }; }),
      disks: model === "synology-rs1221" ? disks : undefined,
    };
  });
  addSampleCables(out, fresh);
  return out;
}
