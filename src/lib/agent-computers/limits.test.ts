import { test } from "node:test";
import assert from "node:assert/strict";
import { clamp, AGENT_FIELD_LIMITS } from "./limits";

test("clamp: ค่าที่สั้นกว่าเพดานคืนเดิม", () => {
  assert.equal(clamp("SSD", 20), "SSD");
});

test("clamp: ตัดค่าที่ยาวเกินให้พอดีเพดาน", () => {
  assert.equal(clamp("x".repeat(300), 255)?.length, 255);
});

test("clamp: null/undefined/ค่าว่าง/ช่องว่างล้วน คืน null", () => {
  assert.equal(clamp(null, 20), null);
  assert.equal(clamp(undefined, 20), null);
  assert.equal(clamp("", 20), null);
  assert.equal(clamp("   ", 20), null);
});

test("clamp: trim ช่องว่างหัวท้ายก่อนวัดความยาว", () => {
  assert.equal(clamp("  Samsung  ", 20), "Samsung");
});

// Regression: เจอจริงตอนทดสอบบนเครื่องจริง — MediaType ของ external HDD ยาว 24 ตัว
// ชน VarChar(20) เดิม ทำให้ createMany ทั้ง transaction พัง → full scan ของทั้งเครื่องหายไป
test("ค่าจริงจาก WMI ที่เคยทำ full-scan พัง ต้องอยู่ในเพดานปัจจุบัน", () => {
  const realWmiValues = [
    { value: "Fixed hard disk media", limit: AGENT_FIELD_LIMITS.diskMediaType },
    { value: "External hard disk media", limit: AGENT_FIELD_LIMITS.diskMediaType },
    { value: "Removable Media", limit: AGENT_FIELD_LIMITS.diskMediaType },
    { value: "Controller0-ChannelA-DIMM0", limit: AGENT_FIELD_LIMITS.ramSlot },
    { value: "WD My Passport 2626 USB Device", limit: AGENT_FIELD_LIMITS.diskModel },
  ];
  for (const { value, limit } of realWmiValues) {
    assert.ok(value.length <= limit, `"${value}" (${value.length} ตัว) เกินเพดาน ${limit}`);
    assert.equal(clamp(value, limit), value, `"${value}" ไม่ควรโดนตัด`);
  }
});

test("เพดานทุกตัวต้องเป็นจำนวนเต็มบวก (กันพิมพ์ผิดตอนแก้ schema)", () => {
  for (const [key, limit] of Object.entries(AGENT_FIELD_LIMITS)) {
    assert.ok(Number.isInteger(limit) && limit > 0, `${key} = ${limit} ไม่ถูกต้อง`);
  }
});
