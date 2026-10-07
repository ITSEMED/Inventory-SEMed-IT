import { test } from "node:test";
import assert from "node:assert/strict";
import { ghostRowOffsets, pageSizeLabel, setupSteps, unsavedCount } from "./pm-form-settings-view.pure";

const states = (s: Parameters<typeof setupSteps>[0]) => setupSteps(s).map((x) => x.state);

test("setupSteps: ยังไม่มีไฟล์ = ขั้นแรกรออยู่ ขั้นที่เหลือยังทำไม่ได้ และบอกว่าปุ่มพิมพ์ยังใช้ไม่ได้", () => {
  const steps = setupSteps({ hasTemplate: false, placed: 0, total: 19, saved: 0, dirty: false });
  assert.deepEqual(steps.map((s) => s.state), ["now", "wait", "wait"]);
  assert.match(steps[2].detail, /ยังใช้ไม่ได้/);
});

test("setupSteps: มีไฟล์แล้ว ไล่ตามการวางและการบันทึก", () => {
  assert.deepEqual(states({ hasTemplate: true, placed: 0, total: 19, saved: 0, dirty: false }), ["done", "now", "wait"]);
  assert.deepEqual(states({ hasTemplate: true, placed: 5, total: 19, saved: 0, dirty: true }), ["done", "now", "now"]);
  assert.deepEqual(states({ hasTemplate: true, placed: 5, total: 19, saved: 5, dirty: false }), ["done", "done", "done"]);
  // แก้ต่อหลังบันทึกแล้ว → กลับมาค้างที่การบันทึก
  assert.deepEqual(states({ hasTemplate: true, placed: 6, total: 19, saved: 5, dirty: true }), ["done", "now", "now"]);
});

test("setupSteps: ไม่บังคับวางครบทุกช่อง และข้อความบอกจำนวนจริง", () => {
  const steps = setupSteps({ hasTemplate: true, pageLabel: "A4 แนวตั้ง", placed: 12, total: 19, saved: 12, dirty: false });
  assert.equal(steps[0].detail, "A4 แนวตั้ง · หน้าแรกของไฟล์");
  assert.equal(steps[1].detail, "วางแล้ว 12 จาก 19 ช่อง");
  assert.equal(steps[1].state, "done");
});

test("pageSizeLabel", () => {
  assert.equal(pageSizeLabel(595.28, 841.89), "A4 แนวตั้ง");
  assert.equal(pageSizeLabel(841.89, 595.28), "A4 แนวนอน");
  assert.equal(pageSizeLabel(612, 792), "612 × 792 pt");
});

test("unsavedCount: นับช่องที่เพิ่ม แก้ และเอาออก", () => {
  const saved = { a: { x: 1 }, b: { x: 2 }, c: { x: 3 } };
  assert.equal(unsavedCount(saved, saved), 0);
  assert.equal(unsavedCount({ a: { x: 1 }, b: { x: 9 }, d: { x: 4 } }, saved), 3); // b แก้ · c เอาออก · d เพิ่ม
  assert.equal(unsavedCount({}, {}), 0);
});

test("ghostRowOffsets: ไม่รวมแถวแรก และไม่วาดเมื่อยังไม่ตั้งระยะห่าง", () => {
  assert.deepEqual(ghostRowOffsets(1, 22), []);
  assert.deepEqual(ghostRowOffsets(4, 22), [22, 44, 66]);
  assert.deepEqual(ghostRowOffsets(8, 0), []);
});
