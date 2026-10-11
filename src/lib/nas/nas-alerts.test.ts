import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNasAlerts, type NasAlertDevice } from "./nas-alerts";

const NOW = Date.parse("2026-10-08T05:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000);

function device(over: Partial<NasAlertDevice> = {}): NasAlertDevice {
  return {
    id: 3, name: "NAS หลัก", lowSpaceThresholdGb: 2048, health: "ok", reasons: [],
    lastReportAt: hoursAgo(1), collectedAt: hoursAgo(1), lastCollectorError: null, createdAt: hoursAgo(500),
    volumes: [{ id: 7, name: "Volume 1", sizeGb: 35726, freeGb: 7288, isLowSpace: false }],
    ...over,
  };
}

test("nas alerts: เครื่องปกติ ข้อมูลสด ไม่มีแจ้งเตือนเลย", () => {
  const r = buildNasAlerts([device()], NOW);
  assert.deepEqual(r, { nasLowSpace: [], nasDegraded: [], nasOffline: [] });
});

test("nas alerts: พื้นที่ต่ำ — หนึ่งรายการต่อวอลุ่ม ผูกกับ id ของวอลุ่ม และเกณฑ์เป็นลายนิ้วมือเงื่อนไข", () => {
  const r = buildNasAlerts([device({ volumes: [
    { id: 7, name: "Volume 1", sizeGb: 35726, freeGb: 1024, isLowSpace: true },
    { id: 8, name: "Volume 2", sizeGb: 1000, freeGb: 900, isLowSpace: false },
  ] })], NOW);
  assert.equal(r.nasLowSpace.length, 1);
  assert.equal(r.nasLowSpace[0].entityId, 7);
  assert.equal(r.nasLowSpace[0].conditionParts, "2048");
  assert.match(r.nasLowSpace[0].sub, /เหลือ 1\.0 TB จาก 34\.9 TB · ต่ำกว่าเกณฑ์ 2\.0 TB/);
  assert.equal(r.nasLowSpace[0].href, "/network/nas?nas=3");
});

test("nas alerts: สถานะผิดปกติ — สาเหตุเป็นลายนิ้วมือ เปลี่ยนสาเหตุแล้วการพักเตือนเดิมหมดผล", () => {
  const a = buildNasAlerts([device({ health: "degraded", reasons: ["Storage Pool 1 เสื่อมสภาพ"] })], NOW).nasDegraded[0];
  const b = buildNasAlerts([device({ health: "degraded", reasons: ["Storage Pool 1 เสื่อมสภาพ", "ดิสก์ช่อง 2 เสีย"] })], NOW).nasDegraded[0];
  assert.equal(a.entityId, 3);
  assert.match(a.sub, /Storage Pool 1/);
  assert.notEqual(a.conditionParts, b.conditionParts);
  assert.equal(buildNasAlerts([device({ health: "degraded" })], NOW).nasDegraded[0].sub, "ดิสก์หรือ RAID อยู่ในสถานะผิดปกติ");
});

test("nas alerts: ข้อมูลไม่เข้า — เกณฑ์ 3 ชั่วโมงนับจากเวลาที่ NAS เก็บข้อมูล", () => {
  assert.equal(buildNasAlerts([device({ collectedAt: hoursAgo(2.9), lastReportAt: hoursAgo(1) })], NOW).nasOffline.length, 0);
  assert.match(buildNasAlerts([device({ collectedAt: hoursAgo(5), lastReportAt: hoursAgo(1) })], NOW).nasOffline[0].sub, /ไม่มีข้อมูลใหม่มา 5 ชั่วโมง · ตัวส่งยังทำงาน แต่สคริปต์บน NAS ไม่เขียนไฟล์ใหม่/);
  const r = buildNasAlerts([device({ collectedAt: hoursAgo(30), lastReportAt: hoursAgo(30) })], NOW).nasOffline;
  assert.equal(r.length, 1);
  assert.match(r[0].sub, /ไม่มีข้อมูลใหม่มา 30 ชั่วโมง · เครื่องตัวส่งไม่ติดต่อเข้ามา/);
});

test("nas alerts: ขาดการติดต่อ — แยกสาเหตุได้ว่าตัวส่งดับ สคริปต์บน NAS หยุด หรืออ่าน NAS ไม่ได้", () => {
  const scriptStopped = buildNasAlerts([device({ collectedAt: hoursAgo(72), lastReportAt: hoursAgo(1) })], NOW).nasOffline[0];
  assert.match(scriptStopped.sub, /3 วัน · ตัวส่งยังทำงาน แต่สคริปต์บน NAS ไม่เขียนไฟล์ใหม่/);
  const smb = buildNasAlerts([device({ collectedAt: hoursAgo(72), lastReportAt: hoursAgo(1), lastCollectorError: "smb: win32 1326" })], NOW).nasOffline[0];
  assert.match(smb.sub, /อ่าน NAS ไม่ได้ \(smb: win32 1326\)/);
});

test("nas alerts: เครื่องที่เพิ่งลงทะเบียนยังไม่เตือน จนกว่าจะเกิน 24 ชั่วโมงโดยไม่มีข้อมูล", () => {
  const fresh = device({ collectedAt: null, lastReportAt: null, createdAt: hoursAgo(2), volumes: [] });
  assert.equal(buildNasAlerts([fresh], NOW).nasOffline.length, 0);
  const old = buildNasAlerts([{ ...fresh, createdAt: hoursAgo(40) }], NOW).nasOffline;
  assert.equal(old.length, 1);
  assert.match(old[0].sub, /ยังไม่เคยได้รับข้อมูลจาก NAS/);
  assert.equal(old[0].conditionParts, "never");
});
