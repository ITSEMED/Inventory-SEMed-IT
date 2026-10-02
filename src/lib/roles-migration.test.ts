import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_ROLE_CAPS } from "./permissions";

/**
 * ADR 0021 เฟส 1 — migration เก็บสิทธิ์ตั้งต้นของ staff เป็นแถวชัดเจน (ไม่พึ่ง DEFAULT_ROLE_CAPS อีก)
 * เทสต์นี้กันรายการใน SQL หลุดจากค่าเริ่มต้นของโค้ดที่ใช้ตอนนั้น: ถ้าใครแก้ DEFAULT_ROLE_CAPS.staff ก่อนเฟส 3 จบ
 * ต้องรู้ว่าบทบาท staff ใน DB ไม่เปลี่ยนตามเอง (สิทธิ์ใหม่ต้องเพิ่มผ่านหน้าสิทธิ์ ไม่ใช่แก้ค่า default)
 */
test("migration roles เฟส 1: สิทธิ์ staff ใน SQL ตรงกับ DEFAULT_ROLE_CAPS.staff ณ ตอนย้าย", () => {
  const sql = readFileSync("prisma/migrations/20261002120000_custom_roles_phase1/migration.sql", "utf8");
  const block = sql.slice(sql.indexOf("(VALUES"), sql.indexOf(") AS c(cap)"));
  const inSql = [...block.matchAll(/\('([a-z:]+)'\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(inSql, [...DEFAULT_ROLE_CAPS.staff].sort());
});
