import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSeatLedger, entitledSeats, freeSeats, groupLicensePlans, joinSeatBases, licenseVerdict, matchesLicenseFilter, overBy, shortThaiDate,
  summarizeLicenses, termBar, termElapsedPct, termWindow, usedSeats, type LicenseCore,
} from "./license-view.pure";

const TODAY = "2026-10-07";
const plan = (used: number, total: number | null, perSeatYear: number | null = null, name = "ที่นั่ง", id = 1) => ({ id, name, used, total, perSeatYear });
const lic = (over: Partial<LicenseCore> = {}): LicenseCore => ({
  id: 1, cancelled: false, startISO: "2026-04-03", endISO: "2027-04-02", daysToExpiry: 177, expiringWindowDays: 90, plans: [plan(117, 123, 1030)], yearly: 126690, ...over,
});

test("ที่นั่ง: ใช้/สิทธิ์/ว่าง/เกิน นับรายแผน — แผนที่ว่างชดเชยแผนที่เกินไม่ได้", () => {
  const l = lic({ plans: [plan(117, 123, 1030, "Basic", 1), plan(19, 17, 3450, "Standard", 2)] });
  assert.equal(usedSeats(l), 136);
  assert.equal(entitledSeats(l), 140);
  assert.equal(freeSeats(l), 6);
  assert.equal(overBy(l), 2);
});

test("ที่นั่ง: แผนที่ไม่ได้ระบุจำนวนสิทธิ์ไม่นับว่าเกินหรือว่าง และสิทธิ์รวมเป็น null เมื่อไม่มีแผนไหนระบุ", () => {
  const l = lic({ plans: [plan(8, null)] });
  assert.equal(entitledSeats(l), null);
  assert.equal(overBy(l), 0);
  assert.equal(freeSeats(l), 0);
});

test("สถานะสิทธิ์: เรียงตามความร้ายแรง ยกเลิก > หมดอายุ > ใช้เกินสิทธิ์ > ใกล้หมดอายุ > อยู่ในสิทธิ์", () => {
  assert.equal(licenseVerdict(lic()).kind, "ok");
  assert.equal(licenseVerdict(lic({ daysToExpiry: 90 })).kind, "expiring");
  assert.equal(licenseVerdict(lic({ daysToExpiry: 91 })).kind, "ok");
  assert.equal(licenseVerdict(lic({ daysToExpiry: 0 })).kind, "expiring");
  assert.deepEqual(licenseVerdict(lic({ daysToExpiry: 21, plans: [plan(4, 3)] })), { kind: "over", label: "ใช้เกินสิทธิ์ 1 ที่นั่ง" });
  assert.deepEqual(licenseVerdict(lic({ daysToExpiry: -12, plans: [plan(4, 3)] })), { kind: "expired", label: "สิทธิ์หมดอายุแล้ว 12 วัน" });
  assert.equal(licenseVerdict(lic({ daysToExpiry: -12, cancelled: true })).kind, "cancelled");
  assert.equal(licenseVerdict(lic({ endISO: null, daysToExpiry: null })).kind, "ok");
});

test("ตัวกรอง: ใบที่ยกเลิกแล้วไม่ติดกลุ่มหมดอายุ/เกินสิทธิ์/ใกล้หมดอายุ", () => {
  const dead = lic({ cancelled: true, daysToExpiry: -5, plans: [plan(4, 3)] });
  assert.equal(matchesLicenseFilter(dead, "cancelled"), true);
  assert.equal(matchesLicenseFilter(dead, "expired"), false);
  assert.equal(matchesLicenseFilter(dead, "over"), false);
  assert.equal(matchesLicenseFilter(dead, "expiring"), false);
  assert.equal(matchesLicenseFilter(dead, "all"), true);
  assert.equal(matchesLicenseFilter(lic({ daysToExpiry: 30 }), "expiring"), true);
  assert.equal(matchesLicenseFilter(lic({ daysToExpiry: -1 }), "expiring"), false);
});

test("สรุปทะเบียน: ตัวเลขของข้อมูลจริง 7 ต.ค. 2569 (M365 สองแผน + EPP)", () => {
  const s = summarizeLicenses([
    lic({ id: 2, plans: [plan(117, 123, 1030, "Basic", 2), plan(16, 17, 3450, "Standard", 3)], yearly: 185340 }),
    lic({ id: 1, startISO: "2026-04-15", endISO: "2027-04-04", daysToExpiry: 179, plans: [plan(105, 120, 850)], yearly: 102000 }),
  ]);
  assert.deepEqual(s, {
    active: 2, inRights: 2, over: 0, expired: 0, expiring: 0, nextRenewalDays: 177,
    yearlyTotal: 287340, used: 238, entitled: 260, free: 22, freeCostYear: 6 * 1030 + 1 * 3450 + 15 * 850,
  });
});

test("สรุปทะเบียน: ใบที่ยกเลิกไม่นับ · ใบซื้อขาด (ไม่มีราคาต่อปี) ไม่นับเป็นมูลค่าที่นั่งว่าง · ใบหมดอายุไม่เป็นการต่ออายุครั้งถัดไป", () => {
  const s = summarizeLicenses([
    lic({ id: 1, daysToExpiry: -12, plans: [plan(2, 2, 19500)], yearly: 39000 }),
    lic({ id: 2, daysToExpiry: 69, plans: [plan(4, 3, 15900)], yearly: 47700 }),
    lic({ id: 3, endISO: null, daysToExpiry: null, plans: [plan(21, 25, null)], yearly: null }),
    lic({ id: 4, cancelled: true, daysToExpiry: 10, plans: [plan(0, 1, 14900)], yearly: 14900 }),
  ]);
  assert.equal(s.active, 3);
  assert.equal(s.inRights, 1);
  assert.equal(s.over, 1);
  assert.equal(s.expired, 1);
  assert.equal(s.expiring, 1);
  assert.equal(s.nextRenewalDays, 69);
  assert.equal(s.yearlyTotal, 86700);
  assert.equal(s.free, 4);
  assert.equal(s.freeCostYear, 0);
});

test("สรุปทะเบียน: ไม่มีใบที่มีวันหมดอายุข้างหน้า → การต่ออายุครั้งถัดไปเป็น null", () => {
  assert.equal(summarizeLicenses([lic({ endISO: null, daysToExpiry: null })]).nextRenewalDays, null);
  assert.equal(summarizeLicenses([]).nextRenewalDays, null);
});

test("แกนเวลา: ช่วงครอบวันเริ่มเก่าสุดถึงวันหมดอายุไกลสุด มีเส้นวันนี้และขีดเดือน", () => {
  const all = [lic(), lic({ startISO: "2026-04-15", endISO: "2027-04-04" })];
  const w = termWindow(all, TODAY);
  assert.equal(w.startMs, Date.UTC(2026, 3, 3));
  assert.equal(w.endMs, Date.UTC(2027, 3, 4));
  assert.ok(w.todayPct > 50 && w.todayPct < 52, `todayPct ${w.todayPct}`);
  assert.deepEqual(w.ticks.map((t) => t.label), ["พ.ค. 69", "ก.ค. 69", "ก.ย. 69", "พ.ย. 69", "ม.ค. 70", "มี.ค. 70"]);
  assert.ok(w.ticks.every((t, i) => i === 0 || t.pct > w.ticks[i - 1].pct));
});

test("แกนเวลา: ย้อนอดีตไม่เกิน 400 วัน · ใบที่ไม่มีวันหมดอายุไม่ดึงช่วง · ไม่มีใบเลยก็ไม่พัง", () => {
  const w = termWindow([lic({ startISO: "2020-01-01", endISO: "2026-12-15" }), lic({ startISO: "2015-01-01", endISO: null })], TODAY);
  assert.equal(w.startMs, Date.UTC(2026, 9, 7) - 400 * 86_400_000);
  assert.equal(w.endMs, Date.UTC(2026, 9, 7) + 120 * 86_400_000);
  const empty = termWindow([], TODAY);
  assert.ok(Number.isFinite(empty.startMs) && Number.isFinite(empty.endMs) && empty.endMs > empty.startMs);
});

test("แถบอายุสิทธิ์: ส่วนที่เหลือชิดขวา · หมดอายุแล้วไม่มีส่วนที่เหลือ · ไม่มีวันหมดอายุยาวถึงสุดแกน", () => {
  const all = [lic(), lic({ startISO: "2025-09-26", endISO: "2026-09-25" }), lic({ startISO: "2024-03-01", endISO: null })];
  const w = termWindow(all, TODAY);
  const live = termBar(all[0], w, TODAY);
  assert.equal(live.expired, false);
  assert.ok(Math.abs(live.left + live.width - 100) < 0.01, "ใบที่หมดอายุไกลสุดจบที่ขอบขวาของแกน");
  assert.ok(live.remainPct > 45 && live.remainPct < 52, `remain ${live.remainPct}`);
  const dead = termBar(all[1], w, TODAY);
  assert.equal(dead.expired, true);
  assert.equal(dead.remainPct, 0);
  assert.ok(dead.left + dead.width < w.todayPct);
  const open = termBar(all[2], w, TODAY);
  assert.deepEqual({ open: open.open, left: open.left, width: open.width, remainPct: open.remainPct }, { open: true, left: 0, width: 100, remainPct: 0 });
});

test("อายุสิทธิ์ที่ผ่านไป: กลางอายุ ≈ 51% · เลยวันหมดอายุ = 100 · วาดไม่ได้เมื่อขาดวันใดวันหนึ่ง", () => {
  const p = termElapsedPct(lic(), TODAY);
  assert.ok(p != null && p > 51 && p < 52, `elapsed ${p}`);
  assert.equal(termElapsedPct(lic({ startISO: "2025-09-26", endISO: "2026-09-25" }), TODAY), 100);
  assert.equal(termElapsedPct(lic({ startISO: null }), TODAY), null);
  assert.equal(termElapsedPct(lic({ endISO: null }), TODAY), null);
});

test("ป้ายวันที่สั้น: พ.ศ. 2 หลัก ไม่ขึ้นกับเขตเวลาของเครื่อง", () => {
  assert.equal(shortThaiDate("2027-04-02"), "2 เม.ย. 70");
  assert.equal(shortThaiDate("2026-12-31"), "31 ธ.ค. 69");
  assert.equal(shortThaiDate("2027-01-01"), "1 ม.ค. 70");
});

test("รวมแผนย่อย: แผนย่อยเข้าใบแม่ คงลำดับใบแม่ · แผนย่อยที่ใบแม่หายขึ้นเป็นใบเดี่ยว", () => {
  const rows = [
    { id: 3, parentLicenseId: 2 }, { id: 2, parentLicenseId: null }, { id: 1, parentLicenseId: null }, { id: 9, parentLicenseId: 77 },
  ];
  const g = groupLicensePlans(rows);
  assert.deepEqual(g.map((x) => [x.parent.id, x.children.map((c) => c.id)]), [[2, [3]], [1, []], [9, []]]);
});

test("ฐานนับที่นั่งของหลายแผน: คำขึ้นต้นที่ซ้ำกันเขียนครั้งเดียว", () => {
  assert.equal(joinSeatBases(["พนักงานที่ใช้ M365 Basic", "พนักงานที่ใช้ M365 Standard"]), "พนักงานที่ใช้ M365 Basic / Standard");
  assert.equal(joinSeatBases(["เครื่องที่ติดตั้ง EDR"]), "เครื่องที่ติดตั้ง EDR");
  assert.equal(joinSeatBases(["เครื่องที่ติดตั้ง EDR", "เครื่องที่ติดตั้ง EDR"]), "เครื่องที่ติดตั้ง EDR");
  assert.equal(joinSeatBases(["เครื่องที่ติดตั้ง EDR", "พนักงานที่ใช้ M365 Basic"]), "เครื่องที่ติดตั้ง EDR · พนักงานที่ใช้ M365 Basic");
  assert.equal(joinSeatBases([]), null);
});

const seat = (dept: string | null, label = "x", kind: "employee" | "computer" | "manual" = "employee", extra: object = {}) => ({ kind, label, detail: null, dept, ...extra });

test("บัญชีที่นั่ง: 1 แถว = 1 แผนก เรียงมากไปน้อย นับแยกตามแผน และคิดค่าใช้จ่ายตามราคาของแต่ละแผน", () => {
  const l = buildSeatLedger([
    { name: "Basic", total: 6, perSeatYear: 1030, seats: [seat("ทะเบียน"), seat("ทะเบียน"), seat("บริหาร"), seat(null, "hr@", "manual", { manualId: 9 })] },
    { name: "Standard", total: 4, perSeatYear: 3450, seats: [seat("ทะเบียน"), seat("ข้อมูล"), seat("ข้อมูล")] },
  ]);
  assert.deepEqual(l.rows.map((r) => [r.name, r.counts, r.total, r.costYear]), [
    ["ทะเบียน", [2, 1], 3, 2 * 1030 + 3450],
    ["ข้อมูล", [0, 2], 2, 2 * 3450],
    ["บริหาร", [1, 0], 1, 1030],
  ]);
  assert.deepEqual([l.manual?.counts, l.manual?.costYear, l.manual?.holders[0].manualId], [[1, 0], 1030, 9]);
  assert.deepEqual([l.free, l.freeTotal, l.freeCostYear, l.overBy, l.used, l.entitled], [[2, 1], 3, 2 * 1030 + 3450, 0, 7, 10]);
  // ปิดบัญชี: ใช้อยู่ + ยังว่าง = สิทธิ์ที่ซื้อ และเงินทุกแถวรวมกันเท่ากับค่าลิขสิทธิ์ทั้งใบ
  assert.equal(l.used + l.freeTotal, l.entitled);
  const money = [...l.rows, l.manual!].reduce((s, r) => s + (r.costYear ?? 0), 0) + (l.freeCostYear ?? 0);
  assert.equal(money, 6 * 1030 + 4 * 3450);
});

test("บัญชีที่นั่ง: ไม่มีแผนกรวมเป็นแถวเดียว · จำนวนเท่ากันเรียงตามชื่อ · ผู้ถือเก็บลำดับแผนไว้", () => {
  const l = buildSeatLedger([{ name: "ที่นั่ง", total: 5, perSeatYear: 850, seats: [seat(null, "PC-1", "computer"), seat("  ", "PC-2", "computer"), seat("ข", "PC-3", "computer"), seat("ก", "PC-4", "computer")] }]);
  assert.deepEqual(l.rows.map((r) => [r.name, r.total]), [["ไม่ระบุแผนก", 2], ["ก", 1], ["ข", 1]]);
  assert.deepEqual(l.rows[0].holders.map((h) => [h.label, h.plan]), [["PC-1", 0], ["PC-2", 0]]);
  assert.equal(l.manual, null);
});

test("บัญชีที่นั่ง: ใช้เกินสิทธิ์ไม่มีที่นั่งว่างติดลบ · ไม่รู้ราคาต่อที่นั่งค่าใช้จ่ายเป็น null · ไม่ระบุจำนวนสิทธิ์ปิดบัญชีไม่ได้", () => {
  const over = buildSeatLedger([{ name: "ที่นั่ง", total: 1, perSeatYear: null, seats: [seat("ก"), seat("ก"), seat("ก")] }]);
  assert.deepEqual([over.free, over.overBy, over.rows[0].costYear, over.freeCostYear], [[0], 2, null, 0]);
  const open = buildSeatLedger([{ name: "ที่นั่ง", total: null, perSeatYear: 100, seats: [seat("ก")] }]);
  assert.deepEqual([open.entitled, open.freeTotal, open.overBy, open.rows[0].costYear], [null, 0, 0, 100]);
  const empty = buildSeatLedger([{ name: "ที่นั่ง", total: 3, perSeatYear: 100, seats: [] }]);
  assert.deepEqual([empty.rows.length, empty.manual, empty.freeTotal, empty.freeCostYear, empty.used], [0, null, 3, 300, 0]);
});
