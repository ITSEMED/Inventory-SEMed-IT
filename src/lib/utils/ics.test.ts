import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcs, icsEscape, icsFold } from "./ics";

const NOW = new Date("2026-10-02T03:04:05.678Z");

test("icsEscape: backslash ; , และขึ้นบรรทัดใหม่", () => {
  assert.equal(icsEscape("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
});

test("icsFold: บรรทัดไทยยาวถูกพับที่ขอบตัวอักษร ไม่เกิน 75 ไบต์ และต่อกลับได้ครบ", () => {
  const long = "SUMMARY:" + "ก".repeat(60);
  const parts = icsFold(long).split("\r\n");
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(new TextEncoder().encode(p).length <= 75);
  assert.equal(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join(""), long);
});

test("buildIcs: งานวันเดียวเป็น all-day DTEND = วันถัดไป", () => {
  const ics = buildIcs([{ key: "pm1", date: "2026-10-15T00:00:00.000Z", label: "PM Printer" }], { now: NOW });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261015\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20261016\r\n/);
  assert.match(ics, /UID:pm1@semed-nexus\r\n/);
  assert.match(ics, /DTSTAMP:20261002T030405Z\r\n/);
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
});

test("buildIcs: งานช่วงวัน (ยืม) รวมวันสุดท้าย · ข้ามสิ้นเดือนถูกต้อง", () => {
  const ics = buildIcs([{ key: "loan1", date: "2026-10-30", endDate: "2026-10-31", label: "ยืม" }], { now: NOW });
  assert.match(ics, /DTSTART;VALUE=DATE:20261030\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20261101\r\n/);
});

test("buildIcs: รายละเอียด + ลิงก์เปิดในระบบ ใส่ origin เมื่อมี", () => {
  const ics = buildIcs(
    [{ key: "r1", date: "2026-10-15", label: "ซ่อม, UPS", href: "/repairs/RP-1", statusLabel: "กำลังซ่อม", detail: [{ label: "ร้าน", value: "A;B" }] }],
    { now: NOW, origin: "https://x.test" },
  );
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("SUMMARY:ซ่อม\\, UPS"));
  assert.ok(unfolded.includes("DESCRIPTION:สถานะ: กำลังซ่อม\\nร้าน: A\\;B\\nเปิดในระบบ: https://x.test/repairs/RP-1"));
  assert.ok(unfolded.includes("URL:https://x.test/repairs/RP-1\r\n"));
});

test("buildIcs: ไม่มี origin = ไม่ใส่ลิงก์ (ลิงก์สัมพัทธ์ใช้ในแอปปฏิทินไม่ได้)", () => {
  const ics = buildIcs([{ key: "r1", date: "2026-10-15", label: "x", href: "/repairs/RP-1" }], { now: NOW });
  assert.ok(!ics.includes("URL:"));
});
