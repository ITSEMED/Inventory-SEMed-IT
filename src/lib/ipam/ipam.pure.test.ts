import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildIpamModel, ipamPercent, normalizeIpamMac, parseIpamBulk, parseIpv4, parsePrefix, usedInBlock, validateIpamNetwork, validateIpamReservation,
  type IpamAgentEntry, type IpamRegEntry, type IpamResEntry, type IpamScanEntry, type IpamSubnet,
} from "./ipam.pure";

const reg = (octet: number, assetPk: number): IpamRegEntry => ({
  octet, assetPk, assetId: String(11000 + assetPk), label: `AP-${assetPk}`, kind: "Access Point", model: "Reyee", location: "", port: null, mac: "",
});
const agent = (octet: number, assetPk: number): IpamAgentEntry => ({
  octet, assetPk, deviceId: assetPk, assetId: String(15000 + assetPk), hostname: `PC-${assetPk}`, location: "", mac: "", dhcp: true, seenLabel: "8 ต.ค. 15:00", seenAt: 1,
});
const res = (octet: number, mac = ""): IpamResEntry => ({ id: octet, octet, purpose: `ใช้ ${octet}`, mac, location: "", note: "", createdBy: "", createdLabel: "" });
const scan = (octet: number, mac = "AA:BB:CC:DD:EE:01"): IpamScanEntry => ({ octet, hostname: "", mac, vendor: "", ports: [], label: "", seenLabel: "", seenAt: 1 });
type Net = Pick<IpamSubnet, "reg" | "res" | "agent" | "scan" | "gateway" | "dhcp">;
const net = (p: Partial<Net> = {}): Net => ({ reg: [], res: [], agent: [], scan: [], gateway: 1, dhcp: null, ...p });
const ALL = { agent: true, scan: true };

describe("parseIpv4", () => {
  it("แยกวง /24 กับเลขท้าย และตัดช่องว่าง", () => {
    assert.deepEqual(parseIpv4(" 192.168.1.30 "), { subnet: "192.168.1", octet: 30 });
  });
  it("คืน null เมื่อไม่ใช่ IPv4 ที่ถูกรูป", () => {
    for (const bad of [null, undefined, "", "192.168.1", "192.168.1.256", "192.168.1.x", "1.2.3.4.5", "192.168.1.-1"]) {
      assert.equal(parseIpv4(bad), null, String(bad));
    }
  });
});

describe("parsePrefix", () => {
  it("รับ 3 ชุด / .0 / .0/24", () => {
    for (const s of ["192.168.5", "192.168.5.0", "192.168.5.0/24", " 192.168.5 "]) assert.equal(parsePrefix(s), "192.168.5", s);
  });
  it("ผิดรูป → null", () => {
    for (const s of ["", "192.168", "192.168.256", "192.168.05", "192.168.5.1", "a.b.c"]) assert.equal(parsePrefix(s), null, s);
  });
});

describe("normalizeIpamMac", () => {
  it("รูปแบบต่าง ๆ → AA:BB:CC:DD:EE:FF · ว่าง → '' · ผิด → null", () => {
    assert.equal(normalizeIpamMac("aa-bb-cc-dd-ee-ff"), "AA:BB:CC:DD:EE:FF");
    assert.equal(normalizeIpamMac("AABB.CCDD.EEFF"), "AA:BB:CC:DD:EE:FF");
    assert.equal(normalizeIpamMac("  "), "");
    assert.equal(normalizeIpamMac("AA:BB:CC"), null);
  });
});

describe("buildIpamModel", () => {
  it("วงว่าง: Gateway .1 สงวน แจกได้ 253 ช่วงเดียว .2–.254", () => {
    const m = buildIpamModel(net(), ALL);
    assert.equal(m.capacity, 253);
    assert.deepEqual(m.ranges, [[2, 254]]);
    assert.equal(m.counts.sys, 3);
    assert.equal(m.counts.free, 253);
    assert.equal(m.firstFree, 2);
    assert.deepEqual([0, 1, 255].map((o) => m.cells[o].state), ["sys", "sys", "sys"]);
  });

  it("Gateway ที่ตั้งเอง (.254) ย้ายช่องสงวน", () => {
    const m = buildIpamModel(net({ gateway: 254 }), ALL);
    assert.equal(m.cells[1].state, "free");
    assert.equal(m.cells[254].state, "sys");
    assert.equal(m.firstFree, 1);
  });

  it("ช่วง DHCP ไม่นับเป็นว่าง และ IP ว่างตัวแรกข้ามช่วงนี้", () => {
    const m = buildIpamModel(net({ dhcp: [2, 100] }), ALL);
    assert.equal(m.cells[50].state, "pool");
    assert.equal(m.counts.pool, 99);
    assert.equal(m.firstFree, 101);
    assert.equal(m.used, 0);
  });

  it("ช่วงว่างตัดรอบ address ที่มีเครื่อง", () => {
    const m = buildIpamModel(net({ reg: [reg(2, 1), reg(3, 2), reg(10, 3)] }), ALL);
    assert.deepEqual(m.ranges, [[4, 9], [11, 254]]);
    assert.equal(m.used, 3);
  });

  it("กรอกเอง = res นับว่าใช้แล้ว · สแกนเห็นที่ IP เดียวกันยังเป็น res", () => {
    const m = buildIpamModel(net({ res: [res(20, "aa:bb:cc:dd:ee:01")], scan: [scan(20, "AA-BB-CC-DD-EE-01")] }), ALL);
    assert.equal(m.cells[20].state, "res");
    assert.equal(m.used, 1);
  });

  it("MAC ที่กรอกเองไม่ตรงกับที่สแกนเห็น = ต้องตรวจ", () => {
    const m = buildIpamModel(net({ res: [res(20, "AA:BB:CC:DD:EE:02")], scan: [scan(20)] }), ALL);
    assert.equal(m.cells[20].state, "check");
  });

  it("ทะเบียน + กรอกเองที่ IP เดียวกัน = ต้องตรวจ · กรอกเอง + Agent เห็น = ต้องตรวจ", () => {
    const m = buildIpamModel(net({ reg: [reg(30, 1)], res: [res(30), res(31)], agent: [agent(31, 9)] }), ALL);
    assert.equal(m.cells[30].state, "check");
    assert.equal(m.cells[31].state, "check");
  });

  it("กรอกเองที่ Gateway = res ไม่ถูกกลืนเป็นช่องสงวน", () => {
    const m = buildIpamModel(net({ res: [res(1)] }), ALL);
    assert.equal(m.cells[1].state, "res");
    assert.equal(m.counts.sys, 2);
  });

  it("สแกนเห็นเครื่องที่ไม่มีเจ้าของ = scan · ปิดชั้นสแกนแล้วกลับเป็นว่าง", () => {
    assert.equal(buildIpamModel(net({ scan: [scan(40)] }), ALL).cells[40].state, "scan");
    assert.equal(buildIpamModel(net({ scan: [scan(40)] }), { agent: true, scan: false }).cells[40].state, "free");
  });

  it("Agent เห็นเครื่องที่ทะเบียนไม่มี = agent · ปิดชั้น Agent แล้วกลับเป็นว่าง", () => {
    assert.equal(buildIpamModel(net({ agent: [agent(72, 9)] }), ALL).cells[72].state, "agent");
    assert.equal(buildIpamModel(net({ agent: [agent(72, 9)] }), { agent: false, scan: true }).cells[72].state, "free");
  });

  it("Agent เห็นเครื่องอื่นที่ IP ของทะเบียน = ต้องตรวจ · เห็นเครื่องเดียวกัน = ตรงกัน", () => {
    const m = buildIpamModel(net({ reg: [reg(34, 1), reg(35, 2)], agent: [agent(34, 9), agent(35, 2)] }), ALL);
    assert.equal(m.cells[34].state, "check");
    assert.equal(m.cells[35].state, "reg");
  });

  it("ทะเบียนให้ IP เดียวกันสองเครื่อง = ต้องตรวจ และเก็บครบทั้งสองเครื่อง", () => {
    const m = buildIpamModel(net({ reg: [reg(40, 1), reg(40, 2)] }), ALL);
    assert.equal(m.cells[40].state, "check");
    assert.equal(m.cells[40].regs.length, 2);
    assert.equal(m.used, 1);
  });

  it("วงเต็ม: ไม่มี IP ว่าง 100%", () => {
    const all = Array.from({ length: 253 }, (_, i) => reg(i + 2, i + 1));
    const m = buildIpamModel(net({ reg: all }), ALL);
    assert.equal(m.firstFree, null);
    assert.equal(ipamPercent(m), 100);
  });
});

describe("usedInBlock", () => {
  it("นับเฉพาะ address ที่ใช้แล้วในบล็อก", () => {
    const m = buildIpamModel(net({ reg: [reg(30, 1), reg(31, 2)], res: [res(32)], scan: [scan(20)] }), ALL);
    assert.equal(usedInBlock(m, 0, 32), 3);
    assert.equal(usedInBlock(m, 32, 64), 1);
    assert.equal(usedInBlock(m, 224, 256), 0);
  });
});

describe("validateIpamNetwork", () => {
  const base = { siteId: 3, prefix: "192.168.5.0/24", name: " คลินิก ", vlan: "", gateway: "", dhcpFrom: "", dhcpTo: "", note: "" };
  it("ค่าว่างได้ค่าตั้งต้น", () => {
    const r = validateIpamNetwork(base);
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value, { siteId: 3, prefix: "192.168.5", name: "คลินิก", vlan: null, gatewayOctet: 1, dhcpFrom: null, dhcpTo: null, note: null });
  });
  it("ฟ้องวงผิด VLAN เกิน Gateway เกิน และช่วง DHCP ไม่ครบ/กลับด้าน", () => {
    const r = validateIpamNetwork({ ...base, prefix: "10.0", vlan: "5000", gateway: "255", dhcpFrom: "100" });
    assert.ok(!r.ok);
    if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["dhcp", "gateway", "prefix", "vlan"]);
    const r2 = validateIpamNetwork({ ...base, dhcpFrom: "200", dhcpTo: "100" });
    assert.ok(!r2.ok);
  });
});

describe("validateIpamReservation", () => {
  it("ต้องมีเลขท้าย 1–254 และใช้สำหรับ · MAC ผิดรูปฟ้อง", () => {
    const r = validateIpamReservation({ octet: "0", purpose: " ", mac: "xx", location: "", note: "" });
    assert.ok(!r.ok);
    if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["mac", "octet", "purpose"]);
  });
  it("ค่าถูกต้องตัดช่องว่างและจัดรูป MAC", () => {
    const r = validateIpamReservation({ octet: "2", purpose: " Server Express บัญชี ", mac: "aa-bb-cc-dd-ee-ff", location: "", note: "" });
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value, { octet: 2, purpose: "Server Express บัญชี", mac: "AA:BB:CC:DD:EE:FF", location: null, note: null });
  });
});

describe("parseIpamBulk", () => {
  it("รับ IP เต็ม/เลขท้าย · MAC ต่อท้าย · ฟ้องบรรทัดที่ผิด", () => {
    const out = parseIpamBulk("192.168.1.2 Server Express บัญชี\n\n8 คอมพิวเตอร์ lab, aa-bb-cc-dd-ee-ff\n192.168.2.9 ผิดวง\n300 เกิน\nไม่มีเลข\n8 ซ้ำ\n9", "192.168.1");
    assert.deepEqual(out.map((x) => [x.octet, x.purpose, x.mac, x.error]), [
      [2, "Server Express บัญชี", "", ""],
      [8, "คอมพิวเตอร์ lab", "AA:BB:CC:DD:EE:FF", ""],
      [null, "ผิดวง", "", "ไม่อยู่ในวงนี้"],
      [null, "เกิน", "", "เลขท้ายต้องเป็น 1–254"],
      [null, "", "", "ไม่มี IP นำหน้า"],
      [null, "ซ้ำ", "", "ซ้ำในรายการที่วาง"],
      [null, "", "", "ไม่มี IP นำหน้า"],
    ]);
  });
});
