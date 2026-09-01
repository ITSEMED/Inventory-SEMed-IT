import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSystemVariants } from "./access-request-create";

const M365 = { id: 7, nameTh: "Microsoft 365", variants: [{ code: "basic", label: "Basic" }, { code: "standard", label: "Standard" }] };
const NAS = { id: 9, nameTh: "NAS", variants: [] };

test("public: ระบบมี variant แต่ไม่ได้เลือกมา → ผ่าน และ variantLabel เป็น null (ฟอร์มสาธารณะไม่มีช่องให้เลือก)", () => {
  const r = resolveSystemVariants([M365], undefined, "public");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.variantBySystemId.has(7), false);
});

test("internal: ระบบมี variant แต่ไม่ได้เลือกมา → ยังต้องคืน error เหมือนเดิม", () => {
  const r = resolveSystemVariants([M365], undefined, "internal");
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.error, /Microsoft 365/);
});

test("เลือก variant มาถูกต้อง → เก็บ label ไม่ใช่ code (ทั้ง public และ internal)", () => {
  for (const source of ["public", "internal"] as const) {
    const r = resolveSystemVariants([M365], { 7: "standard" }, source);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.variantBySystemId.get(7), "Standard");
  }
});

test("public: เลือก variant มาแต่เป็นรหัสที่ไม่มีอยู่จริง → คืน error (กันค่าปลอมจาก client)", () => {
  const r = resolveSystemVariants([M365], { 7: "enterprise" }, "public");
  assert.equal(r.ok, false);
});

test("ระบบที่ไม่มี variant เลย → ข้ามไป ไม่บังคับอะไร", () => {
  const r = resolveSystemVariants([NAS], undefined, "internal");
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.variantBySystemId.size, 0);
});
