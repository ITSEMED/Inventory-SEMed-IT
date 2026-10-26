import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isLocallyAdministered, macKey, normalizeMac, vendorOf } from "./mac";
import { BRANCH_NET_BASE, SCAN_VLANS, branchNet, ipToInt, netsForScanner, parseIpv4, prefixOfIp, vlanOfIp } from "./vlans";
import { mergeObservations, parseScanPayload, type ScanObservation } from "./payload";
import { planVlanUpdate, type ExistingHost } from "./plan";
import { buildMatchContext, buildVlanRows, classifyHost, inScanWindow, newUnknownHosts, vlanFreshness, type AssetRef, type ScanHostInput } from "./match";

describe("mac", () => {
  it("แปลงทุกรูปแบบเป็นรูปเดียวกัน", () => {
    for (const raw of ["aa-bb-cc-dd-ee-f0", "AA:BB:CC:DD:EE:F0", "aabb.ccdd.eef0", " AABBCCDDEEF0 "]) {
      assert.equal(normalizeMac(raw), "AA:BB:CC:DD:EE:F0");
      assert.equal(macKey(raw), "AABBCCDDEEF0");
    }
  });
  it("ไม่รับค่าที่ไม่ใช่ MAC ของเครื่อง", () => {
    for (const raw of ["", "AA:BB", "00:00:00:00:00:00", "FF-FF-FF-FF-FF-FF", "01:00:5E:00:00:01", null, 12]) assert.equal(macKey(raw), null);
  });
  it("จับ MAC ที่สุ่มเอง (บิตที่สองของ octet แรก)", () => {
    for (const b of ["02", "DA", "5E", "A6", "3E"]) assert.equal(isLocallyAdministered(`${b}:11:22:33:44:55`), true);
    assert.equal(isLocallyAdministered("F8:BC:12:33:44:55"), false);
  });
  it("หาผู้ผลิตจาก 6 หลักแรก · MAC สุ่มไม่มีผู้ผลิต", () => {
    assert.equal(vendorOf("90:6c:ac:01:02:03"), "Fortinet");
    assert.equal(vendorOf("00:11:32:01:02:03"), "Synology");
    // โทรศัพท์ Flyingvoice FIP10P ใน VLAN 100 ใช้ OUI ที่ขึ้นทะเบียนในชื่อ EASY3CALL
    assert.equal(vendorOf("00:21:F2:11:22:33"), "Flyingvoice");
    assert.equal(vendorOf("DA:11:22:33:44:55"), null);
  });
});

describe("vlans", () => {
  it("หา VLAN จาก IP", () => {
    assert.equal(vlanOfIp("192.168.1.23"), 1);
    assert.equal(vlanOfIp("192.168.20.9"), 20);
    assert.equal(vlanOfIp("192.168.100.200"), 100);
    assert.equal(vlanOfIp("192.168.7.1"), null);
    assert.equal(vlanOfIp("192.168.1.255"), null);
    assert.equal(vlanOfIp("192.168.1.0"), null);
  });
  it("ไม่รับ IP ผิดรูป", () => {
    for (const raw of ["192.168.1", "192.168.1.256", "192.168.01.5", "a.b.c.d", " "]) assert.equal(parseIpv4(raw), null);
  });
  it("เรียงตามตัวเลข", () => assert.ok(ipToInt("192.168.1.2") < ipToInt("192.168.1.10")));
});

const obs = (mac: string, ip: string, extra: Partial<ScanObservation> = {}): ScanObservation => ({ mac, ip, hostname: null, alive: true, ports: [], sources: ["arp"], ...extra });

describe("payload", () => {
  it("ทิ้ง IP นอกวง MAC ปลอม พอร์ตนอกชุด และพอร์ตของวงที่ดึงจาก FortiGate", () => {
    const r = parseScanPayload({
      trigger: "manual", durationMs: 12345.6,
      vlans: [
        { vlan: 1, ok: true, hosts: [
          { ip: "192.168.1.5", mac: "f8-bc-12-00-00-01", ports: [445, 8080, 3389], sources: ["ping", "evil"], alive: true, hostname: "PC-1\u0007" },
          { ip: "192.168.20.5", mac: "f8-bc-12-00-00-02" },
          { ip: "192.168.1.6", mac: "zz" },
        ] },
        { vlan: 100, ok: true, hosts: [{ ip: "192.168.100.11", mac: "80:5e:c0:00:00:01", ports: [80] }] },
        { vlan: 20, ok: false, error: "HTTP 401", hosts: [{ ip: "192.168.20.5", mac: "f8-bc-12-00-00-02" }] },
        { vlan: 99, ok: true, hosts: [] },
      ],
    });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.value.trigger, "manual");
    assert.equal(r.value.durationMs, 12346);
    const [v1, v100, v20] = r.value.vlans;
    assert.ok(v1.ok && v1.hosts.length === 1);
    if (v1.ok) assert.deepEqual(v1.hosts[0], { mac: "F8:BC:12:00:00:01", ip: "192.168.1.5", hostname: "PC-1", alive: true, ports: [445, 3389], sources: ["ping"] });
    assert.ok(v100.ok && v100.hosts[0].ports.length === 0);
    assert.deepEqual(v20, { vlan: 20, ok: false, error: "HTTP 401" });
    assert.equal(r.value.vlans.length, 3);
  });
  it("ไม่มีวงที่รู้จักเลย = ปฏิเสธ", () => assert.equal(parseScanPayload({ vlans: [{ vlan: 5, ok: true }] }).ok, false));
  it("รวม MAC เดียวกันเป็นแถวเดียว เลือก IP ที่ตอบ ping", () => {
    const m = mergeObservations([
      obs("AA:00:00:00:00:01", "192.168.1.9", { alive: false, sources: ["fg_arp"] }),
      obs("AA:00:00:00:00:01", "192.168.1.30", { alive: true, sources: ["ping"], ports: [22], hostname: "x" }),
    ]);
    assert.equal(m.length, 1);
    assert.deepEqual(m[0], { mac: "AA:00:00:00:00:01", ip: "192.168.1.30", hostname: "x", alive: true, ports: [22], sources: ["fg_arp", "ping"] });
  });
});

const ex = (id: number, mac: string, ip: string, extra: Partial<ExistingHost> = {}): ExistingHost => ({ id, mac, ip, hostname: null, openPorts: [], sources: ["arp"], alive: true, missedScans: 0, ...extra });
const NOW = new Date("2026-10-26T03:00:00Z");

describe("planVlanUpdate", () => {
  it("เครื่องใหม่ · เครื่องเดิมไม่เปลี่ยน · MAC เดิมย้าย IP", () => {
    const p = planVlanUpdate(
      [ex(1, "F8:BC:12:00:00:01", "192.168.1.5"), ex(2, "F8:BC:12:00:00:02", "192.168.1.6", { hostname: "old" })],
      [obs("F8:BC:12:00:00:01", "192.168.1.5"), obs("F8:BC:12:00:00:02", "192.168.1.40"), obs("DA:00:00:00:00:03", "192.168.1.7")],
      NOW, { local: true },
    );
    assert.deepEqual(p.seenIds, [1, 2]);
    assert.deepEqual(p.changed, [{ id: 2, data: { ip: "192.168.1.40", prevIp: "192.168.1.6", ipChangedAt: NOW } }]);
    assert.equal(p.create.length, 1);
    assert.equal(p.create[0].isRandomMac, true);
    assert.equal(p.suspectLow, false);
  });
  it("รอบที่ไม่ได้ชื่อเครื่องไม่ลบชื่อเดิม · วง FortiGate ไม่แตะพอร์ตเดิม", () => {
    const p = planVlanUpdate([ex(1, "AA:00:00:00:00:01", "192.168.100.5", { hostname: "SIP", openPorts: [80] })], [obs("AA:00:00:00:00:01", "192.168.100.5")], NOW, { local: false });
    assert.deepEqual(p.changed, []);
  });
  it("เห็นเครื่องน้อยผิดปกติ = suspectLow", () => {
    const existing = Array.from({ length: 20 }, (_, i) => ex(i + 1, `AA:00:00:00:00:${String(i).padStart(2, "0")}`, `192.168.1.${i + 2}`));
    assert.equal(planVlanUpdate(existing, [obs("AA:00:00:00:00:00", "192.168.1.2")], NOW, { local: true }).suspectLow, true);
    assert.equal(planVlanUpdate(existing, existing.slice(0, 7).map((e) => obs(e.mac, e.ip!)), NOW, { local: true }).suspectLow, false);    // รอบก่อนก็ข้ามไปแล้ว — รอบนี้ต้องนับจริง ไม่ให้เครื่องที่หายไปถาวรค้างว่าออนไลน์ตลอด
    assert.equal(planVlanUpdate(existing, [obs("AA:00:00:00:00:00", "192.168.1.2")], NOW, { local: true, prevSuspect: true }).suspectLow, false);
  });
});

const asset = (pk: number, extra: Partial<AssetRef> = {}): AssetRef => ({ pk, code: `1100${pk}`, name: `เครื่อง ${pk}`, categoryCode: "13", phoneExt: null, ip: null, macKey: null, active: true, ...extra });
const host = (id: number, mac: string, ip: string, extra: Partial<ScanHostInput> = {}): ScanHostInput => ({
  id, vlanId: 1, mac, ip, prevIp: null, ipChangedAt: null, hostname: null, openPorts: [], firstSeenAt: "2026-10-01T00:00:00.000Z", lastSeenAt: "2026-10-26T02:00:00.000Z", missedScans: 0, label: null, ...extra,
});
const agentRef = (deviceId: number, macs: string[], extra: { assetPk?: number; ip?: string } = {}) => ({ deviceId, hostname: `PC-${deviceId}`, ip: extra.ip ?? null, assetPk: extra.assetPk ?? null, assetCode: null, lastSeenMs: deviceId, macs });

describe("classifyHost", () => {
  const ctx = buildMatchContext(
    [
      asset(1, { ip: "192.168.1.10", macKey: "F8BC12000001" }),
      asset(2, { ip: "192.168.1.11" }),
      asset(3, { ip: "192.168.1.12", macKey: "F8BC12000003" }),
      asset(4, { ip: "192.168.1.13", macKey: "F8BC12000004" }),
      asset(5, { macKey: "F8BC12000005", ip: "192.168.1.50" }),
      asset(6, { macKey: "F8BC12000006" }), asset(7, { macKey: "F8BC12000006" }),
      asset(8, { macKey: "F8BC12000008", active: false }),
      asset(9, { ip: "192.168.1.14", macKey: "F8BC12000009" }),
    ],
    [agentRef(100, ["F8-BC-12-00-01-00"]), agentRef(101, ["F8:BC:12:00:00:99"], { assetPk: 9 })],
  );
  const c = (h: ScanHostInput, guest = false, ipShared = false) => classifyHost(h, ctx, { guest, ipShared });

  it("ok: IP และ MAC ตรง", () => assert.equal(c(host(1, "F8:BC:12:00:00:01", "192.168.1.10")).status, "ok"));
  it("ok: ทะเบียนยังไม่มี MAC → เสนอบันทึก MAC", () => {
    const r = c(host(1, "F8:BC:12:00:00:22", "192.168.1.11"));
    assert.equal(r.status, "ok");
    assert.equal(r.canSaveMac, true);
  });
  it("conflict: IP ของเครื่องหนึ่ง แต่ MAC ไม่ตรง", () => assert.equal(c(host(1, "F8:BC:12:00:00:77", "192.168.1.12")).status, "conflict"));
  it("conflict: IP ของเครื่องหนึ่ง MAC ของอีกเครื่อง", () => assert.equal(c(host(1, "F8:BC:12:00:00:04", "192.168.1.12")).status, "conflict"));
  it("conflict: MAC ซ้ำในทะเบียน", () => assert.equal(c(host(1, "F8:BC:12:00:00:06", "192.168.1.90")).status, "conflict"));
  it("conflict: IP ชนกันในรอบเดียว", () => assert.equal(c(host(1, "F8:BC:12:00:00:01", "192.168.1.10"), false, true).status, "conflict"));
  it("ok: MAC ตรงทะเบียนแต่ย้าย IP (DHCP)", () => {
    const r = c(host(1, "F8:BC:12:00:00:05", "192.168.1.77"));
    assert.equal(r.status, "ok");
    assert.match(r.note ?? "", /192\.168\.1\.50/);
  });
  it("ok: Agent ที่ผูกทรัพย์สินนั้นแล้วนับว่า MAC ตรง (การ์ดแลนตัวที่สอง)", () => assert.equal(c(host(1, "F8:BC:12:00:00:99", "192.168.1.14")).status, "ok"));
  it("agent: ไม่มีในทะเบียนแต่ Agent รู้จัก MAC", () => assert.equal(c(host(1, "F8:BC:12:00:01:00", "192.168.1.60")).status, "agent"));
  it("known / random / unknown", () => {
    assert.equal(c(host(1, "F8:BC:12:00:02:00", "192.168.1.61", { label: "ทีวีโถง" })).status, "known");
    assert.equal(c(host(1, "DA:BC:12:00:02:00", "192.168.1.62")).status, "random");
    const u = c(host(1, "F8:BC:12:00:00:08", "192.168.1.63"));
    assert.equal(u.status, "unknown");
    assert.match(u.note ?? "", /เลิกใช้งาน/);
  });
  it("วงแขก: ไม่เทียบ IP มีแต่เครื่ององค์กรที่หลุดมา", () => {
    assert.equal(c(host(1, "F8:BC:12:00:00:77", "192.168.1.12"), true).status, "unknown");
    const r = c(host(1, "F8:BC:12:00:01:00", "192.168.20.5"), true);
    assert.equal(r.status, "agent");
    assert.match(r.note ?? "", /Wi-Fi แขก/);
  });
});

describe("buildVlanRows", () => {
  const ctx = buildMatchContext([asset(1, { ip: "192.168.1.10" }), asset(2, { ip: "192.168.1.11" }), asset(3, { ip: "192.168.1.12" })], []);
  const hosts = [
    host(1, "F8:BC:12:00:00:01", "192.168.1.10"),
    host(2, "F8:BC:12:00:00:02", "192.168.1.11", { missedScans: 3 }),
    host(3, "F8:BC:12:00:00:03", "192.168.1.30", { missedScans: 1 }),
  ];
  it("ข้อมูลสด: แถวไม่ตอบของเครื่องที่หายไป 3 รอบ และที่ไม่เคยเห็นเลย", () => {
    const { rows, counts } = buildVlanRows({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "fresh", successCount: 5 });
    assert.deepEqual(rows.map((r) => [r.ip, r.status]), [["192.168.1.10", "ok"], ["192.168.1.11", "off"], ["192.168.1.12", "off"]]);
    assert.equal(counts.online, 1);
    assert.equal(counts.off, 2);
  });
  it("ข้อมูลเก่า: ไม่เคลมว่าเครื่องไหนไม่ตอบ", () => {
    const { rows } = buildVlanRows({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "stale", successCount: 5 });
    assert.equal(rows.filter((r) => r.status === "off").length, 0);
  });
  it("สแกนยังไม่ครบ 3 รอบ: เครื่องที่ไม่เคยเห็นยังไม่นับว่าไม่ตอบ", () => {
    const { rows } = buildVlanRows({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "fresh", successCount: 2 });
    assert.deepEqual(rows.filter((r) => r.status === "off").map((r) => r.ip), ["192.168.1.11"]);
  });
  it("วงแขกไม่มีแถวไม่ตอบ", () => {
    const { rows } = buildVlanRows({ id: 20, guest: true, prefix: "192.168.20" }, [], ctx, { freshness: "fresh", successCount: 9 });
    assert.equal(rows.length, 0);
  });
});

describe("freshness", () => {
  // 2026-10-26 เป็นวันจันทร์
  const th = (iso: string) => Date.parse(`${iso}+07:00`);
  it("ช่วงสแกน จ.–ส. 08:00–18:30 เวลาไทย", () => {
    assert.equal(inScanWindow(th("2026-10-26T09:00:00")), true);
    assert.equal(inScanWindow(th("2026-10-26T07:59:00")), false);
    assert.equal(inScanWindow(th("2026-10-25T10:00:00")), false); // อาทิตย์
  });
  it("ในช่วงสแกนเกิน 90 นาที = เก่า · นอกช่วงยอมถึง 40 ชม.", () => {
    assert.equal(vlanFreshness(null, th("2026-10-26T09:00:00")), "never");
    assert.equal(vlanFreshness(th("2026-10-26T08:00:00"), th("2026-10-26T09:00:00")), "fresh");
    assert.equal(vlanFreshness(th("2026-10-26T07:00:00"), th("2026-10-26T09:00:00")), "stale");
    assert.equal(vlanFreshness(th("2026-10-24T18:00:00"), th("2026-10-26T07:30:00")), "fresh");
  });
});

describe("newUnknownHosts", () => {
  const ctx = buildMatchContext([asset(1, { ip: "192.168.1.10" })], []);
  const day = 86_400_000;
  const now = Date.parse("2026-11-10T03:00:00Z");
  const base = now - 20 * day;
  const at = (ms: number) => new Date(ms).toISOString();
  const hosts = [
    host(1, "F8:BC:12:00:00:01", "192.168.1.10", { firstSeenAt: at(now - day) }), // ตรงทะเบียน
    host(2, "F8:BC:12:00:00:02", "192.168.1.20", { firstSeenAt: at(now - day) }), // ใหม่ ไม่รู้จัก ✓
    host(3, "DA:BC:12:00:00:03", "192.168.1.21", { firstSeenAt: at(now - day) }), // สุ่ม MAC
    host(4, "F8:BC:12:00:00:04", "192.168.1.22", { firstSeenAt: at(now - day), label: "ทีวี" }), // รู้จักแล้ว
    host(5, "F8:BC:12:00:00:05", "192.168.1.23", { firstSeenAt: at(now - 9 * day) }), // เก่ากว่า 7 วัน
    host(6, "F8:BC:12:00:00:06", "192.168.1.24", { firstSeenAt: at(now - day), missedScans: 2 }), // ไม่ออนไลน์แล้ว
  ];
  it("เฉพาะไม่รู้จัก ออนไลน์ และเห็นครั้งแรกภายใน 7 วัน", () => {
    assert.deepEqual(newUnknownHosts({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "fresh", baselineStartMs: base, nowMs: now }).map((r) => r.hostId), [2]);
  });
  it("ไม่นับเครื่องที่เจอใน 24 ชม. แรกของการสแกน (ข้อมูลตั้งต้น)", () => {
    assert.deepEqual(newUnknownHosts({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "fresh", baselineStartMs: now - 2 * day + 3_600_000, nowMs: now }), []);
  });
  it("ข้อมูลไม่สด/ยังไม่เคยสแกน = ไม่เตือน", () => {
    assert.deepEqual(newUnknownHosts({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "stale", baselineStartMs: base, nowMs: now }), []);
    assert.deepEqual(newUnknownHosts({ id: 1, guest: false, prefix: "192.168.1" }, hosts, ctx, { freshness: "fresh", baselineStartMs: null, nowMs: now }), []);
  });
});

describe("หลายสาขา — วงของเครื่องสแกนแต่ละเครื่อง", () => {
  it("เครื่องของโรงพยาบาล (ไม่มี scanPrefix) = 3 วงเดิม · เครื่องของสาขา = วงเดียวของสาขา เลขคงที่ตาม Site.id", () => {
    assert.deepEqual(netsForScanner(null, 14).map((v) => v.id), SCAN_VLANS.map((v) => v.id));
    const nets = netsForScanner("192.168.50", 11);
    assert.deepEqual(nets, [branchNet(11, "192.168.50")]);
    assert.equal(nets[0].id, BRANCH_NET_BASE + 11);
    assert.equal(nets[0].source, "local");
    // เลขวงของสาขาไม่ชนกับเลข VLAN ของโรงพยาบาล
    assert.ok(SCAN_VLANS.every((v) => v.id < BRANCH_NET_BASE));
  });
  it("หา 3 octet แรกของ IP", () => {
    assert.equal(prefixOfIp("192.168.50.17"), "192.168.50");
    assert.equal(prefixOfIp("192.168.050.17"), null);
    assert.equal(prefixOfIp(null), null);
  });
  it("vlanOfIp ใช้ชุดวงที่ให้มา", () => {
    const nets = netsForScanner("192.168.50", 11);
    assert.equal(vlanOfIp("192.168.50.9", nets), BRANCH_NET_BASE + 11);
    assert.equal(vlanOfIp("192.168.1.9", nets), null);
    assert.equal(vlanOfIp("192.168.50.9"), null); // ไม่ส่งชุดวง = วงของโรงพยาบาล
  });
  it("ผลสแกนของเครื่องสาขา: รับเฉพาะวงของตัวเอง ทิ้ง VLAN ของโรงพยาบาลและ IP นอกวง", () => {
    const nets = netsForScanner("192.168.50", 11);
    const id = BRANCH_NET_BASE + 11;
    const r = parseScanPayload({
      vlans: [
        { vlan: 1, ok: true, hosts: [{ ip: "192.168.1.5", mac: "AA:BB:CC:DD:EE:01", alive: true }] },
        { vlan: id, ok: true, hosts: [
          { ip: "192.168.50.5", mac: "AA:BB:CC:DD:EE:02", alive: true, ports: [80, 3389, 1234] },
          { ip: "192.168.1.6", mac: "AA:BB:CC:DD:EE:03", alive: true },
        ] },
      ],
    }, nets);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(r.value.vlans.map((v) => v.vlan), [id]);
    const v = r.value.vlans[0];
    assert.ok(v.ok);
    if (!v.ok) return;
    assert.deepEqual(v.hosts.map((h) => h.ip), ["192.168.50.5"]);
    assert.deepEqual(v.hosts[0].ports, [80, 3389]); // พอร์ตชุดเดียวกับโรงพยาบาล
  });
});
