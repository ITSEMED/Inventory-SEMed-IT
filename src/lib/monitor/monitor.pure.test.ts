import { test } from "node:test";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";
import assert from "node:assert/strict";
import {
  MONITOR_SLOTS, buildDomainExpiryAlerts, buildServiceDownAlerts, certIsAutoRenew, classifyResult, dayStrip, expiryItems,
  inMonitorWindow, isInternalHost, nextMonitorState, sslErrorLabel, targetError, targetHost, uptimeOf,
} from "./monitor.pure";

const at = (iso: string) => Date.parse(iso);

test("inMonitorWindow: ตลอด 24 ชม. ทุกวัน (ผู้ใช้สั่ง 2569-11-12)", () => {
  assert.equal(inMonitorWindow(at("2026-11-12T00:59:00Z")), true); // พฤ. 07:59 น.
  assert.equal(inMonitorWindow(at("2026-11-12T16:30:00Z")), true); // ศ. 23:30 น.
  assert.equal(inMonitorWindow(at("2026-11-14T17:00:00Z")), true); // อา. 00:00 น.
  assert.equal(inMonitorWindow(at("2026-11-15T03:00:00Z")), true); // อา.
});

test("classifyResult: ล้ม = down · ช้ากว่าเกณฑ์ = slow", () => {
  assert.equal(classifyResult(false, 100, 2000), "down");
  assert.equal(classifyResult(true, 2001, 2000), "slow");
  assert.equal(classifyResult(true, 2000, 2000), "up");
  assert.equal(classifyResult(true, null, 2000), "up");
});

test("nextMonitorState: ล้มรอบเดียวยังไม่ล่ม · รอบที่สองเปิดเหตุล่ม เริ่มนับจากรอบแรก · กลับมาแล้วปิดเหตุ", () => {
  const t1 = new Date("2026-11-12T06:00:00Z"), t2 = new Date("2026-11-12T06:05:00Z"), t3 = new Date("2026-11-12T06:10:00Z");
  const a = nextMonitorState({ status: "up", failStreak: 0, failSince: null }, "down", t1);
  assert.deepEqual([a.status, a.failStreak, a.open, a.close], ["up", 1, null, null]);
  assert.equal(a.failSince?.getTime(), t1.getTime());
  const b = nextMonitorState(a, "down", t2);
  assert.equal(b.status, "down");
  assert.equal(b.close, null);
  assert.equal(b.open?.kind, "down");
  assert.equal(b.open?.startedAt.getTime(), t1.getTime());
  const c = nextMonitorState(b, "up", t3);
  assert.deepEqual([c.status, c.failStreak, c.failSince, c.close, c.open], ["up", 0, null, "down", null]);
  // ล้มรอบเดียวแล้วกลับมา — ไม่เปิดเหตุใด ๆ
  const d = nextMonitorState(a, "up", t2);
  assert.deepEqual([d.status, d.close, d.open], ["up", null, null]);
  // ยังล่มอยู่ — ไม่เปิดเหตุซ้ำ
  const e = nextMonitorState(b, "down", t3);
  assert.deepEqual([e.status, e.failStreak, e.close, e.open], ["down", 3, null, null]);
});

test("nextMonitorState: ช้า → เปิดเหตุช้า · ช้าแล้วล่ม = ปิดช้าเปิดล่ม · ครั้งแรก (unknown) ล้มรอบเดียวยัง unknown", () => {
  const t = new Date("2026-11-12T06:00:00Z");
  const s = nextMonitorState({ status: "up", failStreak: 0, failSince: null }, "slow", t);
  assert.equal(s.open?.kind, "slow");
  const s2 = nextMonitorState({ status: "slow", failStreak: 1, failSince: t }, "down", t);
  assert.deepEqual([s2.status, s2.close, s2.open?.kind], ["down", "slow", "down"]);
  const u = nextMonitorState({ status: "unknown", failStreak: 0, failSince: null }, "down", t);
  assert.equal(u.status, "unknown");
});

test("dayStrip: 144 ช่อง (ช่องละ 10 นาที ตั้งแต่ 00:00) · ช่องที่ผ่านมาแล้วไม่มีผล = x · ช่องปัจจุบัน/อนาคตว่าง · ผลแย่สุดในช่อง", () => {
  const now = at("2026-11-12T02:12:00Z"); // 09:12 น. → ช่องที่ 55 (09:10)
  const cells = dayStrip([
    { atMs: at("2026-11-11T17:01:00Z"), result: "up" },   // 00:01 → ช่อง 0
    { atMs: at("2026-11-11T17:12:00Z"), result: "up" },   // 00:12 → ช่อง 1
    { atMs: at("2026-11-11T17:17:00Z"), result: "down" }, // ช่อง 1 แย่กว่า
    { atMs: at("2026-11-12T02:11:00Z"), result: "slow" }, // ช่อง 55
    { atMs: at("2026-11-11T16:59:00Z"), result: "down" }, // 23:59 เมื่อวาน ไม่นับ
  ], now);
  assert.equal(cells.length, MONITOR_SLOTS);
  assert.equal(MONITOR_SLOTS, 144);
  assert.equal(cells[0], "u");
  assert.equal(cells[1], "d");
  assert.equal(cells[2], "x"); // เครื่องปิดตอนกลางคืน = ไม่ได้ตรวจ ไม่ใช่ล่ม
  assert.equal(cells[54], "x");
  assert.equal(cells[55], "s");
  assert.equal(cells[56], "");
  // บริการเพิ่งเพิ่มตอน 09:00 — ช่องก่อนหน้านั้นไม่นับว่าขาด
  const fresh = dayStrip([], now, at("2026-11-12T02:00:00Z"));
  assert.equal(fresh[53], "");
  assert.equal(fresh[54], "x");
  // วันอาทิตย์ก็ตรวจ
  assert.equal(dayStrip([], at("2026-11-15T03:00:00Z"))[0], "x");
});

test("uptimeOf: ช้าไม่นับเป็นล่ม · เวลาเฉลี่ยจากรอบที่ตอบ", () => {
  const u = uptimeOf([{ result: "up", ms: 100 }, { result: "slow", ms: 3000 }, { result: "down", ms: 10000 }, { result: "up", ms: 200 }]);
  assert.equal(u.pct, 75);
  assert.equal(u.avgMs, 1100);
  assert.equal(uptimeOf([]).pct, null);
});

test("targetHost / isInternalHost / targetError", () => {
  assert.equal(targetHost("http", "https://CRM.semedcheckup.com/login"), "crm.semedcheckup.com");
  assert.equal(targetHost("tcp", "192.168.1.1:10443"), "192.168.1.1");
  assert.equal(isInternalHost("192.168.1.1"), true);
  assert.equal(isInternalHost("172.20.0.5"), true);
  assert.equal(isInternalHost("147.50.230.51"), false);
  assert.equal(isInternalHost("semedhis.azurewebsites.net"), false);
  assert.equal(isInternalHost("nas"), true);
  assert.equal(targetError("http", "https://semed.co.th"), null);
  assert.match(targetError("http", "semed.co.th") ?? "", /URL/);
  assert.match(targetError("http", "ftp://x.com") ?? "", /http/);
  assert.match(targetError("http", "https://u:p@x.com") ?? "", /รหัสผ่าน/);
  assert.match(targetError("http", "https://ไทย.com") ?? "", /อังกฤษ/);
  assert.equal(targetError("tcp", "147.50.230.51:3389"), null);
  assert.match(targetError("tcp", "147.50.230.51") ?? "", /host:port/);
  assert.match(targetError("tcp", "x.com:70000") ?? "", /พอร์ต/);
});

test("certIsAutoRenew + sslErrorLabel", () => {
  assert.equal(certIsAutoRenew("2026-09-30T00:00:00Z", "2026-12-29T00:00:00Z"), true);
  assert.equal(certIsAutoRenew("2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z"), false);
  assert.equal(certIsAutoRenew(null, "2027-01-01T00:00:00Z"), false);
  assert.equal(sslErrorLabel("None"), null);
  assert.match(sslErrorLabel("RemoteCertificateChainErrors") ?? "", /ไม่น่าเชื่อถือ/);
});

test("expiryItems + buildDomainExpiryAlerts: ใบรับรองต่ออายุเองเตือนเมื่อ <14 วัน · โดเมนเตือนภายใน 90 วัน · สัญญาไม่เตือนซ้ำ · ใบซ้ำโฮสต์แสดงครั้งเดียว", () => {
  const now = new Date("2026-11-12T05:00:00Z");
  const items = expiryItems({
    domains: [
      { id: 1, name: "semed.co.th", expiresAt: new Date("2027-01-22T00:00:00Z"), vendorName: "hostneverdies", price: 999, billingCycle: "yearly", registeredAt: new Date("2013-01-21T00:00:00Z"), autoRenew: false },
      { id: 2, name: "semedcareschool.com", expiresAt: new Date("2027-03-09T00:00:00Z"), vendorName: "Hostatom", price: 450, billingCycle: "yearly", registeredAt: null, autoRenew: false },
      // ผูกสัญญาแล้ว — ไม่เตือนซ้ำ (contractExpiring เตือน) และกดไปหน้าสัญญา
      { id: 4, name: "semedcheckup.com", expiresAt: new Date("2027-01-15T00:00:00Z"), vendorName: "Hostatom", price: 450, billingCycle: "yearly", registeredAt: null, autoRenew: false, contractNo: "CT-2569-0006" },
    ],
    services: [
      { id: 5, name: "เว็บองค์กร", checkType: "http", target: "https://semed.co.th", sslNotBefore: "2026-09-30T00:00:00Z", sslNotAfter: "2026-12-29T00:00:00Z", sslIssuer: "WE1", sslErrors: "None" },
      { id: 6, name: "เว็บองค์กร (หน้า 2)", checkType: "http", target: "https://semed.co.th/about", sslNotBefore: "2026-09-30T00:00:00Z", sslNotAfter: "2026-12-29T00:00:00Z", sslIssuer: "WE1", sslErrors: "None" },
      { id: 7, name: "เครื่องใบปีเดียว", checkType: "http", target: "https://x.example", sslNotBefore: "2026-01-01T00:00:00Z", sslNotAfter: "2026-12-01T00:00:00Z", sslIssuer: "Sectigo", sslErrors: "None" },
      { id: 8, name: "ใบต่ออายุเองแต่ใกล้หมด", checkType: "http", target: "https://y.example", sslNotBefore: "2026-08-20T00:00:00Z", sslNotAfter: "2026-11-18T00:00:00Z", sslIssuer: "R3", sslErrors: "None" },
    ],
    contracts: [{ id: 3, contractNo: "CT-2568-0001", title: "เช่า VPS SERVER", endDate: new Date("2027-06-14T00:00:00Z"), vendorName: "Hostatom", value: 39864, billingCycle: "yearly" }],
  }, now, { domainDays: DEFAULT_POLICY.alertWindows.domain, certDays: DEFAULT_POLICY.alertWindows.cert });
  assert.equal(items.filter((i) => i.name === "semed.co.th" && i.kind === "ssl").length, 1);
  const byKey = new Map(items.map((i) => [i.key, i]));
  assert.equal(byKey.get("d1")?.days, 71);
  assert.equal(byKey.get("d1")?.alert, true);
  assert.equal(byKey.get("d2")?.alert, false); // 117 วัน
  assert.equal(byKey.get("s5")?.auto, true);
  assert.equal(byKey.get("s5")?.alert, false); // 47 วัน แต่ต่ออายุเอง
  assert.equal(byKey.get("s7")?.alert, true);  // ใบรายปี 19 วัน
  assert.equal(byKey.get("s8")?.alert, true);  // ต่ออายุเองแต่เหลือ 6 วัน
  assert.equal(byKey.get("c3")?.alert, false);
  assert.equal(byKey.get("d4")?.alert, false); // 64 วัน แต่ผูกสัญญา
  assert.equal(byKey.get("d4")?.href, "/contracts/CT-2569-0006");
  assert.match(byKey.get("d4")?.sub ?? "", /CT-2569-0006/);
  assert.match(byKey.get("d1")?.source ?? "", /999 บาท\/ปี/);
  assert.deepEqual(items.map((i) => i.days), [...items.map((i) => i.days)].sort((a, b) => a - b));
  const alerts = buildDomainExpiryAlerts(items);
  assert.deepEqual(alerts.map((a) => a.entityId).sort((a, b) => a - b), [-8, -7, 1]);
});

test("buildServiceDownAlerts: เฉพาะที่ล่ม ผลยังสด และไม่ได้หยุดตรวจ", () => {
  const nowMs = at("2026-11-12T06:30:00Z");
  const base = { target: "https://semedhis.azurewebsites.net", statusSince: new Date("2026-11-12T06:10:00Z"), failSince: new Date("2026-11-12T06:05:00Z"), lastError: "timeout", pausedUntil: null };
  const out = buildServiceDownAlerts([
    { ...base, id: 1, name: "HIS", status: "down", lastCheckedAt: new Date("2026-11-12T06:25:00Z") },
    { ...base, id: 2, name: "เก่า", status: "down", lastCheckedAt: new Date("2026-11-12T05:00:00Z") },
    { ...base, id: 3, name: "หยุด", status: "down", lastCheckedAt: new Date("2026-11-12T06:25:00Z"), pausedUntil: new Date("2026-11-12T08:00:00Z") },
    { ...base, id: 4, name: "ปกติ", status: "up", lastCheckedAt: new Date("2026-11-12T06:25:00Z") },
  ], nowMs);
  assert.deepEqual(out.map((o) => o.entityId), [1]);
  assert.match(out[0].sub, /25 นาที/);
});
