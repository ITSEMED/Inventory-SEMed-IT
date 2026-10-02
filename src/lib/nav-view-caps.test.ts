import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { VIEW_CAP_BY_PREFIX, viewCapForPath } from "./nav-view-caps";

test("ทุกโมดูลใน VIEW_CAP_BY_PREFIX มี layout.tsx ที่ครอบด้วย <RequireView> สิทธิ์เดียวกัน (ADR 0021)", () => {
  for (const { prefix, cap } of VIEW_CAP_BY_PREFIX) {
    const file = `src/app/(main)${prefix}/layout.tsx`;
    assert.ok(existsSync(file), `${file} ต้องมี`);
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes(`<RequireView cap="${cap}"`), `${file} ต้องครอบด้วย RequireView cap="${cap}"`);
  }
});

test("viewCapForPath เลือก prefix ที่ยาวที่สุด และคืน null นอกโมดูล", () => {
  assert.equal(viewCapForPath("/repairs/requests/12"), "repair:view");
  assert.equal(viewCapForPath("/dashboard"), null);
});
