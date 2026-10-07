import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBusinessHours } from "./business-hours";
import { serviceHubHours } from "./service-hub-hours.pure";
import { PUBLIC_SERVICES, SERVICE_GROUPS, SERVICE_ORDER } from "./public-services";

// ค่าที่ตั้งจริงในระบบ ณ 2569-10-07: จ.–ส. 09:00–17:00 พัก 12:00–13:00
const cfg = makeBusinessHours({
  workdays: [1, 2, 3, 4, 5, 6],
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  breakStartMinute: 12 * 60,
  breakEndMinute: 13 * 60,
  holidays: ["2026-10-13"],
});
/** เวลาไทย → instant (เขียนเป็น +07:00 ตรง ๆ ผลไม่ขึ้นกับ TZ ของเครื่องที่รันเทสต์) */
const th = (s: string) => new Date(`${s}:00+07:00`);

test("ในเวลาทำการ: ไม่มีบรรทัดเสริม และบอกวันเวลาตามค่าตั้ง", () => {
  const r = serviceHubHours(th("2026-10-07T10:30"), cfg);
  assert.equal(r?.state, "open");
  assert.equal(r?.noteText, null);
  assert.equal(r?.scheduleText, "จันทร์–เสาร์ 09:00–17:00 น. พัก 12:00–13:00 น.");
});

test("ช่วงพัก: บอกเวลาที่กลับมา", () => {
  const r = serviceHubHours(th("2026-10-07T12:20"), cfg);
  assert.equal(r?.state, "break");
  assert.equal(r?.statusText, "ฝ่าย IT พักอยู่ กลับมา 13:00 น.");
});

test("หลังเลิกงาน: เริ่มดำเนินการวันทำการถัดไป", () => {
  const r = serviceHubHours(th("2026-10-07T18:00"), cfg);
  assert.equal(r?.state, "closed");
  assert.equal(r?.noteText, "ส่งเรื่องได้ตลอด ฝ่าย IT เริ่มดำเนินการวันพฤหัสบดีที่ 8 ต.ค. เวลา 09:00 น.");
});

test("ก่อนเปิดของวันทำงาน: เริ่มดำเนินการวันนี้", () => {
  const r = serviceHubHours(th("2026-10-07T06:30"), cfg);
  assert.equal(r?.state, "closed");
  assert.equal(r?.noteText, "ส่งเรื่องได้ตลอด ฝ่าย IT เริ่มดำเนินการวันนี้ เวลา 09:00 น.");
});

test("คืนวันเสาร์: ข้ามวันอาทิตย์ไปวันจันทร์", () => {
  const r = serviceHubHours(th("2026-10-10T20:00"), cfg);
  assert.equal(r?.noteText, "ส่งเรื่องได้ตลอด ฝ่าย IT เริ่มดำเนินการวันจันทร์ที่ 12 ต.ค. เวลา 09:00 น.");
});

test("ข้ามวันหยุดองค์กร", () => {
  const r = serviceHubHours(th("2026-10-12T17:30"), cfg);
  assert.equal(r?.noteText, "ส่งเรื่องได้ตลอด ฝ่าย IT เริ่มดำเนินการวันพุธที่ 14 ต.ค. เวลา 09:00 น.");
});

test("ไม่ตั้งช่วงพัก: ไม่มีคำว่าพัก และเที่ยงยังเป็นเวลาทำการ", () => {
  const noBreak = makeBusinessHours({ workdays: [1, 2, 3, 4, 5], startMinute: 480, endMinute: 1020, holidays: [] });
  const r = serviceHubHours(th("2026-10-07T12:20"), noBreak);
  assert.equal(r?.state, "open");
  assert.equal(r?.scheduleText, "จันทร์–ศุกร์ 08:00–17:00 น.");
});

test("ค่าตั้งใช้การไม่ได้: ไม่แสดงกล่อง", () => {
  const bad = { ...cfg, workdays: [] };
  assert.equal(serviceHubHours(th("2026-10-07T10:00"), bad), null);
});

test("กลุ่มบริการบนหน้า /service ครอบคลุมทุกบริการตามลำดับเดิม", () => {
  assert.deepEqual(SERVICE_GROUPS.flatMap((g) => g.services), SERVICE_ORDER);
  assert.deepEqual([...SERVICE_ORDER].sort(), Object.keys(PUBLIC_SERVICES).sort());
});
