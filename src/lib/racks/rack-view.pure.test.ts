import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PORT_PRESETS, buildElevation, buildFaceplate, collapsePortRows, countPorts, defaultPreset, deviceFace, emptyPort, isRecordedPort, portMatches, rackLed,
  type RackDeviceView, type RackPort,
} from "./rack-view.pure";

const port = (n: number, over: Partial<RackPort> = {}): RackPort => ({ ...emptyPort(n), ...over });
const dev = (id: number, startU: number, heightU = 1): RackDeviceView => ({ id, assetPk: id * 10, assetId: String(13000 + id), name: `Switch ${id}`, kind: "อุปกรณ์เครือข่าย", startU, heightU, ports: [] });

describe("isRecordedPort / defaultPreset", () => {
  it("แถวที่เกิดจากการลากสลับตำแหน่งอย่างเดียวไม่นับว่าบันทึกแล้ว", () => {
    assert.equal(isRecordedPort(port(25, { slotIndex: 24 })), false);
    assert.equal(isRecordedPort(port(1, { status: "in_use" })), true);
    assert.equal(isRecordedPort(port(2, { wallJack: "A-02" })), true);
  });

  it("เลือกรูปแบบเล็กสุดที่ครอบพอร์ตที่มีข้อมูล และไม่ขยายเพราะแถวว่างเปล่า", () => {
    assert.deepEqual(defaultPreset([]), PORT_PRESETS[0]);
    assert.equal(defaultPreset([port(1, { status: "in_use" }), port(25, { slotIndex: 24 }), port(26, { slotIndex: 25 })]).total, 24);
    assert.equal(defaultPreset([port(27, { status: "in_use" })]).total, 28);
    assert.equal(defaultPreset([port(60, { status: "faulty" })]).total, 52);
  });
});

describe("buildFaceplate", () => {
  it("เติมพอร์ตที่ยังไม่มีแถวให้ครบ และจัดกลุ่มละ 4 ตามเลขพอร์ต", () => {
    const f = buildFaceplate([port(1, { status: "in_use" })], PORT_PRESETS[1]);
    assert.equal(f.cells.length, 28);
    assert.equal(f.groups.length, 6);
    assert.deepEqual(f.groups[0].map((p) => p.portNumber), [1, 2, 3, 4]);
    assert.deepEqual(f.sfp.map((p) => p.portNumber), [25, 26, 27, 28]);
    assert.equal(f.sfpNumbers.has(25), true);
  });

  it("ตำแหน่งที่ลากสลับแล้วกำหนดว่าพอร์ตไหนอยู่ช่อง SFP", () => {
    // สลับพอร์ต 1 กับ 25: พอร์ต 1 ไปอยู่ตำแหน่ง SFP ช่องแรก
    const f = buildFaceplate([port(1, { slotIndex: 24 }), port(25, { slotIndex: 0 })], PORT_PRESETS[1]);
    assert.equal(f.groups[0][0].portNumber, 25);
    assert.equal(f.sfp[0].portNumber, 1);
  });
});

describe("countPorts / rackLed", () => {
  it("นับตามสถานะ", () => {
    assert.deepEqual(countPorts([port(1, { status: "in_use" }), port(2), port(3, { status: "faulty" })]), { in_use: 1, empty: 1, faulty: 1 });
  });

  it("ไฟสถานะของตู้", () => {
    const use = (n: number) => Array.from({ length: n }, (_, i) => port(i + 1, { status: "in_use" }));
    assert.equal(rackLed([]), "idle");
    assert.equal(rackLed(use(5)), "ok");
    assert.equal(rackLed([...use(19), port(20, { status: "faulty" })]), "warn");
    assert.equal(rackLed([...use(2), port(3, { status: "faulty" })]), "err");
  });
});

describe("buildElevation", () => {
  it("ตู้เล็กแสดงทุก U จากบนลงล่าง อุปกรณ์กินแถวเท่าความสูง", () => {
    const rows = buildElevation(10, [dev(1, 6, 2)]);
    assert.equal(rows.filter((r) => r.type === "empty").length, 8);
    const d = rows.find((r) => r.type === "device");
    assert.ok(d && d.type === "device");
    assert.equal(d.row, 4);
    assert.deepEqual(d.us, [7, 6]);
    assert.deepEqual(rows[0], { type: "empty", row: 1, u: 10 });
    assert.deepEqual(rows[rows.length - 1], { type: "empty", row: 10, u: 1 });
  });

  it("ตู้ใหญ่ยุบช่วงว่างยาวเป็นแถบเดียว และกางได้", () => {
    const devices = [dev(1, 41), dev(2, 1, 2)];
    const rows = buildElevation(42, devices);
    assert.deepEqual(rows.map((r) => r.type), ["empty", "device", "band", "device"]);
    assert.deepEqual(rows[2], { type: "band", row: 3, fromU: 3, toU: 40, size: 38 });
    const last = rows[3];
    assert.ok(last.type === "device");
    assert.equal(last.row, 4);
    assert.deepEqual(last.us, [2, 1]);
    const open = buildElevation(42, devices, new Set([40]));
    assert.equal(open.filter((r) => r.type === "empty").length, 39);
  });

  it("ช่วงว่างสั้นในตู้ใหญ่ไม่ยุบ", () => {
    const rows = buildElevation(42, [dev(1, 42), dev(2, 38), dev(3, 1, 37)]);
    assert.deepEqual(rows.map((r) => r.type), ["device", "empty", "empty", "empty", "device", "device"]);
  });
});

describe("collapsePortRows / portMatches / deviceFace", () => {
  it("ยุบพอร์ตที่ยังไม่บันทึกและเลขติดกันเป็นแถวเดียว", () => {
    const f = buildFaceplate([port(1, { status: "in_use" }), port(5, { wallJack: "A-05" })], PORT_PRESETS[0]);
    assert.deepEqual(collapsePortRows(f.cells), [
      { type: "port", port: f.cells[0] }, { type: "gap", from: 2, to: 4 }, { type: "port", port: f.cells[4] }, { type: "gap", from: 6, to: 24 },
    ]);
  });

  it("ค้นหาไม่สนตัวพิมพ์ และค้นจากข้อความเสริมได้", () => {
    const p = port(3, { wallJack: "Room-A", connectedAssetLabel: "14001001 · PC-40-01" });
    assert.equal(portMatches(p, "room-a"), true);
    assert.equal(portMatches(p, "pc-40"), true);
    assert.equal(portMatches(p, "rack b"), false);
    assert.equal(portMatches(p, "rack b", ["Rack B"]), true);
    assert.equal(portMatches(p, "  "), true);
  });

  it("เดาลายแผ่นหน้าจากชื่อและหมวด", () => {
    assert.equal(deviceFace("Rujie RG-NBS3100-8GT2SFP-P-V2", "อุปกรณ์เครือข่าย"), "sw");
    assert.equal(deviceFace("UPS APC SRT 3000", "เครื่องสำรองไฟ"), "ups");
    assert.equal(deviceFace("NAS Synology RS1221+", "อุปกรณ์เครือข่าย"), "nas");
    assert.equal(deviceFace("SV-HIS-01", "เครื่องคอมพิวเตอร์"), "srv");
    assert.equal(deviceFace("Patch", "อุปกรณ์เสริม"), "gen");
  });
});
