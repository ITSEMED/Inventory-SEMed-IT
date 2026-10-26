import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { assetFieldFlags } from "./asset-field-flags";

/**
 * หมวดที่ฟอร์มมีส่วน "เครือข่าย" ต้องโหลด networkDetails ทั้งหน้ารายละเอียดและหน้ารายการ
 * ไม่งั้นหน้าต่าง "แก้ไข" เปิดมาช่อง IP ว่าง แล้วบันทึกทับ IP เดิมเป็นค่าว่าง (เจอจริง 2569-10-26 เครื่องพิมพ์ 14075)
 * อ่านเป็นข้อความเพราะ category-relations.ts เป็น server-only (import ในเทสต์ไม่ได้)
 */
const ALL_CODES = Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, "0"));
const formNetCodes = ALL_CODES.filter((c) => { const f = assetFieldFlags(c); return f.showIp || f.showLogin || f.showHik; });
const listIn = (file: string): string[] => {
  const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
  const m = src.match(/^\s*networkDetails:\s*\[([^\]]*)\]/m);
  assert.ok(m, `ไม่เจอ networkDetails ใน ${file}`);
  return [...m[1].matchAll(/"(\d+)"/g)].map((x) => x[1]).sort();
};

test("หมวดที่ฟอร์มให้กรอก IP โหลด networkDetails ครบทั้งหน้ารายละเอียดและหน้ารายการ", () => {
  assert.deepEqual(listIn("src/lib/assets/category-relations.ts"), formNetCodes);
  assert.deepEqual(listIn("src/lib/assets-query.ts"), formNetCodes);
});
