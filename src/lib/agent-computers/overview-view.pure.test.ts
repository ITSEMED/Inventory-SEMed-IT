import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  batteryView, byReachable, formatSilence, groupByOs, groupByTier, ramView, runChecks, type OverviewDevice,
} from "./overview-view.pure";

function dev(over: Partial<OverviewDevice> & { hostname: string }): OverviewDevice {
  return {
    id: 1, ipAddress: null, osRelease: null, tier: "online", silentMinutes: 5, osName: "Microsoft Windows 11 Pro", eos: false, osGenuine: true, officeGenuine: true,
    edrInstalled: true, stalePatch: false, patchDays: 10, blacklistedCount: 0, agentVersion: "1.7.4", agentOutdated: false,
    linked: true, deviceType: "PC", ramMb: 16384, batteryPresent: false, batteryHealth: null, scanDays: 0, ...over,
  };
}

describe("formatSilence", () => {
  it("เลือกหน่วยตามช่วงเวลา", () => {
    assert.equal(formatSilence(0), "1 นาที");
    assert.equal(formatSilence(59), "59 นาที");
    assert.equal(formatSilence(60), "1 ชม.");
    assert.equal(formatSilence(1439), "23 ชม.");
    assert.equal(formatSilence(1440), "1 วัน");
    assert.equal(formatSilence(null), "ไม่เคยรายงานตัว");
  });
});

describe("groupByTier", () => {
  it("ระดับที่เงียบเรียงเงียบนานสุดก่อน เครื่องที่ไม่เคยรายงานตัวอยู่บนสุด", () => {
    const t = groupByTier([
      dev({ hostname: "A", tier: "offline_over_72h", silentMinutes: 5000 }),
      dev({ hostname: "B", tier: "offline_over_72h", silentMinutes: null }),
      dev({ hostname: "C", tier: "offline_over_72h", silentMinutes: 9000 }),
      dev({ hostname: "Z", tier: "online" }),
      dev({ hostname: "Y", tier: "online" }),
    ]);
    assert.deepEqual(t.offline_over_72h.map((d) => d.hostname), ["B", "C", "A"]);
    assert.deepEqual(t.online.map((d) => d.hostname), ["Y", "Z"]);
    assert.deepEqual(t.offline_24_48h, []);
  });
});

describe("runChecks", () => {
  const devices = [
    dev({ hostname: "A", edrInstalled: false, tier: "offline_over_72h", silentMinutes: 9000 }),
    dev({ hostname: "B", edrInstalled: false, officeGenuine: false }),
    dev({ hostname: "C", osGenuine: false, officeGenuine: false, stalePatch: true, patchDays: 285 }),
    dev({ hostname: "D", officeGenuine: null }),
  ];
  const { open, clear } = runChecks(devices, "1.7.4");

  it("ข้อที่มีเครื่องเรียงจากมากไปน้อย ข้อที่ไม่มีเครื่องแยกไปอีกกอง", () => {
    assert.deepEqual(open.map((c) => [c.key, c.devices.length]), [["edr", 2], ["license", 2], ["patch", 1]]);
    assert.deepEqual(clear.map((c) => c.key), ["blacklist", "agent"]);
  });

  it("ในแต่ละข้อ เครื่องที่ติดต่อได้ตอนนี้ขึ้นก่อน", () => {
    assert.deepEqual(open[0].devices.map((d) => d.hostname), ["B", "A"]);
  });

  it("ไม่ทราบสถานะลิขสิทธิ์ (null) ไม่นับว่าไม่แท้ และรายละเอียดบอกว่าตัวไหนไม่แท้", () => {
    const lic = open.find((c) => c.key === "license")!;
    assert.deepEqual(lic.devices.map((d) => d.hostname), ["B", "C"]);
    assert.equal(lic.detail(devices[1]), "Office ไม่แท้");
    assert.equal(lic.detail(devices[2]), "Windows และ Office ไม่แท้");
  });
});

describe("byReachable", () => {
  it("เครื่องที่ไม่เคยรายงานตัวอยู่ท้ายสุด", () => {
    const list = [dev({ hostname: "N", silentMinutes: null }), dev({ hostname: "X", silentMinutes: 300 }), dev({ hostname: "O", silentMinutes: 2 })];
    assert.deepEqual(list.sort(byReachable).map((d) => d.hostname), ["O", "X", "N"]);
  });
});

describe("groupByOs", () => {
  it("ตัดคำว่า Microsoft นับออนไลน์และหมดการสนับสนุนรายกลุ่ม และแยกเครื่องที่ยังไม่มีข้อมูล OS", () => {
    const { groups, unknown } = groupByOs([
      dev({ hostname: "A", osName: "Microsoft Windows 10 Pro", eos: true, tier: "offline_under_24h", silentMinutes: 100 }),
      dev({ hostname: "B", osName: "Microsoft Windows 10 Pro", eos: true }),
      dev({ hostname: "C" }),
      dev({ hostname: "D", osName: null }),
    ]);
    assert.equal(unknown, 1);
    assert.deepEqual(groups.map((g) => [g.osName, g.devices.length, g.online, g.eos]), [["Windows 10 Pro", 2, 1, 2], ["Windows 11 Pro", 1, 1, 0]]);
  });
});

describe("batteryView", () => {
  it("เครื่องที่อ่านค่าไม่ได้ไม่นับว่าเสื่อมและไม่นับว่าปกติ", () => {
    const v = batteryView([
      dev({ hostname: "A", batteryPresent: true, batteryHealth: 68 }),
      dev({ hostname: "B", batteryPresent: true, batteryHealth: 22 }),
      dev({ hostname: "C", batteryPresent: true, batteryHealth: 91 }),
      dev({ hostname: "D", batteryPresent: true, batteryHealth: null }),
      dev({ hostname: "E" }),
    ], 70);
    assert.equal(v.withBattery, 4);
    assert.equal(v.readable.length, 3);
    assert.equal(v.unreadable, 1);
    assert.deepEqual(v.failing.map((d) => d.hostname), ["B", "A"]);
  });
});

describe("ramView", () => {
  it("จัดกลุ่มตามขนาด และค่าที่เท่ากับเกณฑ์ไม่นับว่าต่ำกว่าเกณฑ์", () => {
    const v = ramView([
      dev({ hostname: "A", ramMb: 4096 }), dev({ hostname: "B", ramMb: 8192 }), dev({ hostname: "C", ramMb: 4096 }), dev({ hostname: "D", ramMb: null }),
    ], 8192);
    assert.deepEqual(v.groups, [{ mb: 4096, count: 2, below: true }, { mb: 8192, count: 1, below: false }]);
    assert.deepEqual(v.failing.map((d) => d.hostname), ["A", "C"]);
  });
});
