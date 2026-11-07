import { test } from "node:test";
import assert from "node:assert/strict";
import { addMySent, applyMySentSnaps, parseMySent, pruneMySent, MY_SENT_MAX, type MySent, type MySentSnap } from "./my-sent.pure";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 7, 3, 0, 0);
const snap = (closedAt: number | null): MySentSnap => ({
  no: "RQ-1", title: "x", svc: "repair", kindLabel: "แจ้งปัญหา", status: "s", tone: "info", createdAt: NOW - DAY, closedAt,
});
const tok = (i: number) => `AAAA${String(i).padStart(4, "0")}`;

test("parseMySent: ค่าเสีย/รหัสผิด/ซ้ำ ถูกทิ้ง", () => {
  assert.deepEqual(parseMySent(null), []);
  assert.deepEqual(parseMySent("{bad"), []);
  assert.deepEqual(parseMySent(JSON.stringify({ k: "repair" })), []);
  const list = parseMySent(JSON.stringify([
    { k: "repair", t: "ABCD1234", at: 1 },
    { k: "repair", t: "ABCD1234", at: 2 },
    { k: "nope", t: "ABCD1234", at: 1 },
    { k: "loan", t: "abcd1234", at: 1 },
    { k: "loan", t: "ABCD12IL", at: 1 },
    { k: "idea", t: "ZZZZ9999", at: 3, snap: { bad: true } },
  ]));
  assert.deepEqual(list, [{ k: "repair", t: "ABCD1234", at: 1 }, { k: "idea", t: "ZZZZ9999", at: 3 }]);
});

test("pruneMySent: ปิดแล้วเก็บ 7 วันนับจากวันปิด · ยังไม่ปิดไม่หมดอายุ", () => {
  const list: MySent[] = [
    { k: "repair", t: tok(1), at: NOW - 400 * DAY, snap: snap(null) },
    { k: "repair", t: tok(2), at: NOW - 30 * DAY, snap: snap(NOW - 6 * DAY) },
    { k: "repair", t: tok(3), at: NOW - 30 * DAY, snap: snap(NOW - 7 * DAY) },
    { k: "repair", t: tok(4), at: NOW - 400 * DAY },
  ];
  assert.deepEqual(pruneMySent(list, NOW).map((e) => e.t), [tok(2), tok(1), tok(4)]);
});

test("pruneMySent: เกิน 10 ดันเรื่องปิดแล้วที่เก่าสุดออกก่อน", () => {
  const list: MySent[] = Array.from({ length: 12 }, (_, i) => ({
    k: "repair" as const, t: tok(i), at: NOW - i * 1000, snap: snap(i === 2 || i === 5 ? NOW - DAY : null),
  }));
  const out = pruneMySent(list, NOW).map((e) => e.t);
  assert.equal(out.length, MY_SENT_MAX);
  assert.ok(!out.includes(tok(2)) && !out.includes(tok(5)));
  // ไม่มีเรื่องปิดเหลือแล้ว → ดันเรื่องเก่าสุด
  const open = Array.from({ length: 11 }, (_, i) => ({ k: "repair" as const, t: tok(i), at: NOW - i }));
  assert.ok(!pruneMySent(open, NOW).some((e) => e.t === tok(10)));
});

test("addMySent: ใหม่สุดอยู่บน และรหัสเดิมไม่เพิ่มซ้ำ", () => {
  let list = addMySent([], { k: "repair", t: tok(1) }, NOW - 10);
  list = addMySent(list, { k: "loan", t: tok(2) }, NOW - 5);
  list = addMySent(list, { k: "repair", t: tok(1) }, NOW);
  assert.deepEqual(list.map((e) => e.t), [tok(1), tok(2)]);
  // ประเภทต่างกันรหัสเดียวกันเป็นคนละเรื่อง
  assert.equal(addMySent(list, { k: "idea", t: tok(1) }, NOW).length, 3);
});

test("applyMySentSnaps: null = ไม่พบแล้วทิ้ง · ไม่มีในผลคงเดิม · ปิดเกิน 7 วันหลุด", () => {
  const list: MySent[] = [
    { k: "repair", t: tok(1), at: NOW - 3 },
    { k: "repair", t: tok(2), at: NOW - 2 },
    { k: "repair", t: tok(3), at: NOW - 1 },
    { k: "repair", t: tok(4), at: NOW },
  ];
  const out = applyMySentSnaps(list, {
    [`repair:${tok(1)}`]: snap(null),
    [`repair:${tok(2)}`]: null,
    [`repair:${tok(4)}`]: snap(NOW - 8 * DAY),
  }, NOW);
  assert.deepEqual(out.map((e) => e.t), [tok(3), tok(1)]);
  assert.equal(out[1].snap?.closedAt, null);
});
