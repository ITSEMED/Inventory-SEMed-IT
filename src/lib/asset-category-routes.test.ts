import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ASSET_CATEGORY_ROUTES, UNROUTED_CATEGORY_CODES, assetCategoryHref } from "./asset-category-routes";

// รหัสหมวดตาม CLAUDE.md (01-15) — คงรายการนี้ไว้เป็นความจริงอิสระ ไม่ derive จากแมพเอง
// (ไม่งั้นถ้าลบรหัสออกจากแมพโดยไม่ตั้งใจ เทสต์นี้จะไม่จับ เพราะเช็คกับตัวเองเสมอผ่าน)
const ALL_CATEGORY_CODES = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15"];

test("ทุกรหัสหมวด (01-15) ถูกแมปเป็น route หรืออยู่ในลิสต์ยกเว้นโดยตั้งใจ", () => {
  for (const code of ALL_CATEGORY_CODES) {
    const routed = code in ASSET_CATEGORY_ROUTES;
    const unrouted = UNROUTED_CATEGORY_CODES.includes(code);
    assert.ok(routed || unrouted, `หมวด ${code} ไม่มี route และไม่ได้อยู่ในลิสต์ยกเว้น — ตกหล่นหรือไม่?`);
    assert.ok(!(routed && unrouted), `หมวด ${code} อยู่ทั้งสองที่พร้อมกัน — ขัดแย้งกันเอง`);
  }
});

test("ทุก href ที่แมปไว้มี page.tsx อยู่จริงบนดิสก์ (กันบั๊ก 404 ซ้ำ)", () => {
  for (const [code, href] of Object.entries(ASSET_CATEGORY_ROUTES)) {
    const pagePath = path.join("src", "app", "(main)", ...href.split("/").filter(Boolean), "page.tsx");
    assert.ok(fs.existsSync(pagePath), `หมวด ${code}: ${href} → ไม่มี ${pagePath} จริงบนดิสก์ (จะ 404)`);
  }
});

test("assetCategoryHref: หมวดที่ไม่รู้จัก/ไม่มี route → undefined (breadcrumb จะ render เป็นข้อความ ไม่ใช่ลิงก์ตาย)", () => {
  assert.equal(assetCategoryHref("15"), undefined);
  assert.equal(assetCategoryHref("99"), undefined);
});

test("assetCategoryHref: หมวดที่มี route → คืน href ตรงกับแมพ", () => {
  assert.equal(assetCategoryHref("01"), "/assets/computers");
  assert.equal(assetCategoryHref("04"), "/assets/accessories");
});
