import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deviceTodo, isVirtualPeripheral, type DeviceTodoInput } from "./device-view.pure";

function input(over: Partial<DeviceTodoInput> = {}): DeviceTodoInput {
  return {
    linked: true, edrInstalled: true, securityCenterAvNames: null, osLabel: "Windows 11 Pro 25H2", eos: false, osGenuine: true, officeGenuine: true,
    officeName: null, stalePatch: false, patchDays: 12, blacklistedCount: 0, agentVersion: "1.7.4", currentAgentVersion: "1.7.4",
    pendingReboot: false, uptimeDays: 2, ramMb: 16384, ramMinMb: 8192, batteryPresent: false, batteryHealth: null, batteryMinPercent: 70,
    volumes: [{ driveLetter: "C:", usedPercent: 40 }], disks: [{ model: "SSD", healthStatus: "Healthy" }], ...over,
  };
}

describe("deviceTodo", () => {
  it("เครื่องที่ไม่มีปัญหา: ไม่มีข้อที่ต้องจัดการ และบอกข้อที่ผ่าน", () => {
    const r = deviceTodo(input());
    assert.deepEqual(r.todo, []);
    assert.deepEqual(r.passed, ["มี EDR", "Windows และ Office แท้", "ไม่พบซอฟต์แวร์ต้องสงสัย", "แพตช์ล่าสุด 12 วันก่อน", "Agent รุ่นล่าสุด"]);
  });

  it("ข้อร้ายแรงขึ้นก่อนข้อเฝ้าระวังเสมอ", () => {
    const r = deviceTodo(input({
      edrInstalled: false, securityCenterAvNames: "Windows Defender", officeGenuine: false, officeName: "Office 16", eos: true, pendingReboot: true, uptimeDays: 23,
      ramMb: 4096, batteryPresent: true, batteryHealth: 66,
    }));
    assert.deepEqual(r.todo.map((t) => [t.tone, t.key]), [["crit", "edr"], ["crit", "license"], ["warn", "eos"], ["warn", "reboot"], ["warn", "ram"], ["warn", "battery"]]);
    assert.match(r.todo[0].detail, /Windows Defender/);
    assert.equal(r.todo[1].title, "Office ไม่แท้");
    assert.match(r.todo[3].detail, /23 วัน/);
  });

  it("ไม่ทราบสถานะลิขสิทธิ์ (null) ไม่นับว่าไม่แท้ และ Office ที่ไม่ทราบไม่ถูกอ้างว่าแท้", () => {
    const r = deviceTodo(input({ officeGenuine: null }));
    assert.equal(r.todo.length, 0);
    assert.ok(r.passed.includes("Windows แท้"));
  });

  it("ค่าที่เท่ากับเกณฑ์ไม่นับว่าต่ำกว่าเกณฑ์ และแบตที่อ่านค่าไม่ได้ไม่นับว่าเสื่อม", () => {
    assert.deepEqual(deviceTodo(input({ ramMb: 8192, batteryPresent: true, batteryHealth: 70 })).todo, []);
    assert.deepEqual(deviceTodo(input({ batteryPresent: true, batteryHealth: null })).todo, []);
  });

  it("ไดรฟ์ใกล้เต็ม ดิสก์ผิดปกติ Agent เก่า และยังไม่ผูกทะเบียน", () => {
    const r = deviceTodo(input({
      volumes: [{ driveLetter: "C:", usedPercent: 90 }, { driveLetter: "D:", usedPercent: 89 }, { driveLetter: "E:", usedPercent: null }],
      disks: [{ model: "HDD-1", healthStatus: "Unhealthy" }, { model: "HDD-2", healthStatus: "Warning" }, { model: "X", healthStatus: null }],
      agentVersion: "1.0.0", linked: false,
    }));
    assert.deepEqual(r.todo.map((t) => t.key), ["disk-HDD-1", "disk-HDD-2", "vol-C:", "agent", "link"]);
  });

  it("เครื่องที่ยังไม่เคยรายงานรุ่น Agent ไม่ถูกนับว่าเก่าและไม่ถูกอ้างว่าล่าสุด", () => {
    const r = deviceTodo(input({ agentVersion: null }));
    assert.equal(r.todo.length, 0);
    assert.ok(!r.passed.includes("Agent รุ่นล่าสุด"));
  });
});

describe("isVirtualPeripheral", () => {
  it("แยกเครื่องพิมพ์เสมือนออกจากของที่ต่ออยู่จริง", () => {
    const p = (name: string, hardwareId: string, kind = "printer") => isVirtualPeripheral({ kind, name, hardwareId });
    assert.equal(p("Microsoft Print to PDF", "PORTPROMPT:"), true);
    assert.equal(p("Fax", "SHRFAX:"), true);
    assert.equal(p("Foxit PDF Editor Printer", "FOXIT_PDF:"), true);
    assert.equal(p("Canon LBP6030/6040/6018L", "USB001"), false);
    assert.equal(p("TSC TTP-244 Pro", "USB002"), false);
    assert.equal(p("USB Composite Device", "PORTPROMPT:", "usb_storage"), false);
  });
});
