import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fixedFaceplate, fixedPorts, genericSwitchPorts, matchDeviceModel, portPrintName, toSceneDevices } from "./device-model.pure";
import { PORT_PRESETS, buildFaceplate, emptyPort, type RackDeviceView, type RackPort } from "./rack-view.pure";

const port = (n: number, over: Partial<RackPort> = {}): RackPort => ({ ...emptyPort(n), ...over });
const dev = (assetPk: number, modelText: string, over: Partial<RackDeviceView> = {}): RackDeviceView =>
  ({ id: assetPk, assetPk, assetId: String(13000 + assetPk), name: modelText, kind: "อุปกรณ์เครือข่าย", startU: assetPk, heightU: 1, ports: [], modelText, ...over });

describe("matchDeviceModel", () => {
  it("จับรุ่นจากข้อความยี่ห้อ + รุ่น + ชื่อเครื่อง", () => {
    assert.equal(matchDeviceModel("Fortinet FortiGate 121G FW-01", "อุปกรณ์เครือข่าย", false), "fortigate-120g");
    assert.equal(matchDeviceModel("Fortinet FG-120G", "", false), "fortigate-120g");
    assert.equal(matchDeviceModel("Ruijie RG-NBS3100-24GT4SFP-P", "", false), "ruijie-nbs-24gt4");
    assert.equal(matchDeviceModel("Ruijie RG-NBS3200-24GT4XS-P", "", false), "ruijie-nbs-24gt4");
    assert.equal(matchDeviceModel("Ruijie RG-NBS3100-24GSFP-P", "อุปกรณ์เครือข่าย", false), "ruijie-nbs-24gt4"); // สะกดแบบที่บันทึกในทะเบียนจริง
    assert.equal(matchDeviceModel("Rujie RG-NBS3100-8GT2SFP-P-V2", "อุปกรณ์เครือข่าย", false), "switch"); // รุ่น 8 พอร์ตยังไม่มีแบบ
    assert.equal(matchDeviceModel("Synology RackStation RS1221RP+", "", false), "synology-rs1221");
    assert.equal(matchDeviceModel("Dell PowerEdge R450 SV-HIS-01", "เครื่องคอมพิวเตอร์", false), "dell-r450");
    assert.equal(matchDeviceModel("Link Patch Panel CAT6 24 Port", "", false), "patch-panel");
    assert.equal(matchDeviceModel("ที่จัดสาย 1U", "", false), "cable-manager");
    assert.equal(matchDeviceModel("Fiber Optic Rack Panel 24 Core", "อุปกรณ์เครือข่าย", false), "fiber-panel");
    assert.equal(matchDeviceModel("Fiber Optic Patch Panel", "", false), "fiber-panel"); // ต้องไม่ตกไปเป็นแผงพักสายทองแดง
    assert.equal(matchDeviceModel("3BB Router 3BB", "อุปกรณ์เครือข่าย", false), "router");
    assert.equal(matchDeviceModel("TP-Link ER706W-4G Rounter 4G", "อุปกรณ์เครือข่าย", false), "router"); // สะกดแบบที่บันทึกในทะเบียนจริง
  });
  it("FortiGate รุ่นอื่นไม่ใช้ผังของ 120G", () => assert.equal(matchDeviceModel("Fortinet FortiGate 60F", "อุปกรณ์เครือข่าย", false), "switch"));
  it("ไม่รู้รุ่น: มีพอร์ตที่บันทึก หรือเป็นอุปกรณ์เครือข่าย = สวิตช์ทั่วไป นอกนั้นแผ่นเรียบ", () => {
    assert.equal(matchDeviceModel("TP-Link TL-SG1008", "อุปกรณ์เครือข่าย", false), "switch");
    assert.equal(matchDeviceModel("อะไรสักอย่าง", "อุปกรณ์เสริม", true), "switch");
    assert.equal(matchDeviceModel("APC Smart-UPS 3000", "เครื่องสำรองไฟ", false), "blank");
  });
});

describe("ผังพอร์ตตามรุ่น", () => {
  it("FortiGate 120G มี 30 พอร์ต เลขไม่ซ้ำ ชื่อพิเศษตรงกับที่พิมพ์บนเครื่อง", () => {
    const p = fixedPorts("fortigate-120g")!;
    assert.equal(p.length, 30);
    assert.equal(new Set(p.map((x) => x.n)).size, 30);
    assert.equal(portPrintName("fortigate-120g", 25), "X1");
    assert.equal(portPrintName("fortigate-120g", 29), "MGMT");
    assert.equal(portPrintName("fortigate-120g", 30), "HA");
    assert.equal(portPrintName("fortigate-120g", 5), null);
    assert.equal(portPrintName("switch", 25), null);
  });
  it("Ruijie 24GT4SFP มี 28 พอร์ต 25–28 เป็น SFP", () => {
    const p = fixedPorts("ruijie-nbs-24gt4")!;
    assert.equal(p.length, 28);
    assert.deepEqual(p.filter((x) => x.type === "sfp").map((x) => x.n), [25, 26, 27, 28]);
    assert.equal(portPrintName("ruijie-nbs-24gt4", 26), "26F");
  });
  it("รูของพอร์ตข้างเคียงต้องไม่ซ้อนกัน (ซ้อนแล้วผิวแผ่นหน้าพัง)", () => {
    for (const m of ["fortigate-120g", "ruijie-nbs-24gt4", "router"] as const) {
      const p = fixedPorts(m)!;
      for (const a of p) for (const b of p) {
        if (a === b || a.type !== b.type || a.y !== b.y) continue;
        assert.ok(Math.abs(a.x - b.x) >= (a.type === "rj" ? 13.4 : 13.8), `${m} พอร์ต ${a.n} กับ ${b.n} ชิดกันเกิน`);
      }
    }
  });
  it("fixedFaceplate เติมพอร์ตที่ยังไม่บันทึก และแยก SFP ตามผังของรุ่น", () => {
    const f = fixedFaceplate("fortigate-120g", [port(25, { status: "in_use" })])!;
    assert.equal(f.cells.length, 30);
    assert.equal(f.cells.find((c) => c.portNumber === 25)?.status, "in_use");
    assert.equal(f.sfpNumbers.size, 12);
    assert.equal(fixedFaceplate("switch", []), null);
  });
});

describe("genericSwitchPorts", () => {
  for (const preset of PORT_PRESETS) {
    it(`${preset.label}: ครบทุกพอร์ต อยู่ในตัวเครื่อง และไม่ซ้อนกัน`, () => {
      const p = genericSwitchPorts(buildFaceplate([], preset));
      assert.equal(p.length, preset.total);
      assert.equal(p.filter((x) => x.type === "sfp").length, preset.sfp);
      for (const a of p) {
        assert.ok(Math.abs(a.x) <= 212, `พอร์ต ${a.n} เลยขอบตัวเครื่อง (x=${a.x.toFixed(1)})`);
        for (const b of p) if (a !== b && a.y === b.y) assert.ok(Math.abs(a.x - b.x) >= 13.5, `พอร์ต ${a.n} กับ ${b.n} ชิดกันเกิน`);
      }
    });
  }
  it("บน = เลขคี่ ล่าง = เลขคู่ เหมือนผัง 2 มิติ", () => {
    const p = genericSwitchPorts(buildFaceplate([], PORT_PRESETS[0]));
    assert.ok(p.find((x) => x.n === 1)!.y > 0 && p.find((x) => x.n === 2)!.y < 0);
    assert.equal(p.find((x) => x.n === 1)!.x, p.find((x) => x.n === 2)!.x);
    assert.ok(p.find((x) => x.n === 3)!.x > p.find((x) => x.n === 1)!.x);
  });
});

describe("toSceneDevices", () => {
  it("สถานะพอร์ตและเครื่องปลายทางมาจากข้อมูลที่บันทึก", () => {
    const [d] = toSceneDevices([dev(1, "Ruijie RG-NBS3100-24GT4SFP-P", { ports: [port(3, { status: "in_use", connectedAssetId: 77 }), port(4, { status: "faulty" })] })]);
    assert.equal(d.model, "ruijie-nbs-24gt4");
    assert.equal(d.ports.length, 28);
    assert.deepEqual([d.ports.find((p) => p.n === 3)!.st, d.ports.find((p) => p.n === 3)!.peer], ["up", 77]);
    assert.equal(d.ports.find((p) => p.n === 4)!.st, "bad");
    assert.equal(d.ports.find((p) => p.n === 5)!.st, "down");
  });
  it("วางข้างตู้ (startU = 0) = ทรงตั้งเสมอ: UPS Syndome มีแบบของตัวเอง นอกนั้นเป็นกล่องตั้งพื้น", () => {
    const [ups, other, inRack] = toSceneDevices([
      dev(7, "Syndome HE-3K-IoT", { kind: "เครื่องสำรองไฟ", startU: 0, heightU: 0 }),
      dev(8, "Ruijie RG-NBS3100-24GSFP-P", { startU: 0, heightU: 0 }),
      dev(9, "Syndome HE-3K-IoT", { kind: "เครื่องสำรองไฟ", startU: 2, heightU: 2 }),
    ]);
    assert.deepEqual([ups.model, ups.beside], ["ups-tower", true]);
    assert.deepEqual([other.model, other.beside, other.ports.length], ["tower", true, 0]);
    assert.deepEqual([inRack.model, inRack.beside], ["blank", false]);
  });
  it("สายตัวอย่าง: เครื่องที่ยังไม่ได้บันทึกพอร์ตเสียบสายครบตามเส้นทาง แผงใยแก้ว → เราเตอร์ → FortiGate → สวิตช์ → แผงพักสาย", () => {
    const rack = [dev(42, "Fiber Optic Rack Panel"), dev(41, "3BB Router"), dev(40, "Fortinet FortiGate 121G"), dev(39, "ที่จัดสาย 1U"), dev(38, "Ruijie RG-NBS3100-24GSFP-P"), dev(37, "Patch Panel CAT6")];
    const [, router, fw, , sw] = toSceneDevices(rack);
    const up = (d: typeof sw) => d.ports.filter((p) => p.st === "up").map((p) => p.n);
    assert.deepEqual(up(router), [1, 2]);
    assert.deepEqual(up(fw).sort((a, b) => a - b), [1, 25]);
    assert.equal(up(sw).length, 25);
    assert.ok(sw.ports.every((p) => (p.st === "up") === !!p.sample));
    assert.deepEqual([router.ports.find((p) => p.n === 2)!.peer, fw.ports.find((p) => p.n === 1)!.peer, fw.ports.find((p) => p.n === 25)!.peer, sw.ports.find((p) => p.n === 25)!.peer], [40, 41, 38, 40]);
  });
  it("สายตัวอย่าง: เครื่องที่บันทึกพอร์ตแล้วแม้พอร์ตเดียว แสดงตามข้อมูลจริงทั้งเครื่อง · ไม่มีแผงติดกัน = ไม่เสียบสายตัวอย่างของแผง", () => {
    const [, sw] = toSceneDevices([dev(40, "Fortinet FortiGate 121G"), dev(38, "Ruijie RG-NBS3100-24GSFP-P", { ports: [port(3, { status: "in_use" })] }), dev(37, "Patch Panel CAT6")]);
    assert.deepEqual(sw.ports.filter((p) => p.st === "up").map((p) => [p.n, p.sample]), [[3, undefined]]);
    const [router, loose] = toSceneDevices([dev(41, "3BB Router"), dev(20, "Ruijie RG-NBS3100-24GSFP-P"), dev(10, "Patch Panel CAT6")]);
    assert.equal(router.ports.every((p) => p.st === "down"), true);
    assert.equal(loose.ports.every((p) => p.st === "down"), true);
  });
  it("สวิตช์ทั่วไปใช้รูปแบบหน้าเครื่องที่เลือก", () => {
    const d = dev(2, "TP-Link TL-SG1008");
    assert.equal(toSceneDevices([d])[0].ports.length, 24);
    assert.equal(toSceneDevices([d], { 2: 52 })[0].ports.length, 52);
  });
  it("NAS: ดิสก์ตามช่องจากข้อมูลจริง · อุปกรณ์ที่ไม่ใช่สวิตช์ไม่มีพอร์ตในฉาก", () => {
    const nas = { name: "NAS", model: "RS1221RP+", dsmVersion: null, bayCount: 8, health: "ok", collectedAt: null, pools: [], disks: [
      { slot: 2, vendor: "Seagate", model: "ST10000VN000", serialMasked: "WP00••••", nominalTb: 10, isSsd: false, health: "warn", status: "normal", temperatureC: 31, powerOnHours: 100, poolName: null },
    ] };
    const [d] = toSceneDevices([dev(3, "Synology RS1221RP+", { kind: "อุปกรณ์เสริม", heightU: 2, nas })]);
    assert.equal(d.ports.length, 0);
    assert.deepEqual(d.disks, { 2: { vendor: "Seagate", model: "ST10000VN000", nominalTb: 10, ok: false } });
    assert.equal(toSceneDevices([dev(4, "APC UPS", { kind: "เครื่องสำรองไฟ" })])[0].disks, undefined);
  });
});
