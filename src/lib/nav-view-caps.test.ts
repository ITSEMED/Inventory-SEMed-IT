import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { VIEW_CAP_BY_PREFIX, viewCapForPath } from "./nav-view-caps";

test("ทุกโมดูลใน VIEW_CAP_BY_PREFIX มี layout.tsx ที่ครอบด้วย <RequireView> สิทธิ์เดียวกัน (ADR 0021)", () => {
  for (const { prefix, cap } of VIEW_CAP_BY_PREFIX) {
    const file = `src/app/(main)${prefix}/layout.tsx`;
    assert.ok(existsSync(file), `${file} ต้องมี`);
    const src = readFileSync(file, "utf8");
    assert.ok(src.includes(`<RequireView cap="${cap}"`), `${file} ต้องครอบด้วย RequireView cap="${cap}"`);
  }
});

test("ทุก page.tsx ใต้โมดูลใน VIEW_CAP_BY_PREFIX มีด่านสิทธิ์ของตัวเอง (layout ไม่ re-render ตอนเปลี่ยนหน้า — ผลตรวจ 2569-10-20)", () => {
  const base = "src/app/(main)";
  const pages = (readdirSync(base, { recursive: true }) as string[])
    .map((p) => p.replace(/\\/g, "/"))
    .filter((p) => p === "page.tsx" || p.endsWith("/page.tsx"));
  const missing: string[] = [];
  let checked = 0;
  for (const rel of pages) {
    const url = "/" + rel.replace(/\/?page\.tsx$/, "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/");
    const cap = viewCapForPath(url);
    if (!cap) continue;
    checked++;
    const src = readFileSync(`${base}/${rel}`, "utf8");
    if (!src.includes(`viewGate("${cap}")`) && !src.includes(`requireCap("${cap}")`)) missing.push(`${rel} → ${cap}`);
  }
  assert.ok(checked > 100, `ตรวจได้แค่ ${checked} หน้า — การไล่ไฟล์น่าจะพัง`);
  assert.deepEqual(missing, [], `หน้าเหล่านี้ต้องเรียก viewGate("<สิทธิ์>") (components/layout/require-view.tsx) ต้นฟังก์ชัน`);
});

test("viewCapForPath เลือก prefix ที่ยาวที่สุด และคืน null นอกโมดูล", () => {
  assert.equal(viewCapForPath("/repairs/requests/12"), "repair:view");
  assert.equal(viewCapForPath("/dashboard"), null);
});
