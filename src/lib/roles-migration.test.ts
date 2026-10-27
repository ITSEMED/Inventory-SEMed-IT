import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_ROLE_CAPS } from "./permissions";

/**
 * ADR 0021 — migration เก็บสิทธิ์ตั้งต้นของบทบาทเป็นแถวชัดเจน (ไม่พึ่ง DEFAULT_ROLE_CAPS อีก)
 * เทสต์นี้จำลองผลของ migration เฟส 1 + เฟส 2 แล้วเทียบกับ DEFAULT_ROLE_CAPS ในโค้ด: ถ้าใครแก้ค่า default
 * ต้องรู้ว่าบทบาทใน DB ไม่เปลี่ยนตามเอง (สิทธิ์ใหม่ต้องเพิ่มด้วย migration/หน้าสิทธิ์ ไม่ใช่แก้ค่า default)
 */
const sql1 = readFileSync("prisma/migrations/20261002120000_custom_roles_phase1/migration.sql", "utf8");
const sql2 = readFileSync("prisma/migrations/20261002140000_split_capabilities/migration.sql", "utf8");
// โมดูลที่เพิ่มทีหลังด้วย migration ของตัวเอง (บทบาท staff ได้สิทธิ์ที่ระบุใน VALUES ของแต่ละไฟล์)
const sqlAddedModules = [
  readFileSync("prisma/migrations/20261003090000_price_comparison/migration.sql", "utf8"),
  readFileSync("prisma/migrations/20261019120000_pdpa_register/migration.sql", "utf8"),
  readFileSync("prisma/migrations/20261019140000_system_changes/migration.sql", "utf8"),
  readFileSync("prisma/migrations/20261028090000_signage/migration.sql", "utf8"),
];

function staffAfterMigrations(): string[] {
  const block1 = sql1.slice(sql1.indexOf("(VALUES"), sql1.indexOf(") AS c(cap)"));
  const phase1 = [...block1.matchAll(/\('([a-z:]+)'\)/g)].map((m) => m[1]);
  const out = new Set<string>();
  for (const cap of phase1) {
    if (cap === "agent:read") { out.add("agent:view"); continue; }
    const m = cap.match(/^([a-z]+):write$/);
    if (!m) { out.add(cap); continue; }
    for (const a of ["create", "update", "delete"]) if (!(m[1] === "asset" && a === "delete")) out.add(`${m[1]}:${a}`);
  }
  const viewBlock = sql2.slice(sql2.indexOf("CROSS JOIN (VALUES ('asset')"), sql2.indexOf(") AS m(module)"));
  for (const m of viewBlock.matchAll(/\('([a-z]+)'\)/g)) out.add(`${m[1]}:view`);
  for (const sql of sqlAddedModules) {
    const block = sql.slice(sql.indexOf("(VALUES", sql.indexOf("INSERT INTO \"role_capabilities\"")), sql.indexOf(") AS c(cap)"));
    for (const m of block.matchAll(/\('([a-z]+:[a-z]+)'\)/g)) out.add(m[1]);
  }
  return [...out].sort();
}

test("migration roles: สิทธิ์ staff หลัง migration เฟส 1+2 ตรงกับ DEFAULT_ROLE_CAPS.staff", () => {
  assert.deepEqual(staffAfterMigrations(), [...DEFAULT_ROLE_CAPS.staff].sort());
});

test("migration roles: viewer ได้ 'ดู' ทุกโมดูลยกเว้น agent/budget/performance/design/idea/rca/pricecompare", () => {
  const views = staffAfterMigrations().filter((c) => c.endsWith(":view") && !["agent:view", "budget:view", "performance:view", "design:view", "idea:view", "rca:view", "pricecompare:view", "pdpa:view"].includes(c));
  assert.deepEqual(views.sort(), [...DEFAULT_ROLE_CAPS.viewer].sort());
});
