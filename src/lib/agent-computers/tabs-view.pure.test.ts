import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { OverviewDevice } from "./overview-view.pure";
import { overviewChecks } from "./overview-view.pure";
import { DEVICE_FILTERS, changesPerDay, coverageGroups, deviceIssues, mergeRepeatedChanges, sortDevices } from "./tabs-view.pure";

function dev(over: Partial<OverviewDevice> & { hostname: string }): OverviewDevice {
  return {
    id: 1, ipAddress: null, osRelease: null, tier: "online", silentMinutes: 5, osName: "Microsoft Windows 11 Pro", eos: false, osGenuine: true, officeGenuine: true,
    edrInstalled: true, stalePatch: false, patchDays: 10, blacklistedCount: 0, agentVersion: "1.7.4", agentOutdated: false,
    linked: true, deviceType: "PC", ramMb: 16384, batteryPresent: false, batteryHealth: null, scanDays: 0, ...over,
  };
}

describe("DEVICE_FILTERS", () => {
  it("ทุกข้อของ \"ต้องจัดการ\" ในหน้าภาพรวมมีตัวกรองคีย์เดียวกัน (ลิงก์ ?f=<key> ข้ามหน้าได้) และนับเครื่องชุดเดียวกัน", () => {
    const sample = [
      dev({ hostname: "A", edrInstalled: false }), dev({ hostname: "B", officeGenuine: false }), dev({ hostname: "C", stalePatch: true }),
      dev({ hostname: "D", blacklistedCount: 2 }), dev({ hostname: "E", agentOutdated: true, agentVersion: "1.0.0" }), dev({ hostname: "F" }),
    ];
    for (const c of overviewChecks("1.7.4")) {
      const f = DEVICE_FILTERS.find((x) => x.key === c.key);
      assert.ok(f, `ไม่มีตัวกรอง ${c.key}`);
      assert.deepEqual(sample.filter(f.match).map((d) => d.hostname), sample.filter(c.hit).map((d) => d.hostname));
    }
  });
});

describe("deviceIssues", () => {
  it("เครื่องที่ผ่านทุกข้อไม่มีป้าย และไม่ทราบสถานะลิขสิทธิ์ไม่นับว่าไม่แท้", () => {
    assert.deepEqual(deviceIssues(dev({ hostname: "A", officeGenuine: null }), "1.7.4"), []);
  });
  it("เรียงข้อร้ายแรงก่อน และบอกตัวเลขของข้อ", () => {
    const d = dev({ hostname: "A", edrInstalled: false, osGenuine: false, officeGenuine: false, stalePatch: true, patchDays: 1038, agentOutdated: true, agentVersion: "1.0.0" });
    assert.deepEqual(deviceIssues(d, "1.7.4").map((i) => [i.tone, i.label]), [
      ["crit", "ไม่มี EDR"], ["crit", "Windows และ Office ไม่แท้"], ["warn", "ค้างแพตช์ 1,038 วัน"], ["warn", "Agent รุ่น 1.0.0 (ล่าสุด 1.7.4)"],
    ]);
  });
});

describe("sortDevices", () => {
  const list = [
    dev({ id: 1, hostname: "B", silentMinutes: 9000, tier: "offline_over_72h", edrInstalled: false }),
    dev({ id: 2, hostname: "A", silentMinutes: 3 }),
    dev({ id: 3, hostname: "C", silentMinutes: 2, edrInstalled: false }),
    dev({ id: 4, hostname: "D", silentMinutes: null, tier: "offline_over_72h" }),
  ];
  it("ข้อที่ติดมากสุดขึ้นก่อน เท่ากันให้เครื่องที่ติดต่อได้ตอนนี้ขึ้นก่อน", () => {
    assert.deepEqual(sortDevices(list, "issue", "1.7.4").map((d) => d.hostname), ["C", "B", "A", "D"]);
  });
  it("เงียบนานสุด: เครื่องที่ไม่เคยรายงานตัวอยู่บนสุด · ไม่แก้ลำดับของรายการต้นทาง", () => {
    assert.deepEqual(sortDevices(list, "silent", "1.7.4").map((d) => d.hostname), ["D", "B", "A", "C"]);
    assert.deepEqual(list.map((d) => d.hostname), ["B", "A", "C", "D"]);
  });
});

describe("coverageGroups", () => {
  it("กลุ่มที่ยังขาดมากสุดขึ้นก่อน และชื่อว่างรวมเป็น \"ไม่ระบุ\"", () => {
    const rows = [
      { installed: true, g: "IT" }, { installed: false, g: "IT" }, { installed: false, g: "บัญชี" }, { installed: false, g: "บัญชี" },
      { installed: true, g: "จัดซื้อ" }, { installed: false, g: null }, { installed: false, g: "  " },
    ];
    assert.deepEqual(coverageGroups(rows, (r) => r.g), [
      { name: "บัญชี", installed: 0, total: 2 }, { name: "ไม่ระบุ", installed: 0, total: 2 }, { name: "IT", installed: 1, total: 2 }, { name: "จัดซื้อ", installed: 1, total: 1 },
    ]);
  });
});

describe("mergeRepeatedChanges", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 9, 7, h)).toISOString();
  const rows = [
    { id: 5, deviceId: 1, kind: "hardware_disk", detail: "ไม่พบ Storage", createdAt: at(12) },
    { id: 4, deviceId: 2, kind: "hardware_disk", detail: "ไม่พบ Storage", createdAt: at(11) },
    { id: 3, deviceId: 1, kind: "os_patch", detail: "KB1", createdAt: at(10) },
    { id: 2, deviceId: 1, kind: "hardware_disk", detail: "ไม่พบ Storage", createdAt: at(6) },
    { id: 1, deviceId: 1, kind: "hardware_disk", detail: "ไม่พบ Storage", createdAt: at(1) },
  ];
  it("รวมเฉพาะเครื่อง + ประเภท + รายละเอียดเดียวกัน คงรายการล่าสุด นับครั้ง และจำครั้งแรก", () => {
    const m = mergeRepeatedChanges(rows);
    assert.deepEqual(m.map((g) => [g.latest.id, g.count]), [[5, 3], [4, 1], [3, 1]]);
    assert.equal(m[0].firstMs, new Date(at(1)).getTime());
  });
});

describe("changesPerDay", () => {
  it("นับตามวันของเวลาไทย ตัวสุดท้ายคือวันนี้ และทิ้งรายการที่เก่ากว่าช่วง", () => {
    const now = Date.UTC(2026, 9, 7, 13); // 7 ต.ค. 20:00 น. เวลาไทย
    const rows = [
      { createdAt: new Date(Date.UTC(2026, 9, 6, 17, 30)) }, // 7 ต.ค. 00:30 น. เวลาไทย = วันนี้
      { createdAt: new Date(Date.UTC(2026, 9, 6, 16, 30)) }, // 6 ต.ค. 23:30 น. เวลาไทย = เมื่อวาน
      { createdAt: new Date(Date.UTC(2026, 9, 1, 0)) }, // เก่ากว่า 3 วัน
    ];
    assert.deepEqual(changesPerDay(rows, now, 3), [0, 1, 1]);
  });
});
