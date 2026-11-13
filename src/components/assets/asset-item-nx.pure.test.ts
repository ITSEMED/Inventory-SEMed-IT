import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceMap, lifeline, spanLabel, todoItems, warrantyNow } from "./asset-item-nx.pure";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";

const NOW = Date.parse("2026-10-07T05:00:00Z");
const DAY = 86_400_000;
const TODO_BASE = { nowMs: NOW, warrantyEnd: null, openRepair: null, agent: null, isComputer: true, edrManual: true, labelAttached: true, componentWarranties: [], missing: [], warrantyWindowDays: 90, componentWindowDays: 90 };

test("ระยะเวลาเป็นคำ", () => {
  assert.equal(spanLabel(NOW - 12 * DAY, NOW), "12 วัน");
  assert.equal(spanLabel(NOW - 160 * DAY, NOW), "5 เดือน");
  assert.equal(spanLabel(Date.parse("2024-10-31"), NOW), "1 ปี 11 เดือน");
  assert.equal(spanLabel(NOW - 731 * DAY, NOW), "2 ปี");
});

test("ช่องประกัน: ไม่ระบุ / หมดแล้ว / ใกล้หมด / ยังอยู่ในประกัน", () => {
  assert.equal(warrantyNow(null, NOW, DEFAULT_POLICY.alertWindows.warranty).head, "ไม่ระบุ");
  const out = warrantyNow("2024-10-31", NOW, DEFAULT_POLICY.alertWindows.warranty);
  assert.equal(out.tone, "crit");
  assert.equal(out.lines[1], "เกินมา 1 ปี 11 เดือน");
  assert.equal(warrantyNow(new Date(NOW + 20 * DAY), NOW, DEFAULT_POLICY.alertWindows.warranty).head, "เหลือ 20 วัน");
  assert.equal(warrantyNow(new Date(NOW + 400 * DAY), NOW, DEFAULT_POLICY.alertWindows.warranty).tone, "ok");
});

test("ต้องดู: เครื่องที่ไม่มีอะไรค้างได้รายการว่าง และเรียงจากหนักไปเบา", () => {
  assert.deepEqual(todoItems(TODO_BASE), []);
  const items = todoItems({
    ...TODO_BASE, warrantyEnd: "2024-10-31", labelAttached: false, missing: ["Serial No.", "ราคาซื้อ"],
    openRepair: { ticketNo: "RP-1", overdueDays: 3 },
    agent: { ramUsedPercent: 90, ramSlotsTotal: 4, ramSlotsUsed: 2, pendingReboot: true, lastHeartbeatAt: new Date(NOW), edrInstalled: true },
  });
  assert.deepEqual(items.map((x) => x.key), ["repair", "warranty", "ram", "reboot", "label", "missing"]);
  assert.equal(items[0].tone, "crit");
  assert.match(items[2].note, /ช่องว่างอีก 2 ช่อง/);
  assert.match(items[5].title, /ไม่ครบ 2 ช่อง/);
});

test("ต้องดู: EDR ใช้ค่าจาก Agent ก่อนค่าที่กรอกเอง · ช่อง RAM เต็ม · Agent เงียบเกิน 30 วัน (ผู้ใช้กำหนด 2569-11-13)", () => {
  assert.equal(todoItems({ ...TODO_BASE, edrManual: true, agent: { edrInstalled: false } }).some((x) => x.key === "edr"), true);
  assert.equal(todoItems({ ...TODO_BASE, edrManual: false, agent: { edrInstalled: true } }).some((x) => x.key === "edr"), false);
  assert.equal(todoItems({ ...TODO_BASE, edrManual: false, isComputer: false }).some((x) => x.key === "edr"), false);
  assert.match(todoItems({ ...TODO_BASE, agent: { ramUsedPercent: 95, ramSlotsTotal: 2, ramSlotsUsed: 2 } })[0].note, /เต็มแล้ว/);
  assert.equal(todoItems({ ...TODO_BASE, agent: { lastHeartbeatAt: new Date(NOW - 40 * DAY) } })[0].key, "agent");
  assert.equal(todoItems({ ...TODO_BASE, agent: { lastHeartbeatAt: new Date(NOW - 20 * DAY) } }).some((x) => x.key === "agent"), false);
  assert.equal(todoItems({ ...TODO_BASE, componentWarranties: [{ label: "SSD", daysLeft: 10 }, { label: "RAM", daysLeft: -5 }] }).length, 1);
});

test("เส้นเวลา: วาดตามสัดส่วนจริง ช่วงหลังประกันหมดแยกออกมา และไม่มีอะไรให้วาดคืน null", () => {
  assert.equal(lifeline({ nowMs: NOW, dateAdded: null, osInstalledAt: null, warrantyEnd: null, movements: [] }), null);
  const l = lifeline({ nowMs: NOW, dateAdded: null, osInstalledAt: "2022-02-18", warrantyEnd: "2024-10-31", movements: [] })!;
  assert.deepEqual(l.events.map((e) => e.key), ["os", "warranty", "now"]);
  assert.equal(l.events[0].pos, 0);
  assert.equal(l.events[2].pos, 100);
  assert.ok(Math.abs(l.events[1].pos - 58.3) < 1, `ตำแหน่งวันหมดประกัน ${l.events[1].pos}`);
  assert.equal(l.okTo, l.outFrom);
  assert.equal(l.events[1].tone, "crit");
});

test("เส้นเวลา: ประกันยังไม่หมด เส้นยาวถึงวันหมดประกัน · จุดที่ชิดกันย้ายป้ายขึ้นเหนือเส้น · เก็บรายการเคลื่อนย้าย 4 รายการล่าสุด", () => {
  const future = lifeline({ nowMs: NOW, dateAdded: "2025-10-07", osInstalledAt: null, warrantyEnd: new Date(NOW + 365 * DAY), movements: [] })!;
  assert.equal(future.outFrom, null);
  assert.equal(future.events.at(-1)!.key, "warranty");
  assert.equal(future.okTo, 100);
  const moves = Array.from({ length: 6 }, (_, n) => ({ type: "assign", date: new Date(NOW - (600 - n * 2) * DAY), who: `คนที่ ${n}` }));
  const l = lifeline({ nowMs: NOW, dateAdded: new Date(NOW - 1000 * DAY), osInstalledAt: null, warrantyEnd: null, movements: moves })!;
  const mv = l.events.filter((e) => e.key.startsWith("mv-"));
  assert.equal(mv.length, 4);
  // ป้ายลง 2 แถว (ใต้เส้น + เหนือเส้น) ชิดกันมากกว่านั้นจึงซ่อน
  assert.equal(mv.filter((e) => e.showLabel).length, 2);
  assert.deepEqual(mv.filter((e) => e.showLabel).map((e) => e.lane).sort(), [0, 1]);
  assert.match(mv.at(-1)!.label, /คนที่ 5/);
});

test("เส้นเวลา: เหตุการณ์วันเดียวกับวันนี้รวมเป็นจุดเดียว ไม่มีป้ายถูกซ่อน", () => {
  const l = lifeline({
    nowMs: NOW, dateAdded: new Date(NOW - 600 * DAY), osInstalledAt: null, warrantyEnd: new Date(NOW + 400 * DAY),
    movements: [{ type: "assign", date: new Date(NOW - 2 * 3_600_000), who: "รัชชานนท์" }, { type: "transfer", date: new Date(NOW - 50 * DAY), who: null }],
  })!;
  assert.deepEqual(l.events.map((e) => e.key), ["added", "mv-1", "now", "warranty"]);
  assert.equal(l.events.find((e) => e.key === "now")!.label, "เบิกให้ รัชชานนท์ · วันนี้");
  assert.ok(l.events.every((e) => e.showLabel));
});

test("ผังเครื่อง: ใช้ค่าจาก Agent ก่อน เห็นช่อง RAM ทีละช่องและดิสก์ตามความจุ", () => {
  const m = deviceMap({
    agent: { cpuModel: "Intel(R) Core(TM) i5-9600 CPU @ 3.10GHz", cpuCores: 6, cpuSocket: "LGA1151", ramSlotsTotal: 4, ramSlotsUsed: 2, ramTotalMb: 16384, ramUsedPercent: 90, gpuName: "NVIDIA GeForce GTX 1650 SUPER", gpuBrand: "Gigabyte", baseboard: "ROG STRIX B365-G GAMING", biosVersion: "0803", ipAddress: "192.168.1.72", dhcpEnabled: false, netSpeedMbps: 1000 },
    spec: { cpu: "ค่าที่กรอกเอง" },
    components: [
      { type: "ram", brand: "Team", model: "UD4", spec: "8GB 2666MHz", active: true }, { type: "ram", brand: "Team", model: "UD4", spec: "8GB 2666MHz", active: true },
      { type: "storage", brand: null, model: "GIGABYTE SSD", spec: "447GB IDE", active: true }, { type: "storage", brand: null, model: "Samsung 970", spec: "1TB NVMe", active: true },
      { type: "storage", brand: null, model: "ของเก่าที่ถอดแล้ว", spec: "500GB", active: false },
    ],
    children: [
      { assetId: "15002008", categoryCode: "02", categoryName: "จอมอนิเตอร์", model: "AOC 24G4", detail: "23.8 นิ้ว" },
      { assetId: "5006", categoryCode: "05", categoryName: "เครื่องสำรองไฟ", model: "APC 1200VA", detail: "" },
    ],
    network: null,
  })!;
  assert.equal(m.parts[0].main, "Intel Core i5-9600 @ 3.10GHz");
  assert.equal(m.parts[0].sub, "6 คอร์ · LGA1151");
  assert.deepEqual(m.ram!.slots, ["8GB", "8GB", null, null]);
  assert.equal(m.ram!.total, "16 GB");
  assert.deepEqual(m.disks.map((d) => d.size), [447, 1000]);
  assert.equal(m.diskTotal, "1447 GB");
  assert.equal(m.left.length, 1);
  assert.equal(m.right[0].assetId, "5006");
  assert.equal(m.net!.note, "IP คงที่ · 1000 Mbps");
  assert.equal(m.board, "ROG STRIX B365-G GAMING · BIOS 0803");
});

test("ผังเครื่อง: ไม่มี Agent ใช้สเปคที่กรอกไว้ · ไม่มีอะไรเลยคืน null · อุปกรณ์ที่ไม่มีชิ้นส่วนยังแสดงของที่ผูกอยู่", () => {
  const manual = deviceMap({ agent: null, spec: { cpu: "Ryzen 5", ram: "DDR4 8GB", storage: "SSD 256GB", vga: null }, components: [], children: [], network: null })!;
  assert.deepEqual(manual.parts.map((p) => p.key), ["cpu", "ram", "storage"]);
  assert.equal(manual.ram, null);
  assert.equal(deviceMap({ agent: null, spec: null, components: [], children: [], network: null }), null);
  const monitor = deviceMap({ agent: null, spec: null, components: [], children: [{ assetId: "X1", categoryCode: "03", categoryName: "เมาส์", model: "", detail: "" }], network: null })!;
  assert.equal(monitor.parts.length, 0);
  assert.equal(monitor.right[0].title, "X1");
});
