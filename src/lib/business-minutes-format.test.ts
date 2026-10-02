import test from "node:test";
import assert from "node:assert/strict";
import { fmtBusinessMinutes } from "./business-minutes-format";

test("420 นาที/วันทำการ", () => {
  assert.equal(fmtBusinessMinutes(30, 420), "30 นาที");
  assert.equal(fmtBusinessMinutes(120, 420), "2 ชม.");
  assert.equal(fmtBusinessMinutes(150, 420), "2 ชม. 30 น.");
  assert.equal(fmtBusinessMinutes(420, 420), "1 วันทำการ");
  assert.equal(fmtBusinessMinutes(960, 420), "2 วันทำการ 2 ชม.");
  assert.equal(fmtBusinessMinutes(3360, 420), "8 วันทำการ");
});
test("ค่าเริ่มต้นและค่าผิดปกติ", () => {
  assert.equal(fmtBusinessMinutes(960), "2 วันทำการ 2 ชม.");
  assert.equal(fmtBusinessMinutes(-1), "-");
  assert.equal(fmtBusinessMinutes(NaN), "-");
});
