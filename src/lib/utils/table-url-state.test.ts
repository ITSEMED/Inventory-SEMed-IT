import { test } from "node:test";
import assert from "node:assert/strict";
import {
  packColFilters, unpackColFilters, serializeTableState, parseTableState, MAX_FILTER_PARAM,
} from "./table-url-state";

// ── ตัวกรองรายคอลัมน์ยัดเป็น param เดียว ────────────────────────────────────
// แยก param ต่อคอลัมน์จะชนกันข้ามตารางและทำให้ URL บวม

test("แพ็กแล้วแกะกลับต้องได้ค่าเดิมเป๊ะ", () => {
  const f = { brand: "Dell", dept: "IT" };
  assert.deepEqual(unpackColFilters(packColFilters(f)!), f);
});

test("ไม่มีตัวกรอง = ไม่ต้องมี param", () => {
  assert.equal(packColFilters({}), null);
  assert.equal(packColFilters({ brand: "" }), null, "ค่าว่างไม่นับว่ากรอง");
});

test("ค่าที่มีอักขระคั่น (~ หรือ ,) ต้องไม่ทำให้แกะผิด", () => {
  const f = { note: "a,b~c", brand: "Dell" };
    assert.deepEqual(unpackColFilters(packColFilters(f)!), f);
});

test("ภาษาไทยและช่องว่างต้องรอด", () => {
  const f = { dept: "แผนกบัญชี", user: "สมชาย ใจดี" };
  assert.deepEqual(unpackColFilters(packColFilters(f)!), f);
});

test("แกะค่าที่พังต้องข้ามไป ไม่ throw และไม่ทำให้ทั้งตารางพัง", () => {
  assert.deepEqual(unpackColFilters(""), {});
  assert.deepEqual(unpackColFilters("ไม่มีตัวคั่นเลย"), {}, "ไม่มี ~ = ไม่ใช่ตัวกรอง");
  assert.deepEqual(unpackColFilters("~ค่าที่ไม่มีชื่อคอลัมน์"), {});
  assert.deepEqual(unpackColFilters("brand~%E0%A8"), {}, "percent-encoding พัง (คนแก้ URL มั่ว) ต้องไม่ throw");
  assert.deepEqual(unpackColFilters("brand~Dell,พัง"), { brand: "Dell" }, "ส่วนที่ดีต้องรอด");
});

test(`ตัวกรองเยอะเกิน ${MAX_FILTER_PARAM} ตัวอักษร ต้องยอมทิ้ง ไม่ทำ URL พัง`, () => {
  const huge = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`col${i}`, "x".repeat(40)]));
  assert.equal(packColFilters(huge), null);
});

// ── ประกอบ/อ่าน query string ────────────────────────────────────────────────

test("ค่า default ไม่เขียนลง URL — ลิงก์เปล่าต้องหมายถึงสถานะตั้งต้นเสมอ", () => {
  const out = serializeTableState({ search: "", statusFilter: "all", sortKey: null, sortDir: "asc", page: 1, dateFrom: "", dateTo: "", colFilters: {} });
  assert.deepEqual(Object.values(out).filter((v) => v !== null), []);
});

test("เขียนเฉพาะค่าที่ไม่ใช่ default", () => {
  const out = serializeTableState({ search: "dell", statusFilter: "active", sortKey: "name", sortDir: "desc", page: 3, dateFrom: "2026-01-01", dateTo: "", colFilters: { brand: "HP" } });
  assert.equal(out.q, "dell");
  assert.equal(out.s, "active");
  assert.equal(out.sort, "name:desc");
  assert.equal(out.p, "3");
  assert.equal(out.df, "2026-01-01");
  assert.equal(out.dt, null);
  assert.ok(out.f);
});

test("หน้าแรกไม่เขียนลง URL", () => {
  assert.equal(serializeTableState({ search: "", statusFilter: "all", sortKey: null, sortDir: "asc", page: 1, dateFrom: "", dateTo: "", colFilters: {} }).p, null);
});

test("อ่านกลับได้ครบ", () => {
  const p = new URLSearchParams("q=dell&s=active&sort=name:desc&p=3&df=2026-01-01");
  const st = parseTableState(p);
  assert.equal(st.search, "dell");
  assert.equal(st.statusFilter, "active");
  assert.equal(st.sortKey, "name");
  assert.equal(st.sortDir, "desc");
  assert.equal(st.page, 3);
  assert.equal(st.dateFrom, "2026-01-01");
});

test("URL เปล่า = สถานะตั้งต้น ไม่ใช่ค่าเพี้ยน", () => {
  const st = parseTableState(new URLSearchParams(""));
  assert.equal(st.search, "");
  assert.equal(st.statusFilter, "all");
  assert.equal(st.sortKey, null);
  assert.equal(st.page, 1);
});

test("ค่าที่คนแก้ URL มั่ว ๆ ต้องไม่ทำให้ตารางพัง", () => {
  const st = parseTableState(new URLSearchParams("p=ไม่ใช่ตัวเลข&sort=&s="));
  assert.equal(st.page, 1);
  assert.equal(st.sortKey, null);
  assert.equal(st.statusFilter, "all");
});

test("sort ที่ไม่มีทิศทางถือว่า asc · ทิศทางแปลก ๆ ก็ asc", () => {
  assert.equal(parseTableState(new URLSearchParams("sort=name")).sortDir, "asc");
  assert.equal(parseTableState(new URLSearchParams("sort=name:xxx")).sortDir, "asc");
});

// ── namespace สำหรับหน้าที่มีสองตาราง ───────────────────────────────────────

test("ตารางคนละตัวในหน้าเดียวกันต้องไม่กวนกัน", () => {
  const a = serializeTableState({ search: "x", statusFilter: "all", sortKey: null, sortDir: "asc", page: 1, dateFrom: "", dateTo: "", colFilters: {} }, "hist");
  assert.equal(a["hist.q"], "x");
  assert.equal(parseTableState(new URLSearchParams("hist.q=x&q=y"), "hist").search, "x");
  assert.equal(parseTableState(new URLSearchParams("hist.q=x&q=y")).search, "y");
});
