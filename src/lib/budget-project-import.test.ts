import test from "node:test";
import assert from "node:assert/strict";
import { normalizeExcelDate, parseImportRows, importSummary } from "./budget-project-import";

const PROJECTS = [{ id: 7, name: "ทำ AD" }, { id: 9, name: "เปลี่ยน Firewall" }];

// ── วันที่จาก Excel ─────────────────────────────────────────────────────────

test("รับ Date object (xlsx โหมด cellDates)", () => {
  assert.equal(normalizeExcelDate(new Date(Date.UTC(2026, 0, 5))), "2026-01-05");
});

test("รับตัวเลข serial ของ Excel", () => {
  assert.equal(normalizeExcelDate(45000), "2023-03-15");
  assert.equal(normalizeExcelDate(46023), "2026-01-01");
  // หมายเหตุ: วันที่ก่อน 1 มี.ค. 1900 จะคลาดไป 1 วันเพราะบั๊ก 1900-02-29 ที่ Excel สืบทอดจาก Lotus
  // ไม่แก้โดยตั้งใจ — แผนโครงการไม่มีทางมีวันที่ปี 1900 และการแก้จะทำให้สูตรอ่านยากขึ้นโดยไม่จำเป็น
});

test("รับสตริง ISO และ d/m/Y", () => {
  assert.equal(normalizeExcelDate("2026-01-05"), "2026-01-05");
  assert.equal(normalizeExcelDate("2026-1-5"), "2026-01-05");
  assert.equal(normalizeExcelDate("5/1/2026"), "2026-01-05");
  assert.equal(normalizeExcelDate("05-01-2026"), "2026-01-05");
});

test("ปี พ.ศ. ถูกแปลงเป็น ค.ศ. ให้ — คนกรอกไฟล์ไทยพิมพ์ 2569 เป็นปกติ", () => {
  assert.equal(normalizeExcelDate("2569-01-05"), "2026-01-05");
  assert.equal(normalizeExcelDate("5/1/2569"), "2026-01-05");
});

test("ค่าที่ตีความไม่ได้ → null ไม่เดา", () => {
  assert.equal(normalizeExcelDate(null), null);
  assert.equal(normalizeExcelDate(""), null);
  assert.equal(normalizeExcelDate("ต้นเดือนหน้า"), null);
  assert.equal(normalizeExcelDate(0), null);
  assert.equal(normalizeExcelDate(new Date("ไม่ใช่วัน")), null);
});

// ── ตรวจแถว ─────────────────────────────────────────────────────────────────

const good = { "โครงการ": "ทำ AD", "กิจกรรม": "ติดตั้ง DC", "วันเริ่ม": "2026-03-02", "วันเป้าหมาย": "2026-04-30" };

test("แถวที่ถูกต้อง → ไม่มี error และผูกกับโครงการได้", () => {
  const [r] = parseImportRows([good], PROJECTS);
  assert.equal(r.error, null);
  assert.equal(r.projectId, 7);
  assert.equal(r.name, "ติดตั้ง DC");
  assert.equal(r.startDate, "2026-03-02");
  assert.equal(r.rowNo, 2, "แถวแรกของข้อมูลคือแถวที่ 2 ใน Excel (แถว 1 เป็นหัวตาราง)");
});

test("หัวคอลัมน์เขียนได้หลายแบบ", () => {
  const [r] = parseImportRows([{ "Project": "ทำ AD", "Activity": "ติดตั้ง DC", "Start": "2026-03-02", "Target": "2026-04-30" }], PROJECTS);
  assert.equal(r.error, null);
  assert.equal(r.projectId, 7);
});

test("หัวคอลัมน์มีช่องว่าง/ตัวพิมพ์ใหญ่ปนก็ยังจับได้", () => {
  const [r] = parseImportRows([{ "  โครงการ ": "ทำ AD", "กิจกรรม": "x", "วันเริ่ม": "2026-01-01", "วันเป้าหมาย": "2026-01-31" }], PROJECTS);
  assert.equal(r.error, null);
});

test("โครงการที่ไม่มีในระบบ → บอกชื่อที่หาไม่เจอ ไม่สร้างให้เอง", () => {
  const [r] = parseImportRows([{ ...good, "โครงการ": "โครงการที่ไม่มีจริง" }], PROJECTS);
  assert.match(r.error!, /ไม่พบโครงการ/);
  assert.equal(r.projectId, null);
});

test("ข้อมูลขาด → ระบุให้ชัดว่าขาดอะไร", () => {
  assert.match(parseImportRows([{ ...good, "โครงการ": "" }], PROJECTS)[0].error!, /ชื่อโครงการ/);
  assert.match(parseImportRows([{ ...good, "กิจกรรม": "" }], PROJECTS)[0].error!, /ชื่อกิจกรรม/);
  assert.match(parseImportRows([{ ...good, "วันเริ่ม": "มั่ว" }], PROJECTS)[0].error!, /วันเริ่ม/);
  assert.match(parseImportRows([{ ...good, "วันเป้าหมาย": "" }], PROJECTS)[0].error!, /วันเป้าหมาย/);
});

test("วันเป้าหมายมาก่อนวันเริ่ม → ติด error (ต่างจากฟอร์มที่สลับให้)", () => {
  const [r] = parseImportRows([{ ...good, "วันเริ่ม": "2026-04-30", "วันเป้าหมาย": "2026-03-02" }], PROJECTS);
  assert.match(r.error!, /มาก่อนวันเริ่ม/);
});

test("แถวเสียไม่ทำให้แถวดีพังไปด้วย", () => {
  const rows = parseImportRows([good, { ...good, "กิจกรรม": "" }, { ...good, "กิจกรรม": "อีกอัน" }], PROJECTS);
  assert.deepEqual(rows.map((r) => r.error === null), [true, false, true]);
  assert.deepEqual(importSummary(rows), { total: 3, ok: 2, failed: 1 });
});

test("importSummary ของไฟล์ว่าง", () => {
  assert.deepEqual(importSummary([]), { total: 0, ok: 0, failed: 0 });
});

// ── กันนำเข้าซ้ำ + ความยาวเกิน ──────────────────────────────────────────────

test("กิจกรรมที่มีอยู่แล้วในโครงการ → ข้าม ไม่สร้างซ้ำ (อัปโหลดไฟล์เดิมรอบสองต้องไม่ได้ของซ้ำ)", () => {
  const existing = [{ projectId: 7, name: "ติดตั้ง DC" }];
  const [r] = parseImportRows([good], PROJECTS, existing);
  assert.match(r.error!, /มีกิจกรรมชื่อนี้ในโครงการอยู่แล้ว/);
});

test("เทียบชื่อซ้ำแบบไม่สนตัวพิมพ์/ช่องว่างหัวท้าย", () => {
  const [r] = parseImportRows([{ ...good, "กิจกรรม": "  ติดตั้ง dc  " }], PROJECTS, [{ projectId: 7, name: "ติดตั้ง DC" }]);
  assert.match(r.error!, /อยู่แล้ว/);
});

test("ชื่อซ้ำกันเองภายในไฟล์เดียวกันก็ต้องกัน", () => {
  const rows = parseImportRows([good, good], PROJECTS);
  assert.equal(rows[0].error, null, "แถวแรกผ่าน");
  assert.match(rows[1].error!, /ซ้ำกับแถวก่อนหน้า/);
});

test("ชื่อเดียวกันแต่คนละโครงการ ไม่ถือว่าซ้ำ", () => {
  const rows = parseImportRows(
    [good, { ...good, "โครงการ": "เปลี่ยน Firewall" }],
    PROJECTS,
  );
  assert.deepEqual(rows.map((r) => r.error), [null, null]);
});

test("ชื่อกิจกรรมยาวเกิน 200 ตัว → ติด error รายแถว ไม่ปล่อยให้ไปล้มทั้งไฟล์ที่ DB", () => {
  const [r] = parseImportRows([{ ...good, "กิจกรรม": "ก".repeat(201) }], PROJECTS);
  assert.match(r.error!, /ยาวเกิน 200/);
});

test("ความยาวพอดีขอบ (200) ต้องผ่าน", () => {
  const [r] = parseImportRows([{ ...good, "กิจกรรม": "ก".repeat(200) }], PROJECTS);
  assert.equal(r.error, null);
});

test("อีเมลผู้รับผิดชอบยาวเกิน 120 ตัว → ติด error", () => {
  const [r] = parseImportRows([{ ...good, "ผู้รับผิดชอบ": "a".repeat(121) }], PROJECTS);
  assert.match(r.error!, /อีเมล.*ยาวเกิน 120/);
});
