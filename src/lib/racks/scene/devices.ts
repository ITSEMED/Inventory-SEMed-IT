/**
 * ตัวสร้างอุปกรณ์ตามรุ่นของฉาก Rack 3 มิติ — ทุกเครื่องเป็นชิ้นงานจริง (แผ่นหน้าเจาะรู ช่องเสียบ กรอบพอร์ต) + ลายพิมพ์เวกเตอร์ ไม่ใช้รูปถ่าย
 * ตำแหน่งชิ้นส่วนวัดจากรูปเครื่องจริงที่ผู้ใช้ส่ง (หน่วย มม. จากกึ่งกลางหน้าเครื่อง) · ผังพอร์ตมาจาก src/lib/racks/device-model.pure.ts
 * แบบที่ผู้ใช้อนุมัติ: docs/mockups/racks-live-3d.html (แบบ E รุ่น 7)
 */
import * as THREE from "three";
import type { DeviceModel, ScenePort } from "../device-model.pure";
import { LED_AMBER, LED_BLUE, LED_GREEN, RJH, RJW, SFH, SFW, type G2, type Kit, type Led } from "./kit";

export type PortState = "up" | "down" | "bad";
export interface ScenePortState extends ScenePort {
  st: PortState;
  /** Asset.id ของเครื่องปลายทางที่บันทึกไว้ (ใช้จับคู่สายตรงระหว่างสองเครื่องในตู้เดียวกัน) */
  peer?: number | null;
  /** สายตัวอย่าง: เครื่องนี้ยังไม่ได้บันทึกพอร์ต ฉากเสียบสายให้ดูเหมือนของจริง (addSampleCables ใน device-model.pure.ts) — ไม่ใช่ข้อมูลที่บันทึก */
  sample?: boolean;
  link?: Led;
  act?: Led;
}
export interface SceneDisk { vendor: string | null; model: string | null; nominalTb: number; ok: boolean }
export interface SceneDevice {
  /** Asset.id */
  key: number;
  assetId: string;
  name: string;
  model: DeviceModel;
  /** ยี่ห้อ + รุ่น + ชื่อเครื่อง — ใช้พิมพ์ชื่อรุ่นบนหน้าเครื่อง */
  modelText: string;
  startU: number;
  heightU: number;
  ports: ScenePortState[];
  /** วางข้างตู้ (ตั้งพื้นทางขวาของตู้) ไม่ใช้ช่อง U */
  beside?: boolean;
  /** ดิสก์ตามช่อง (เฉพาะ NAS ที่ผูกกับข้อมูลจากหน้า /network/nas) — ไม่มีข้อมูล = ทุกช่องว่าง */
  disks?: Record<number, SceneDisk>;
}
/** on = ติดนิ่ง · off = ดับ · hb = กะพริบแบบจังหวะหัวใจ · alarm = กะพริบเตือน · disk = กะพริบตามการอ่านเขียน (ภาพประกอบ) */
export type LedRole = "on" | "off" | "hb" | "alarm" | "disk";
export interface Bay { slot: number; x: number; y: number; w: number; h: number; tray: THREE.Group; hasDisk: boolean; z: number }
/** caps = ฝาปิดกันฝุ่นของแผงใยแก้ว เรียงตามเลขช่อง (ฉากซ่อนฝาของช่องที่มีสายเสียบ) */
export interface Built { leds: Array<[Led, LedRole, number]>; bays: Bay[]; caps?: THREE.Object3D[] }

const U = 44.45;
export const faceHeight = (heightU: number) => heightU * U - 0.85;
const none: Led = { set() {} };
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/* โลโก้ FORTINET: ตัวอักษรกว้างหนา ตัว O เป็นตารางสี่เหลี่ยมแดง 8 ช่อง · x = ขอบซ้าย y = กึ่งกลาง cap = ความสูงตัวอักษร */
function logoFortinet(g: G2, x: number, y: number, cap: number, ink = "#16191c") {
  const adv = cap * 1.08, sq = cap / 3.55;
  g.save(); g.translate(x, -y); g.textBaseline = "middle"; g.textAlign = "left"; g.font = `900 ${cap * 1.38}px Arial, Helvetica, sans-serif`;
  const put = (ch: string, at: number) => { g.save(); g.translate(at * adv, cap * 0.05); g.scale(1.2, 1); g.fillStyle = ink; g.fillText(ch, 0, 0); g.restore(); };
  put("F", 0);
  g.fillStyle = "#da291c";
  for (const [a, b] of [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) g.fillRect(adv * 0.97 + a * sq * 1.18, -cap / 2 + b * sq * 1.18, sq, sq);
  for (const [ch, at] of [["R", 2.04], ["T", 3.08], ["I", 4.04], ["N", 4.6], ["E", 5.72], ["T", 6.68]] as Array<[string, number]>) put(ch, at);
  g.restore();
}

/** แผ่นหน้า 19 นิ้ว (482 มม.) เจาะรูหูยึดและรูของพอร์ตทุกช่อง */
function facePlate(k: Kit, H: number, ports: ScenePort[]) {
  const plate = k.rectShape(482, H); k.earHoles(plate, H);
  for (const p of ports) plate.holes.push(k.rectPath(p.x, p.y, p.type === "rj" ? RJW : SFW, p.type === "rj" ? RJH : SFH));
  return plate;
}

/* ── FortiGate 120G / 121G: ตัวเครื่องขาวพ่นสี · โลโก้และไฟ 4 ดวงทางซ้าย · USB น้ำเงิน · CONSOLE · HA/MGMT · RJ45 สองบล็อกโลหะคั่นด้วยช่องระบาย · X1–X4 · SFP 17–24 ── */
function buildFortigate(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(1), hasBad = d.ports.some((p) => p.st === "bad");
  const white = k.tex(0xf3f4f5, 0.12, 0.5, k.speckE, 0.06), lid = k.tex(0xf3f4f5, 0.12, 0.5, k.speckB, 0.06), metal = k.std(0x9ba1a8, 0.85, 0.3);
  const label = /121\s*g/i.test(d.modelText) ? "FortiGate 121G" : /120\s*g/i.test(d.modelText) ? "FortiGate 120G" : "FortiGate";
  const plate = facePlate(k, H, d.ports);
  plate.holes.push(k.rectPath(-117.2, -4.9, 5.8, 12.8), k.rectPath(-101.1, -5.6, RJW, RJH), k.circlePath(-142.4, -8.8, 0.75));
  for (let r = 0; r < 8; r++) for (const vx of [-0.4, 4.6]) plate.holes.push(k.rectPath(vx, 9.6 - r * 3, 3.4, 1.1));
  k.extrude(plate, 1.2, white, G); k.shell(G, H, lid, 240);
  const ledYs = [1.93, -1.98, -6.16, -10.07];
  k.print(G, 440, H, (g, T) => {
    g.strokeStyle = "rgba(125,131,139,.5)"; g.lineWidth = 0.28; g.beginPath(); g.moveTo(-213, -19.4); g.lineTo(213, -19.4); g.quadraticCurveTo(216.5, -19.4, 216.5, -16); g.lineTo(216.5, 16); g.quadraticCurveTo(216.5, 19.4, 213, 19.4);
    g.lineTo(-213, 19.4); g.quadraticCurveTo(-216.5, 19.4, -216.5, 16); g.lineTo(-216.5, -16); g.quadraticCurveTo(-216.5, -19.4, -213, -19.4); g.stroke();
    g.save(); g.transform(1, 0, -0.1, 1, 0, 0); g.fillStyle = "#8cc63f"; for (const o of [0, 2.35, 4.7]) g.fillRect(-209.4 + o, -8.6, 1.5, 9.8); g.restore();
    logoFortinet(g, -201.4, 5.9, 4.5); T(label, -201.2, -0.3, 3.2, "#4a525b", "left", "400");
    T("BLE / RESET", -142.4, -12, 1.35, "#59626c"); ["STATUS", "ALARM", "HA", "POWER"].forEach((t, i) => T(t, -129.9, ledYs[i], 1.95, "#4a525b", "left", "600"));
    T("USB", -117.2, 4.6, 1.8, "#59626c", "center", "600"); T("CONSOLE", -101.1, 4.6, 1.8, "#59626c", "center", "600");
    for (const p of d.ports) T(p.name, p.x, p.y > 0 ? 16.9 : -16.7, 1.8, p.ten ? "#1d5fd0" : "#4a525b", "center", "600");
    g.strokeStyle = "#1d5fd0"; g.lineWidth = 0.4; for (const yy of [-16.9, 16.7]) for (const dx of [-1.1, 1.1]) { g.beginPath(); g.ellipse(89.3 + dx, yy, 1.5, 0.9, 0, 0, 7); g.stroke(); }
  });
  /* โลโก้ใหญ่บนฝาเครื่อง เห็นเมื่อมองจากด้านบน */
  { const m = k.print(G, 300, 60, (g) => logoFortinet(g, -116, 0, 29)); m.rotation.x = -Math.PI / 2; m.position.set(0, H / 2 + 0.2, -112); }
  { const blk = k.tex(0xaeb4ba, 0.9, 0.32, k.brushE, 0.06); for (const [x0, x1] of [[-87.1, -71.5], [-64.3, -5.6], [10.1, 68.5], [73.6, 105], [108.4, 168.1]]) k.portBlock(G, d.ports, x0, x1, -14.6, 14.6, blk); }
  k.rjJack(G, -101.1, -5.6, true, metal);
  k.box(5, 12, 9, k.std(0x80868d, 0.85, 0.3), -117.2, -4.9, -4.4, G); k.box(1.7, 10.2, 8, k.std(0x1f6fe0, 0.1, 0.45), -117.2, -4.9, -3.6, G);
  ([[LED_GREEN, "hb"], [LED_AMBER, hasBad ? "alarm" : "off"], [LED_GREEN, "on"], [LED_GREEN, "on"]] as const).forEach(([c, role], i) => out.leds.push([k.led(G, -132.6, ledYs[i], c, 1.5, 1.1, 1.4), role, i]));
  for (const p of d.ports) {
    if (p.type === "rj") { k.rjJack(G, p.x, p.y, p.flip, metal); const ly = p.y + (p.flip ? -4.9 : 4.9); p.link = k.led(G, p.x - 4.4, ly, LED_GREEN, 1.3, 0.9, 2.2); p.act = k.led(G, p.x + 4.4, ly, LED_AMBER, 1.3, 0.9, 2.2); }
    else { k.sfpCage(G, p.x, p.y); p.link = none; p.act = k.led(G, p.x + (p.flip ? 3.4 : -3.4), 0.1, p.st === "bad" ? LED_AMBER : LED_GREEN, 1.3, 1.1, 2.2); }
  }
}

/* ── Ruijie Reyee RG-NBS3100-24GT4SFP-P: ตัวเครื่องเทาเข้มเกือบดำ · ช่องเสียบพลาสติกขาวสองบล็อก มีแถบเลขพอร์ตขาวด้านบน (สามเหลี่ยมคือไฟของพอร์ต)
   · รูระบายหกเหลี่ยมเหนือกรง SFP 4 ช่อง · ไฟ SFP เรียงทางขวา · ชื่อรุ่นและสติกเกอร์ QR ด้านขวา ── */
function buildRuijie(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(1), ink = "#eef0f2";
  const body = k.tex(0x2b2d30, 0.35, 0.55, k.speckE, 0.08), lid = k.tex(0x2f3134, 0.4, 0.5, k.speckB, 0.08), jackWhite = k.std(0xe6e8ea, 0, 0.42);
  const ledX = (n: number) => ((n <= 12 ? 194.2 + (n - 1) * 23.7 : 499 + (n - 13) * 23.75) / 1500 - 0.5) * 440, sfpLedY = [3.14, -1.78, -6.6, -11.4];
  const modelName = (/rg-nbs3[12]00-24g[a-z0-9-]*/i.exec(d.modelText)?.[0] ?? "RG-NBS3100-24GT4SFP-P").toUpperCase();
  const plate = facePlate(k, H, d.ports);
  for (let i = 0; i < 14; i++) plate.holes.push(k.hexPath(13.4 + i * 5.45, 1.9, 2.25));
  plate.holes.push(k.circlePath(-174, -10.3, 0.8));
  k.extrude(plate, 1.2, body, G); k.shell(G, H, lid, 280);
  k.print(G, 440, H, (g, T) => {
    const B = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x - w / 2, -y - h / 2, w, h); };
    T("Ruijie", -213.4, 14.1, 4.8, ink, "left", "italic 900"); B(-196.6, 14.1, 0.35, 5, "#aab0b7"); T("Reyee", -195.2, 14.1, 4.3, ink, "left", "600");
    T("Mode 1:  On=Link  Flashing=ACT   Green=1000/100/10M", -167.4, 18.4, 2.15, ink, "left"); T("Mode2:  Green= PoE Good Supply   Flashing= PoE Over Load", -77.5, 18.4, 2.15, ink, "left");
    B((-168.1 - 80.5) / 2, 13.75, 87.6, 3.3, "#f4f5f6"); B((-77.8 + 3.8) / 2, 13.75, 81.6, 3.3, "#f4f5f6");
    for (let n = 1; n <= 24; n++) T(String(n), ledX(n) - 0.2, 13.75, 2.05, "#16191c", "left", "600");
    T("Status", -208.9, -14.7, 2, ink); T("1   2", -199, -7.3, 1.9, ink); T("LED Mode", -196.4, -17.6, 2, ink); T("Reset", -174, -15.2, 2, ink);
    g.strokeStyle = ink; g.lineWidth = 0.28; g.beginPath(); g.moveTo(-152.5, 16.2); g.lineTo(-152.5, 17.6); g.lineTo(-86, 17.6); g.moveTo(-72, 17.6); g.lineTo(1.5, 17.6); g.stroke(); T("PoE", -79, -17.6, 2, ink, "center", "italic 600");
    [25, 26, 27, 28].forEach((n, i) => { T(`${n}F`, [19.9, 39.1, 58.4, 77.4][i], -2.5, 2.1, ink, "center", "600"); T(`${n}F`, 93.4, sfpLedY[i], 2, ink, "left", "600"); });
    g.beginPath(); g.moveTo(21, 16.6); g.lineTo(21, 18.4); g.lineTo(42, 18.4); g.moveTo(55.5, 18.4); g.lineTo(76.5, 18.4); g.lineTo(76.5, 16.6); g.stroke(); T("SFP", 48.7, -18.4, 2, ink, "center", "italic 600");
    T("Green=1000/100M", 88.2, 9.5, 2, ink, "left"); T(modelName, 133, 14.1, 2.7, ink, "center", "500");
    /* สติกเกอร์ QR (ลายสมมุติ ไม่ใช่รหัสจริง) */
    B(151.4, -4.4, 28.2, 30, "#f4f5f6"); const q = 0.86, x0 = 151.4 - 10.75, y0 = -10.2; g.fillStyle = "#111418";
    for (let r = 0; r < 25; r++) for (let c = 0; c < 25; c++) {
      const finder = (c < 7 && r < 7) || (c > 17 && r < 7) || (c < 7 && r > 17), cc = c > 17 ? c - 18 : c, rr = r > 17 ? r - 18 : r;
      const on = finder ? cc === 0 || cc === 6 || rr === 0 || rr === 6 || (cc > 1 && cc < 5 && rr > 1 && rr < 5) : (c * 7 + r * 13 + ((c * r) % 5) * 3) % 4 < 2;
      if (on) g.fillRect(x0 + c * q, y0 + r * q, q + 0.02, q + 0.02);
    }
    T("Scan to Login", 151.4, -16.6, 1.9, "#16191c", "center", "500");
  });
  k.portBlock(G, d.ports, -166.9, -82, -15, 11.7, jackWhite); k.portBlock(G, d.ports, -75.8, 9, -15, 11.7, jackWhite);
  out.leds.push([k.led(G, -208.9, -8.6, LED_GREEN, 1.5, 1.5, 1.4), "hb", 0]);
  k.box(6.4, 2.6, 1, k.std(0x0a0b0c, 0.3, 0.5), -199, -11, 1.3, G); k.box(2.6, 2, 0.8, k.std(0xd5dae0, 0.3, 0.4), -200.6, -11, 1.9, G);
  for (const p of d.ports) {
    p.link = none;
    if (p.type === "rj") { k.rjJack(G, p.x, p.y, p.flip, jackWhite); p.act = k.led(G, ledX(p.n) - 1.6, 13.76, p.st === "bad" ? LED_AMBER : LED_GREEN, 1.5, 1.3, 1.4); }
    else { k.sfpCage(G, p.x, p.y); p.act = k.led(G, 89.4, sfpLedY[p.n - 25] ?? 0, p.st === "bad" ? LED_AMBER : LED_GREEN, 1.5, 1.5, 1.4); }
  }
}

/* ── สวิตช์ที่ไม่มีแบบตามรุ่น: ตัวเครื่องดำ พอร์ตเรียงตามรูปแบบหน้าเครื่องที่เลือก ไฟ Link/Act ที่มุมช่อง รหัสทรัพย์สินและชื่อเครื่องพิมพ์ทางซ้าย ── */
function buildSwitch(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(d.heightU), jack = k.std(0x8f959c, 0.8, 0.35), hasBad = d.ports.some((p) => p.st === "bad");
  const left = d.ports.reduce((m, p) => Math.min(m, p.x), 0) - 10;
  const plate = facePlate(k, H, d.ports);
  k.extrude(plate, 1.2, k.black, G); k.shell(G, H, k.blackB, 260);
  k.print(G, 440, H, (g, T) => {
    if (left > -150) { T(d.assetId, -212, 5, 4.2, "#e8ebee", "left", "700"); T(cut(d.name, Math.max(8, Math.floor((left + 212) / 2.1))), -212, -1.6, 2.6, "#aab0b7", "left", "500"); }
    else T(d.assetId, -214, 17, 2.4, "#e8ebee", "left", "700");
    T("PWR", -211, -14.6, 1.7, "#aab0b7", "left", "600"); T("SYS", -200, -14.6, 1.7, "#aab0b7", "left", "600");
    for (const p of d.ports) T(p.name, p.x, p.y > 0 ? p.y + 8.6 : p.y - 8.4, 1.9, "#cfd4d9", "center", "600");
  });
  out.leds.push([k.led(G, -213, -10.6, LED_GREEN, 1.6, 1.2, 1.4), "on", 0], [k.led(G, -202, -10.6, hasBad ? LED_AMBER : LED_GREEN, 1.6, 1.2, 1.4), hasBad ? "alarm" : "hb", 1]);
  for (const p of d.ports) {
    if (p.type === "rj") { k.rjJack(G, p.x, p.y, p.flip, jack); const ly = p.y + (p.flip ? -4.9 : 4.9); p.link = k.led(G, p.x - 4.4, ly, LED_GREEN, 1.3, 0.9, 1.35); p.act = k.led(G, p.x + 4.4, ly, LED_AMBER, 1.3, 0.9, 1.35); }
    else { k.sfpCage(G, p.x, p.y); p.link = none; p.act = k.led(G, p.x, p.y + (p.flip ? -6.2 : 6.2), p.st === "bad" ? LED_AMBER : LED_GREEN, 1.4, 1, 1.35); }
  }
}

/* ── อุปกรณ์อื่นที่ยังไม่มีแบบตามรุ่น: แผ่นหน้าดำเรียบ มีช่องระบายทางขวา รหัสทรัพย์สินและชื่อเครื่องพิมพ์ทางซ้าย ── */
function buildBlank(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(d.heightU), plate = k.rectShape(482, H); k.earHoles(plate, H);
  const rows = Math.max(2, Math.floor((H - 14) / 5));
  for (let r = 0; r < rows; r++) for (let c = 0; c < 16; c++) plate.holes.push(k.rrShape(7.4, 2.2, 1, 68 + c * 9.4, (r - (rows - 1) / 2) * 5));
  k.extrude(plate, 1.2, k.black, G); k.shell(G, H, k.blackB, 300);
  k.print(G, 440, H, (g, T) => { T(d.assetId, -208, 4.4, 5, "#e8ebee", "left", "700"); T(cut(d.name, 46), -208, -4.4, 3.2, "#aab0b7", "left", "500"); });
  out.leds.push([k.led(G, 52, 0, LED_GREEN, 1.8, 1.8, 1.4), "on", 0]);
}

/* ── ที่จัดสาย 1U: แผ่นดำ + ห่วงโลหะ 5 ห่วง ── */
function buildCableManager(k: Kit, G: THREE.Group) {
  const H = faceHeight(1), s = k.rectShape(482, H); k.earHoles(s, H);
  k.extrude(s, 1.2, k.black, G);
  const ring = k.std(0x24262a, 0.7, 0.4);
  for (const x of [-176, -88, 0, 88, 176]) { k.flat(3, 3, 34, ring, x, 15, 17, G); k.flat(3, 3, 34, ring, x, -15, 17, G); k.flat(3, 33, 3, ring, x, 0, 34, G); }
}

/** ตำแหน่งแนวนอนของพอร์ตที่ n บนแผงพักสาย 24 พอร์ต (4 กลุ่ม × 6) */
export const patchPanelX = (n: number) => -190 + Math.floor((n - 1) / 6) * 100 + ((n - 1) % 6) * 15.6;
export const PATCH_PANEL_Y = -5;

/* ── แผงพักสาย 24 พอร์ต 1U: ช่องคีย์สโตนดำ 4 กลุ่ม × 6 มีแถบเลขพอร์ตสีขาว ── */
function buildPatchPanel(k: Kit, G: THREE.Group) {
  const H = faceHeight(1), s = k.rectShape(482, H); k.earHoles(s, H);
  const xs = Array.from({ length: 24 }, (_, i) => patchPanelX(i + 1));
  for (const x of xs) s.holes.push(k.rectPath(x, PATCH_PANEL_Y, RJW, RJH));
  k.extrude(s, 1.2, k.black, G); k.flat(438, H - 2, 2, k.pit, 0, 0, -14, G);
  const keystone = k.std(0x202226, 0.2, 0.5);
  for (const x of xs) k.rjJack(G, x, PATCH_PANEL_Y, true, keystone);
  k.print(G, 440, H, (g, T) => {
    for (let i = 0; i < 4; i++) { g.fillStyle = "#eef0f2"; g.fillRect(-197.5 + i * 100, -15.5, 93, 6.2); }
    xs.forEach((x, i) => T(String(i + 1), x, 12.4, 2.6, "#16191c", "center", "700")); T("CAT6 PATCH PANEL", -214, -16, 2, "#8a9099", "left");
  });
}

export const FIBER_PANEL_Y = -2;
/** ตำแหน่งแนวนอนของช่องที่ n บนแผงใยแก้ว 24 ช่อง — ระยะเดียวกับแผงพักสาย */
export const fiberPanelX = patchPanelX;

/* ── แผงพักสายใยแก้ว 1U ตัวขาว: หัวต่อ SC/APC สีเขียว 24 ช่อง (4 กลุ่ม × 6) ช่องที่ยังไม่ใช้มีฝาปิดกันฝุ่น · แบบทั่วไป ยังไม่ได้วัดจากแผงจริง ── */
function buildFiberPanel(k: Kit, G: THREE.Group, out: Built) {
  const H = faceHeight(1), s = k.rectShape(482, H); k.earHoles(s, H);
  const xs = Array.from({ length: 24 }, (_, i) => fiberPanelX(i + 1));
  for (const x of xs) s.holes.push(k.rectPath(x, FIBER_PANEL_Y, 9.6, 13.2));
  k.extrude(s, 1.2, k.tex(0xf3f4f5, 0.12, 0.5, k.speckE, 0.06), G); k.shell(G, H, k.tex(0xf3f4f5, 0.12, 0.5, k.speckB, 0.06), 220);
  const adapter = k.std(0x1f9d57, 0, 0.45), cap = k.std(0xe4e8ec, 0, 0.55);
  out.caps = xs.map((x) => {
    k.box(12, 15.4, 1, adapter, x, FIBER_PANEL_Y, 1.7, G); k.box(9.2, 12.8, 16, adapter, x, FIBER_PANEL_Y, 0, G); k.flat(6.6, 9.6, 0.4, k.pit, x, FIBER_PANEL_Y, 8.1, G);
    return k.box(7, 10, 5, cap, x, FIBER_PANEL_Y, 9.6, G);
  });
  k.print(G, 440, H, (g, T) => {
    xs.forEach((x, i) => T(String(i + 1), x, 12.6, 2.6, "#2f363d", "center", "700"));
    T("FIBER OPTIC PANEL  ·  SC/APC  ·  24 CORE", -214, -16.4, 2, "#59626c", "left", "600");
    g.strokeStyle = "rgba(125,131,139,.5)"; g.lineWidth = 0.28; for (let i = 0; i < 4; i++) g.strokeRect(-198.5 + i * 100, -FIBER_PANEL_Y - 10.2, 95, 20.4);
  });
}

/* ── เราเตอร์ของผู้ให้บริการอินเทอร์เน็ต 1U (แบบทั่วไป ยังไม่ได้วัดจากเครื่องจริง): ตัวดำ ชื่อผู้ให้บริการทางซ้าย ไฟสถานะ 5 ดวง ช่อง WAN ใยแก้ว และ LAN 4 ช่อง ── */
function buildRouter(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(1), jack = k.std(0x8f959c, 0.8, 0.35), wan = d.ports.find((p) => p.n === 1), wanUp = wan?.st === "up";
  const plate = facePlate(k, H, d.ports);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) plate.holes.push(k.rrShape(7.4, 2.2, 1, 104 + c * 9.4, (r - 2) * 5));
  k.extrude(plate, 1.2, k.black, G); k.shell(G, H, k.blackB, 220);
  const ledXs = [-112, -100, -88, -76, -64];
  k.print(G, 440, H, (g, T) => {
    if (/3bb/i.test(d.modelText)) { T("3BB", -213, 6.6, 8.4, "#f47b20", "left", "900"); T(d.assetId, -190, 7.4, 2.6, "#aab0b7", "left", "600"); }
    else T(d.assetId, -213, 6.6, 4.6, "#e8ebee", "left", "700");
    T(cut(d.name, 34), -213, -3.4, 2.6, "#cfd4d9", "left", "500"); T("FIBER BROADBAND ROUTER", -213, -10.4, 1.8, "#8a9099", "left", "500");
    ["PWR", "SYS", "PON", "LOS", "NET"].forEach((t, i) => T(t, ledXs[i], 4.4, 1.7, "#aab0b7", "center", "600"));
    for (const p of d.ports) T(p.name, p.x, p.y + 10.2, 1.9, "#cfd4d9", "center", "600");
    T("OPTICAL", -20, -13.4, 1.6, "#8a9099", "center", "500"); T("10/100/1000", 44, -13.4, 1.6, "#8a9099", "center", "500");
  });
  const roles: Array<[number, LedRole]> = [[LED_GREEN, "on"], [LED_GREEN, "hb"], [LED_GREEN, wanUp ? "on" : "off"], [LED_AMBER, wan?.st === "bad" ? "alarm" : "off"], [LED_GREEN, wanUp ? "disk" : "off"]];
  roles.forEach(([c, role], i) => out.leds.push([k.led(G, ledXs[i], -1, c, 1.8, 1.4, 1.4), role, i + 3]));
  for (const p of d.ports) {
    if (p.type === "rj") { k.rjJack(G, p.x, p.y, p.flip, jack); p.link = k.led(G, p.x - 4.4, p.y + 4.9, LED_GREEN, 1.3, 0.9, 1.35); p.act = k.led(G, p.x + 4.4, p.y + 4.9, LED_AMBER, 1.3, 0.9, 1.35); }
    else { k.sfpCage(G, p.x, p.y); p.link = none; p.act = k.led(G, p.x, p.y + 6.6, p.st === "bad" ? LED_AMBER : LED_GREEN, 1.4, 1, 1.35); }
  }
}

/* ฉลากบนฮาร์ดดิสก์ — หัวแดง-ดำแบบ Seagate IronWolf เมื่อรุ่นเป็นของ Seagate นอกนั้นเป็นฉลากขาวธรรมดา · ข้อความมาจากข้อมูลจริงของลูกนั้น */
function diskLabel(k: Kit, disk: SceneDisk) {
  const seagate = /seagate|^st\d/i.test(`${disk.vendor ?? ""} ${disk.model ?? ""}`), size = `${Number.isInteger(disk.nominalTb) ? disk.nominalTb : disk.nominalTb.toFixed(1)}TB`;
  return new THREE.MeshStandardMaterial({ metalness: 0.55, roughness: 0.38, map: k.canvasTex(656, 980, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, "#d3d7db"); bg.addColorStop(0.5, "#b9bec4"); bg.addColorStop(1, "#a3a8ae"); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#6f757c"; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    const rr = (x: number, y: number, ww: number, hh: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
    g.lineWidth = 7; g.strokeStyle = "rgba(255,255,255,.75)"; rr(44, 60, w - 88, h - 130, 70); g.stroke(); g.strokeStyle = "rgba(70,76,84,.55)"; g.lineWidth = 3; rr(50, 66, w - 100, h - 142, 66); g.stroke();
    g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 5; rr(130, 96, 390, 150, 26); g.stroke();
    for (const [x, y, r] of [[280, 150, 34], [450, 172, 50], [590, 372, 46]]) { g.fillStyle = "#15171b"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = "#7d838a"; g.lineWidth = 4; g.stroke(); }
    for (const [x, y] of [[52, 78], [w - 52, 78], [28, 486], [w - 28, 486], [52, h - 52], [w - 52, h - 52]]) { g.fillStyle = "#8f959c"; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.strokeStyle = "#565c63"; g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke(); }
    g.save(); rr(118, 236, 372, 640, 38); g.clip(); g.fillStyle = "#f4f5f6"; g.fillRect(118, 236, 372, 640); g.textBaseline = "middle";
    if (seagate) {
      g.fillStyle = "#d9261c"; g.fillRect(118, 236, 372, 130);
      g.fillStyle = "#17191c"; g.beginPath(); g.moveTo(352, 236); g.lineTo(490, 236); g.lineTo(490, 366); g.lineTo(312, 366); g.closePath(); g.fill();
      g.fillStyle = "#fff"; g.font = "700 30px Arial"; g.fillText("IRONWOLF", 142, 334); g.font = "700 24px Arial"; g.fillText("SEAGATE", 364, 334);
      g.beginPath(); g.moveTo(196, 262); g.lineTo(238, 290); g.lineTo(206, 296); g.lineTo(226, 312); g.lineTo(180, 296); g.closePath(); g.fill(); g.lineWidth = 6; g.strokeStyle = "#fff"; g.beginPath(); g.arc(424, 286, 20, 0.6, 5.4); g.stroke();
    } else { g.fillStyle = "#22262b"; g.fillRect(118, 236, 372, 110); g.fillStyle = "#fff"; g.font = "700 34px Arial"; g.fillText(cut((disk.vendor ?? "HDD").toUpperCase(), 16), 142, 292); }
    g.fillStyle = "#111418"; g.font = "700 40px Arial"; g.fillText(size, 140, 414); g.font = "500 22px Arial"; g.fillText(cut(disk.model ?? "", 26), 140, 462); g.font = "500 20px Arial"; g.fillText("SATA 6Gb/s", 140, 520);
    g.font = "500 15px Arial"; g.fillText("+5VDC 1.00A  +12VDC 0.90A", 290, 690); for (let i = 0; i < 9; i++) { g.strokeStyle = "#111418"; g.lineWidth = 3; g.beginPath(); g.arc(156 + i * 32, 690, 11, 0, 7); g.stroke(); }
    for (let i = 0; i < 40; i++) g.fillRect(150 + i * 6, 800, i % 3 ? 2 : 4, 40); g.restore();
  }) });
}

/* ── Synology RackStation RS1221(RP)+ (2U): แถบบนมีโลโก้ ปุ่มเปิดปิด ไฟ STATUS/ALERT ไฟดิสก์ 1–8 และช่องระบาย · ถาดดิสก์ 4×2 มีซี่ระบายซ้าย มือจับ และรูกุญแจ · หูจับขึ้นรูป ── */
function buildNas(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(2), PX = 917, PY = 165, cols = [[57, 251], [260, 454], [462.5, 656.5], [665, 860]], rows = [[58, 103], [113, 159]];
  const mmX = (px: number) => (px / PX - 0.5) * 482, mmY = (py: number) => (0.5 - py / PY) * H;
  const plastic = k.tex(0x16171a, 0.12, 0.6, k.speckE, 0.07), trayMat = k.tex(0x1d1f22, 0.12, 0.62, k.speckE, 0.07), handleMat = k.gloss(0x131417, 0.34), silver = k.std(0xb9bec5, 0.9, 0.3), button = k.gloss(0x0c0d0f, 0.25);
  const disks = d.disks ?? {}, anyBad = Object.values(disks).some((x) => !x.ok);
  const modelName = (/rs1221(rp)?\+?/i.exec(d.modelText)?.[0] ?? "RS1221+").toUpperCase();
  const face = k.rectShape(482, H); k.earHoles(face, H);
  for (const [y0, y1] of rows) for (const [x0, x1] of cols) face.holes.push(k.rectPath((mmX(x0) + mmX(x1)) / 2, (mmY(y0) + mmY(y1)) / 2, mmX(x1) - mmX(x0), mmY(y0) - mmY(y1)));
  for (const vy of [28, 22.4]) for (const [a, b] of [[308.5, 455], [461, 657.5], [664.5, 852.5]]) { const x0 = mmX(a), n = Math.floor((mmX(b) - x0) / 8.2); for (let i = 0; i < n; i++) face.holes.push(k.rrShape(6.2, 2.4, 1.1, x0 + 4 + i * ((mmX(b) - x0 - 8) / (n - 1)), vy)); }
  k.extrude(face, 1.2, plastic, G); k.shell(G, H, k.blackB, 330);
  for (const sx of [-1, 1]) { const grip = k.rrShape(21, 84, 4, sx * 229.5, 0); for (const sy of [-31.75, -6.35, 6.35, 31.75]) grip.holes.push(k.ovalPath(sx * 231.5, sy, 2.9, 4.6)); k.extrude(grip, 4.2, plastic, G, 1.2); k.flat(15, 80, 0.4, k.pit, sx * 230.5, 0, 0.9, G); }
  const ledPx = [190, 203, 216.5, 230, 243, 256.5, 269.5, 283], LY = mmY(37);
  k.cyl(3.4, 1.5, button, mmX(99), mmY(39.5), 1.9, G); k.cyl(2.1, 1.3, button, mmX(120.5), mmY(39.5), 1.8, G);
  k.print(G, 482, H, (g, T) => {
    T("Synology", mmX(62), 37, 4.6, "#eef0f2", "left", "700"); T(modelName, mmX(852), 36.2, 3.3, "#b4bac1", "right", "500");
    g.strokeStyle = "#cfd4d9"; g.lineWidth = 0.32; g.beginPath(); g.arc(mmX(99), -mmY(39.5), 1.5, -0.95, Math.PI + 0.95); g.moveTo(mmX(99), -mmY(39.5) - 2.1); g.lineTo(mmX(99), -mmY(39.5) - 0.4); g.stroke();
    T("STATUS", mmX(144), LY + 3.3, 1.5, "#aab0b7", "center", "600"); T("ALERT", mmX(166.5), LY + 3.3, 1.5, "#aab0b7", "center", "600");
    ledPx.forEach((px, i) => T(String(i + 1), mmX(px), LY + 3.3, 1.6, "#aab0b7", "center", "600"));
  });
  const rail = k.std(0x8d949c, 0.85, 0.35), drive = k.tex(0xb4bac1, 0.9, 0.3, k.brushB, 0.08), pcb = k.std(0x0f3d24, 0.2, 0.6), edge = k.std(0x0d0e10, 0.3, 0.5), recess = k.std(0x08090a, 0, 0.9);
  const labels = new Map<string, THREE.Material>();
  rows.forEach(([y0, y1], r) => cols.forEach(([x0, x1], c) => {
    const slot = r * 4 + c + 1, w = mmX(x1) - mmX(x0) - 0.9, h = mmY(y0) - mmY(y1) - 0.9, x = (mmX(x0) + mmX(x1)) / 2, y = (mmY(y0) + mmY(y1)) / 2, disk = disks[slot] ?? null;
    const T = new THREE.Group(); T.position.set(x, y, 0); G.add(T);
    k.box(w, h, 6, edge, 0, 0, -1.8, T);
    const fr = k.rrShape(w, h, 1.2); for (const sy of [-6.4, 0, 6.4]) fr.holes.push(k.rrShape(w * 0.125, 2.6, 1, -w * 0.33, sy));
    k.extrude(fr, 1.6, trayMat, T, 1.2); k.flat(w * 0.15, h - 4, 0.3, k.pit, -w * 0.33, 0, 1.36, T);
    k.extrude(k.rrShape(w * 0.7, h - 5.4, 2.2, w * 0.125, 0), 1.4, handleMat, T, 2.8);
    k.flat(0.5, h - 8, 0.3, k.pit, -w * 0.19, 0, 4.25, T);
    k.extrude(k.rrShape(9.5, h - 11, 2.4, w * 0.405, 0), 0.5, recess, T, 4.05);
    k.cyl(2.1, 0.9, silver, w * 0.02, 0, 4.5, T); k.flat(2.6, 0.55, 0.3, k.pit, w * 0.02, 0, 5, T);
    k.box(1.6, h - 2, 150, rail, -w / 2 + 1, 0, -79, T); k.box(1.6, h - 2, 150, rail, w / 2 - 1, 0, -79, T); k.box(w - 3, 1, 150, rail, 0, -h / 2 + 1, -79, T);
    if (disk) {
      k.box(w - 4, h - 3, 146, drive, 0, 0.3, -80, T); k.box(w - 6, 1, 60, pcb, 0, -h / 2 + 1.6, -116, T);
      const key = `${disk.vendor}|${disk.model}|${disk.nominalTb}`; let mat = labels.get(key); if (!mat) { mat = diskLabel(k, disk); labels.set(key, mat); }
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w - 4, 146), mat); l.rotation.x = -Math.PI / 2; l.position.set(0, h / 2 - 1.15, -80); T.add(l);
    }
    out.leds.push([k.led(G, mmX(ledPx[slot - 1]), LY, disk && !disk.ok ? LED_AMBER : LED_GREEN, 1.3, 1.3, 1.45), !disk ? "off" : disk.ok ? "disk" : "alarm", slot]);
    out.bays.push({ slot, x, y, w, h, tray: T, hasDisk: !!disk, z: 0 });
  }));
  out.leds.push([k.led(G, mmX(144), LY, anyBad ? LED_AMBER : LED_GREEN, 1.3, 1.3, 1.45), "on", 0], [k.led(G, mmX(166.5), LY, LED_AMBER, 1.3, 1.3, 1.45), anyBad ? "alarm" : "off", 0], [k.led(G, mmX(76), LY, LED_BLUE, 1.3, 1.3, 1.45), "on", 0]);
}

/* ── Dell PowerEdge R450 (1U): หน้ากากหกเหลี่ยมใหญ่ 5 ช่องชนกันที่มุม (ชิ้นงานจริง มีตะแกรงละเอียดด้านหลัง) · ถาดดิสก์ 2.5 นิ้ว 2×4 ปุ่มปลดสีส้ม
   · กุญแจหน้ากาก โลโก้ DELL จอ LCD (ชื่อเครื่อง) · โมดูลซ้ายมีไฟสถานะฟ้า · โมดูลขวามีปุ่มเปิดปิด USB และ VGA · ฝาเครื่องสีเงิน ── */
function buildR450(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const H = faceHeight(1), BW = 190.3, HH = 19.1;
  const lidMat = k.tex(0xc3c7cc, 0.8, 0.36, k.brushB, 0.1), chrome = k.std(0xdfe3e7, 1, 0.16);
  const plate = k.rectShape(482, H); plate.holes.push(k.rectPath(0, 0, BW * 2, 40.6), k.rectPath(-205, 0, 18, 20), k.rectPath(221.5, 2.6, 13.2, 5.8), k.rectPath(221.5, -4.6, 7.6, 3));
  k.extrude(plate, 1.2, k.black, G); k.shell(G, H, lidMat, 420);
  k.flat(17, 19, 0.4, k.std(0x0b0c0d, 0.2, 0.7), -205, 0, -1.2, G); k.box(12, 4.6, 6, k.std(0x8d949c, 0.9, 0.3), 221.5, 2.6, -3, G); k.box(10, 1.2, 5, k.std(0xe6e8ea, 0, 0.5), 221.5, 3.4, -2.2, G);
  const carrier = k.tex(0x25272b, 0.5, 0.5, k.speckB, 0.08), orange = k.std(0xf07a22, 0, 0.45), bayLed = k.std(0x35d07f, 0, 0.4, { emissive: 0x35d07f, emissiveIntensity: 0.9 });
  for (const cy of [9.2, -9.2]) for (const cx of [-146, -64, 18, 100]) { k.box(78, 16.6, 8, carrier, cx, cy, -4.2, G); k.cyl(2.3, 1.2, orange, cx - 33, cy, 0.4, G); for (let i = 0; i < 9; i++) k.flat(1.5, 11, 0.4, k.pit, cx - 20 + i * 5.6, cy, -0.1, G); k.flat(1.2, 1.2, 0.4, bayLed, cx + 34, cy + 4, 0, G); }
  k.box(47, 35, 4, carrier, 165.5, 0, -2.2, G); for (let i = 0; i < 7; i++) k.flat(1.5, 27, 0.4, k.pit, 148 + i * 5.8, 0, -0.1, G);
  /* ตะแกรงละเอียดหลังหน้ากาก */
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(BW * 2, 41), new THREE.MeshStandardMaterial({ transparent: true, metalness: 0.55, roughness: 0.5, map: k.canvasTex(3044, 328, (g, w, h) => { g.fillStyle = "rgba(17,18,20,.8)"; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "destination-out"; for (let r = 0; r * 9 < h + 9; r++) for (let x = r % 2 ? 5.2 : 0; x < w + 10; x += 10.4) { g.beginPath(); g.arc(x, r * 9, 3.1, 0, 7); g.fill(); } }) })); m.position.z = 2.7; G.add(m); }
  /* โครงหน้ากาก: หกเหลี่ยม 5 ช่อง + สามเหลี่ยมบนล่างระหว่างช่อง */
  const bez = k.rrShape(BW * 2, 42.4, 1.6), cxs = [-153.5, -76.75, 0, 76.75, 153.5], add = (pts: number[][]) => bez.holes.push(k.polyPath(k.inset(pts, 1.7)));
  for (const cx of cxs) add([[cx - 38.37, 0], [cx - 24.3, HH], [cx + 24.3, HH], [cx + 38.37, 0], [cx + 24.3, -HH], [cx - 24.3, -HH]]);
  for (let i = 0; i < 4; i++) for (const sy of [1, -1]) add([[cxs[i] + 24.3, sy * HH], [cxs[i + 1] - 24.3, sy * HH], [cxs[i] + 38.37, 0]]);
  for (const sx of [1, -1]) for (const sy of [1, -1]) add([[sx * (BW - 1.4), sy * HH], [sx * (153.5 + 24.3), sy * HH], [sx * (BW - 1.4), sy * 3.2]]);
  k.extrude(bez, 5.5, k.tex(0x9aa0a7, 0.8, 0.34, k.brushE, 0.08), G, 3);
  k.cyl(4.3, 2.6, chrome, -169, 0, 4.4, G); k.cyl(2.6, 0.5, k.std(0x6f757c, 0.9, 0.35), -169, 0, 5.9, G); k.flat(0.7, 3.4, 0.3, k.pit, -169, 0, 6.25, G);
  k.cyl(8.6, 1.4, chrome, 0, 0, 3.8, G); k.cyl(7.7, 1.6, k.gloss(0x0b0c0e, 0.22), 0, 0, 3.9, G);
  k.extrude(k.rrShape(113, 15.6, 1.6, 119.75, 10.4), 1.6, k.gloss(0x0b0c0e, 0.2), G, 7.6);
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(36, 5), new THREE.MeshBasicMaterial({ map: k.canvasTex(576, 80, (g, w, h) => { g.fillStyle = "#0a2a66"; g.fillRect(0, 0, w, h); g.fillStyle = "#bfe0ff"; g.font = "600 46px Consolas, 'Courier New', monospace"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(cut(d.name, 18), 22, h / 2 + 2); }) })); m.position.set(139, 10.4, 9.28); G.add(m); }
  k.print(G, 482, H, (g, T) => {
    g.strokeStyle = "#e8ebee"; g.lineWidth = 0.55; g.beginPath(); g.arc(0, 0, 6.2, 0, 7); g.stroke(); T("D", -3.55, 0, 4.1, "#e8ebee", "center", "700"); T("LL", 2.75, 0, 4.1, "#e8ebee", "center", "700");
    g.save(); g.translate(-0.55, 0); g.rotate(-0.5); g.font = "700 4.1px Arial, sans-serif"; g.fillStyle = "#e8ebee"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("E", 0, 0); g.restore();
    g.lineWidth = 0.5; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#cfd4d9"; g.beginPath(); g.moveTo(101, -12); g.lineTo(99.4, -10.4); g.lineTo(101, -8.8); g.moveTo(106.6, -10.2); g.lineTo(108, -8.9); g.lineTo(110.6, -11.9); g.moveTo(116, -12); g.lineTo(117.6, -10.4); g.lineTo(116, -8.8); g.stroke();
  }, 9.26);
  k.cyl(3.5, 1.6, k.std(0x202226, 0.4, 0.45), 221.5, 14.7, 2, G);
  k.box(17.5, 8.6, 3, k.std(0x1f4fb5, 0.1, 0.5), 218, -14.2, 2.6, G); k.flat(13.6, 5.2, 0.4, k.pit, 218, -14.2, 4.15, G); for (const sx of [-1, 1]) k.cyl(1.6, 3.4, k.std(0xaab0b7, 0.9, 0.3), 218 + sx * 11.2, -14.2, 2.8, G);
  k.print(G, 482, H, (g, T) => { T("PowerEdge R450", -230, -16.4, 1.9, "#aab0b7", "left", "500"); g.strokeStyle = "#aab0b7"; g.lineWidth = 0.3; g.beginPath(); g.arc(212.4, -14.7, 1.4, -0.95, Math.PI + 0.95); g.moveTo(212.4, -16.7); g.lineTo(212.4, -14.9); g.stroke(); T("iDRAC", 233, 4.6, 1.5, "#aab0b7", "center", "500"); });
  /* ฝาเครื่อง: ช่องระบายและสติกเกอร์ */
  { const m = k.print(G, 430, 150, (g) => {
      g.fillStyle = "rgba(20,22,25,.85)"; for (let r = 0; r < 4; r++) for (let x = -75; x < 185; x += 5.5) g.fillRect(x, r * 5.5, 3.25, 2.25);
      for (let r = 0; r < 3; r++) for (let x = -185; x < -107; x += 5.5) g.fillRect(x, 5.5 + r * 5.5, 3.25, 2.25);
      g.fillStyle = "#f4f5f6"; g.fillRect(-25, 42.5, 37.5, 16); g.fillRect(17.5, 42.5, 27.5, 16); g.fillRect(50, 42.5, 50, 16); g.fillStyle = "#d9772b"; g.fillRect(17.5, 42.5, 27.5, 3.5); g.fillStyle = "#111418"; for (let i = 0; i < 16; i++) g.fillRect(-22 + i * 2, 46, i % 3 ? 0.75 : 1.25, 9.5);
    }); m.rotation.x = -Math.PI / 2; m.position.set(0, H / 2 + 0.3, -75); }
  out.leds.push([k.led(G, -219.2, 0.3, LED_BLUE, 1.4, 8.4, 1.4), "hb", 0], [k.led(G, 221.5, 14.7, LED_GREEN, 2, 2, 3.1), "on", 0]);
}

/** ขนาดของอุปกรณ์ทรงตั้งที่วางข้างตู้ (มม.) — หน้าเครื่องอยู่ที่ z = 0 ตัวเครื่องยื่นไปด้านหลัง */
export const TOWER_SIZE = { "ups-tower": { W: 190, H: 288, D: 420 }, tower: { W: 180, H: 300, D: 400 } } as const;

/* ── UPS Syndome HE-xK-IoT ทรงตั้ง: แผงบนดำเงา มีจอ LCD และปุ่ม 5 ปุ่ม · ตะแกรงระบายเป็นรูเจาะจริงเรียงสลับแถว · เส้นโครเมียมสองข้าง · ป้าย SYNDOME
   สัดส่วนวัดจากรูป HE-1K (145×220 มม.) แล้วขยายเท่ากันทั้งหน้าเป็นขนาดของ HE-3K · จอไม่แสดงตัวเลข เพราะระบบยังไม่ได้อ่านค่าจาก UPS ── */
function buildUpsTower(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const size = TOWER_SIZE["ups-tower"], S = size.W / 145, FZ = 200;
  const I = new THREE.Group(); I.scale.set(S, S, 1); I.position.z = -(FZ + 4); G.add(I);
  const plastic = k.tex(0x0b0c0d, 0.1, 0.5, k.speckE, 0.06), chrome = k.std(0xdfe3e7, 1, 0.14);
  const modelName = (/he-?\d+k[a-z-]*/i.exec(d.modelText)?.[0] ?? "HE-IoT").replace(/iot/i, "IoT").replace(/^he/i, "HE");
  k.box(145, 220, size.D - 4, k.blackB, 0, 0, FZ - 2 - (size.D - 4) / 2, I); k.flat(114, 134, 0.4, k.pit, 1, -35, 198.3, I);
  const front = k.rrShape(145, 220, 5);
  for (let r = 0; r < 13; r++) for (let c = 0; c < 22; c++) { const x = -52.5 + c * 5 + (r % 2 ? 2.5 : 0), y = 26 - r * 10; if (Math.abs(x - 1) < 29 && y < -70 && y > -91) continue; front.holes.push(k.rrShape(2.8, 7.9, 0.9, x, y)); }
  k.extrude(front, 2, plastic, I, FZ - 0.4);
  k.extrude(k.rrShape(120, 68, 2.5, 1, 66), 1.2, k.gloss(0x08090a, 0.18), I, FZ + 1.6);
  for (const x of [-59.8, 61.8]) k.box(1.2, 204, 0.9, chrome, x, 0, FZ + 1.9, I);
  { const W = 46, Hh = 27.1, m = k.print(I, W, Hh, (g) => {
      const bg = g.createLinearGradient(0, -Hh / 2, 0, Hh / 2); bg.addColorStop(0, "#c9ccf7"); bg.addColorStop(1, "#aab0ea"); g.fillStyle = bg; g.fillRect(-W / 2, -Hh / 2, W, Hh);
      const ink = "#1d2147"; g.fillStyle = ink; g.strokeStyle = ink; g.textBaseline = "middle"; g.textAlign = "center";
      g.lineWidth = 0.22; for (const x of [-7.4, 7.6]) { g.beginPath(); g.moveTo(x, -Hh / 2 + 2.4); g.lineTo(x, Hh / 2 - 2.4); g.stroke(); }
      const col = (cx: number, head: string, unit: string) => { g.font = "600 2.5px Arial, sans-serif"; g.fillText(head, cx, -9); g.font = "700 7.4px Consolas, 'Courier New', monospace"; g.fillText("--", cx, -0.2); g.font = "600 2.9px Arial, sans-serif"; g.fillText(unit, cx, 8); };
      col(-15.1, "Battery", "Min"); col(0.1, "Load", "%"); col(15.3, "Input", "V");
    }, FZ + 2.95, false); m.position.set(0.2, 72.05, FZ + 2.95); }
  const rubber = k.std(0x1b1d20, 0, 0.75);
  for (const x of [-24.4, -11.3, 0.6, 12.5, 24.4]) k.extrude(k.rrShape(10.7, 5.2, 1.6, x, 42), 1.1, rubber, I, FZ + 2.8);
  k.extrude(k.rrShape(50, 11.5, 1.2, 1, -80.5), 0.9, k.tex(0xc4c9ce, 0.9, 0.3, k.brushE, 0.1), I, FZ + 1.6);
  k.print(I, 145, 220, (g, T) => {
    const w = "#d9dde2"; g.strokeStyle = "#35d07f"; g.lineWidth = 0.55; g.lineCap = "round"; g.beginPath(); g.moveTo(-22.1, -92.8); g.bezierCurveTo(-20.7, -95.2, -18, -90.4, -16.5, -92.8); g.stroke();
    g.strokeStyle = w; g.lineWidth = 0.4; g.strokeRect(-9.4, -94.4, 5.2, 3.2); g.fillStyle = w; g.fillRect(-4.2, -93.5, 0.7, 1.4); g.fillRect(-8.9, -93.9, 3, 2.2);
    T("ESC", -24.4, 42, 2.3, w, "center", "700");
    g.strokeStyle = w; g.lineWidth = 0.5; g.lineJoin = "round"; g.beginPath(); g.moveTo(-13.1, -41.2); g.lineTo(-11.3, -43); g.lineTo(-9.5, -41.2); g.moveTo(-1.2, -42.8); g.lineTo(0.6, -41); g.lineTo(2.4, -42.8); g.stroke();
    g.beginPath(); g.moveTo(14.3, -43.2); g.lineTo(14.3, -41.6); g.lineTo(10.9, -41.6); g.moveTo(12.1, -42.8); g.lineTo(10.9, -41.6); g.lineTo(12.1, -40.4); g.stroke();
    g.beginPath(); g.arc(24.4, -41.8, 1.5, -0.95, Math.PI + 0.95); g.moveTo(24.4, -44); g.lineTo(24.4, -42); g.stroke();
    T(`ONLINE UPS  ·  ${modelName}`, 1, 36.2, 1.9, "#8f969e", "center", "500");
    T("SYNDOME", 1, -80.6, 5.6, "#17191c", "center", "900");
  }, FZ + 3.98);
  out.leds.push([k.led(I, -19.3, 92.8, LED_GREEN, 1.2, 1.2, FZ + 3.1), "on", 0]);
}

/* ── อุปกรณ์อื่นที่วางข้างตู้: กล่องตั้งพื้นสีดำ มีช่องระบายด้านล่าง รหัสทรัพย์สินและชื่อเครื่องพิมพ์ด้านบน ── */
function buildTower(k: Kit, G: THREE.Group, d: SceneDevice, out: Built) {
  const { W, H, D } = TOWER_SIZE.tower;
  k.box(W, H, D - 2, k.blackB, 0, 0, -1 - (D - 2) / 2, G);
  const front = k.rrShape(W, H, 4);
  for (let r = 0; r < 12; r++) for (let c = 0; c < 14; c++) front.holes.push(k.rrShape(7.4, 2.4, 1, -61 + c * 9.4, -H / 2 + 22 + r * 6));
  k.extrude(front, 2, k.black, G, -1); k.flat(W - 30, 80, 0.4, k.pit, 0, -H / 2 + 55, -1.6, G);
  k.print(G, W, H, (g, T) => { T(d.assetId, 0, H / 2 - 40, 9, "#e8ebee", "center", "700"); T(cut(d.name, 26), 0, H / 2 - 54, 5, "#aab0b7", "center", "500"); }, 1.1);
  out.leds.push([k.led(G, 0, H / 2 - 18, LED_GREEN, 2.2, 2.2, 1.3), "on", 0]);
}

/** สร้างอุปกรณ์หนึ่งชิ้นลงในกลุ่ม G (กึ่งกลางหน้าเครื่องอยู่ที่จุดกำเนิดของ G) */
export function buildDevice(k: Kit, G: THREE.Group, d: SceneDevice): Built {
  const out: Built = { leds: [], bays: [] };
  switch (d.model) {
    case "fortigate-120g": buildFortigate(k, G, d, out); k.screws(G, faceHeight(1)); break;
    case "ruijie-nbs-24gt4": buildRuijie(k, G, d, out); k.screws(G, faceHeight(1)); break;
    case "synology-rs1221": buildNas(k, G, d, out); break;
    case "dell-r450": buildR450(k, G, d, out); break;
    case "patch-panel": buildPatchPanel(k, G); k.screws(G, faceHeight(1)); break;
    case "cable-manager": buildCableManager(k, G); k.screws(G, faceHeight(1)); break;
    case "fiber-panel": buildFiberPanel(k, G, out); k.screws(G, faceHeight(1)); break;
    case "router": buildRouter(k, G, d, out); k.screws(G, faceHeight(1)); break;
    case "ups-tower": buildUpsTower(k, G, d, out); break;
    case "tower": buildTower(k, G, d, out); break;
    case "switch": buildSwitch(k, G, d, out); k.screws(G, faceHeight(d.heightU)); break;
    default: buildBlank(k, G, d, out); k.screws(G, faceHeight(d.heightU));
  }
  return out;
}
