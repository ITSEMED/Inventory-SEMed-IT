import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  IPAM_ASSIGNABLE, buildIpamModel, ipamPercent, parseIpv4, usedInBlock,
  type IpamAgentEntry, type IpamRegEntry,
} from "./ipam.pure";

const reg = (octet: number, assetPk: number): IpamRegEntry => ({
  octet, assetPk, assetId: String(11000 + assetPk), label: `AP-${assetPk}`, kind: "Access Point", model: "Reyee", location: "", port: null, mac: "",
});
const agent = (octet: number, assetPk: number): IpamAgentEntry => ({
  octet, assetPk, deviceId: assetPk, assetId: String(15000 + assetPk), hostname: `PC-${assetPk}`, location: "", mac: "", dhcp: true, seenLabel: "8 ต.ค. 15:00", seenAt: 1,
});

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

describe("buildIpamModel", () => {
  it("วงว่าง: แจกได้ 252 ช่วงเดียว .2–.253 และสงวน 4 ช่อง", () => {
    const m = buildIpamModel({ reg: [], agent: [] }, true);
    assert.equal(IPAM_ASSIGNABLE, 252);
    assert.deepEqual(m.ranges, [[2, 253]]);
    assert.deepEqual(m.counts, { reg: 0, agent: 0, check: 0, free: 252, sys: 4 });
    assert.equal(m.used, 0);
    assert.equal(m.firstFree, 2);
    assert.deepEqual([0, 1, 254, 255].map((o) => m.cells[o].state), ["sys", "sys", "sys", "sys"]);
  });

  it("ช่วงว่างตัดรอบ address ที่มีเครื่อง และ IP ว่างตัวแรกข้ามช่องที่ใช้แล้ว", () => {
    const m = buildIpamModel({ reg: [reg(2, 1), reg(3, 2), reg(10, 3)], agent: [] }, true);
    assert.deepEqual(m.ranges, [[4, 9], [11, 253]]);
    assert.equal(m.firstFree, 4);
    assert.equal(m.used, 3);
  });

  it("Agent เห็นเครื่องที่ทะเบียนไม่มี = agent และนับว่าใช้แล้ว", () => {
    const m = buildIpamModel({ reg: [reg(30, 1)], agent: [agent(72, 9)] }, true);
    assert.equal(m.cells[72].state, "agent");
    assert.equal(m.used, 2);
  });

  it("ปิดชั้น Agent แล้ว address นั้นกลับเป็นว่าง", () => {
    const m = buildIpamModel({ reg: [reg(30, 1)], agent: [agent(72, 9), agent(30, 9)] }, false);
    assert.equal(m.cells[72].state, "free");
    assert.equal(m.cells[30].state, "reg");
    assert.equal(m.used, 1);
  });

  it("Agent เห็นเครื่องอื่นที่ IP ของทะเบียน = ต้องตรวจ · เห็นเครื่องเดียวกัน = ตรงกัน", () => {
    const m = buildIpamModel({ reg: [reg(34, 1), reg(35, 2)], agent: [agent(34, 9), agent(35, 2)] }, true);
    assert.equal(m.cells[34].state, "check");
    assert.equal(m.cells[35].state, "reg");
    assert.equal(m.counts.check, 1);
    assert.equal(m.used, 2);
  });

  it("ทะเบียนให้ IP เดียวกันสองเครื่อง = ต้องตรวจ และเก็บครบทั้งสองเครื่อง", () => {
    const m = buildIpamModel({ reg: [reg(40, 1), reg(40, 2)], agent: [] }, true);
    assert.equal(m.cells[40].state, "check");
    assert.equal(m.cells[40].regs.length, 2);
    assert.equal(m.used, 1);
  });

  it("เครื่องที่อยู่บน .1 หรือ .0 ยังนับเป็นเครื่อง ไม่ถูกกลืนเป็นช่องสงวน", () => {
    const m = buildIpamModel({ reg: [reg(1, 1)], agent: [] }, true);
    assert.equal(m.cells[1].state, "reg");
    assert.equal(m.counts.sys, 3);
    assert.deepEqual(m.ranges, [[2, 253]]);
  });

  it("วงเต็ม: ไม่มี IP ว่าง", () => {
    const all = Array.from({ length: 252 }, (_, i) => reg(i + 2, i + 1));
    const m = buildIpamModel({ reg: all, agent: [] }, true);
    assert.equal(m.firstFree, null);
    assert.deepEqual(m.ranges, []);
    assert.equal(ipamPercent(m.used), 100);
  });
});

describe("usedInBlock", () => {
  it("นับเฉพาะ address ที่มีเครื่องในบล็อก ไม่นับช่องสงวน", () => {
    const m = buildIpamModel({ reg: [reg(30, 1), reg(31, 2), reg(32, 3)], agent: [agent(20, 9)] }, true);
    assert.equal(usedInBlock(m, 0, 32), 3);
    assert.equal(usedInBlock(m, 32, 64), 1);
    assert.equal(usedInBlock(m, 224, 256), 0);
  });
});
