import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNasReport, thaiDayStartIso, thaiDayUtc, nasAgeText, nasFreshness } from "./report-util";

const NOW = new Date("2026-10-03T05:00:00Z");

test("thaiDayUtc: 23:30 UTC คือวันถัดไปตามเวลาไทย", () => {
  assert.equal(thaiDayUtc(new Date("2026-10-02T23:30:00Z")).toISOString(), "2026-10-03T00:00:00.000Z");
  assert.equal(thaiDayUtc(new Date("2026-10-03T16:59:59Z")).toISOString(), "2026-10-03T00:00:00.000Z");
  assert.equal(thaiDayUtc(new Date("2026-10-03T17:00:00Z")).toISOString(), "2026-10-04T00:00:00.000Z");
});

test("thaiDayStartIso: คืนเวลาเที่ยงคืนไทยจริงของวันนั้น", () => {
  assert.equal(thaiDayStartIso(new Date("2026-10-03T00:00:00Z")), "2026-10-02T17:00:00.000Z");
});

test("parseNasReport: ซองข้อมูลปกติ + ตัด BOM", () => {
  const r = parseNasReport('﻿{"collectedAt":"2026-10-03T04:00:00Z","loadInfo":{"data":{}}}', NOW);
  assert.equal(r.kind, "data");
  if (r.kind === "data") assert.equal(r.collectedAt?.toISOString(), "2026-10-03T04:00:00.000Z");
});

test("parseNasReport: เวลาเก็บข้อมูลล้ำหน้าเกิน 10 นาที → ไม่เชื่อ (null)", () => {
  const r = parseNasReport('{"collectedAt":"2026-10-04T04:00:00Z","loadInfo":{}}', NOW);
  assert.equal(r.kind, "data");
  if (r.kind === "data") assert.equal(r.collectedAt, null);
});

test("parseNasReport: ซองแจ้งว่าตัวส่งอ่าน NAS ไม่ได้", () => {
  const r = parseNasReport('{"ok":false,"stage":"smb","code":"1326"}', NOW);
  assert.deepEqual(r, { kind: "collector-error", message: "smb: 1326" });
});

test("parseNasReport: ไม่ใช่ JSON / ไม่ใช่ object", () => {
  assert.equal(parseNasReport("hello", NOW).kind, "invalid");
  assert.equal(parseNasReport("[1,2]", NOW).kind, "invalid");
  assert.equal(parseNasReport("  ", NOW).kind, "invalid");
});

test("nasFreshness: fresh / late / offline / never by age of collectedAt", () => {
  const now = Date.parse("2026-10-11T12:00:00Z"), ago = (h: number) => new Date(now - h * 3_600_000);
  assert.equal(nasFreshness({ collectedAt: ago(1), lastReportAt: ago(0.1) }, now).level, "fresh");
  assert.equal(nasFreshness({ collectedAt: ago(3.5), lastReportAt: ago(0.1) }, now).level, "late");
  assert.equal(nasFreshness({ collectedAt: ago(25), lastReportAt: ago(0.1) }, now).level, "offline");
  assert.deepEqual(nasFreshness({ collectedAt: null, lastReportAt: null }, now), { level: "never", ageMs: null, forwarderAgeMs: null, forwarderAlive: false, stuck: "forwarder" });
});

test("nasFreshness: tells where the data is stuck", () => {
  const now = Date.parse("2026-10-11T12:00:00Z"), ago = (h: number) => new Date(now - h * 3_600_000);
  assert.equal(nasFreshness({ collectedAt: ago(1), lastReportAt: ago(0.5) }, now).stuck, null);
  assert.equal(nasFreshness({ collectedAt: ago(80), lastReportAt: ago(0.5) }, now).stuck, "nas");
  assert.equal(nasFreshness({ collectedAt: ago(80), lastReportAt: ago(0.5), lastCollectorError: "smb: 1326" }, now).stuck, "smb");
  assert.equal(nasFreshness({ collectedAt: ago(80), lastReportAt: ago(80) }, now).stuck, "forwarder");
  assert.equal(nasFreshness({ collectedAt: "2026-10-11T02:00:00Z", lastReportAt: "2026-10-11T11:30:00Z" }, now).level, "late");
});

test("nasAgeText", () => {
  assert.equal(nasAgeText(20_000), "เมื่อสักครู่");
  assert.equal(nasAgeText(5 * 60_000), "5 นาทีก่อน");
  assert.equal(nasAgeText(3 * 3_600_000), "3 ชั่วโมงก่อน");
  assert.equal(nasAgeText(47 * 3_600_000), "47 ชั่วโมงก่อน");
  assert.equal(nasAgeText(80 * 3_600_000), "3 วันก่อน");
});
