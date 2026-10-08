import { test } from "node:test";
import assert from "node:assert/strict";
import { planAssetActions } from "./asset-action-rules";

const all = (s: string, hasUser = false) => {
  const p = planAssetActions(s, hasUser);
  return [...(p.lead ? [p.lead] : []), ...p.rest];
};

test("สำรองในคลัง: ส่งซ่อม/เคลมได้ (backend รองรับอยู่แล้ว แต่ปุ่มเคยหายไป)", () => {
  assert.ok(all("spare").includes("repair"));
});

test("สำรองในคลัง: ปุ่มหลักคือเบิก", () => {
  assert.equal(planAssetActions("spare", false).lead, "issue");
});

test("spare ที่ยังมีคนถือครอง = ใช้งานอยู่ ไม่ใช่ของว่างในคลัง", () => {
  // ข้อมูล import เก่ามี spare ที่ assignedTo ยังไม่ว่าง — ต้องไม่ขึ้นปุ่ม "เบิก"
  const p = planAssetActions("spare", true);
  assert.equal(p.lead, "return");
  assert.ok(!all("spare", true).includes("issue"));
});

test("ใช้งานอยู่: คืน/โอน/ส่งซ่อม/สูญหาย/แจ้งชำรุด ครบ", () => {
  assert.deepEqual(all("active"), ["return", "transfer", "repair", "lost", "retire", "transferOut"]);
});

test("โอนออกนอกองค์กร: ทำได้เฉพาะเครื่องที่อยู่กับเรา (ใช้งาน/สำรอง) — ไม่ใช่เครื่องที่ส่งซ่อม ยกเลิก หรือหาย", () => {
  assert.ok(all("active").includes("transferOut"));
  assert.ok(all("spare").includes("transferOut"));
  for (const s of ["repair", "retired", "lost", "transferred"]) assert.ok(!all(s).includes("transferOut"), `${s} ไม่ควรมีปุ่มโอนออก`);
});

test("โอนออกแล้ว: รับกลับเข้าคลังหรือเบิกใหม่ได้ ไม่มีส่งซ่อม/แจ้งชำรุด (เครื่องไม่อยู่ที่เรา)", () => {
  assert.deepEqual(planAssetActions("transferred", false), { lead: "takeBack", rest: ["reissue"] });
});

test("ยกเลิกใช้งาน (ชำรุด): ส่งซ่อม/เคลมได้", () => {
  assert.ok(all("retired").includes("repair"));
});

test("สูญหาย: ส่งซ่อมไม่ได้ — ของหายอยู่", () => {
  assert.ok(!all("lost").includes("repair"));
});

test("กำลังซ่อม: รับกลับ + แจ้งชำรุด — เปิดใบซ่อมซ้อนไม่ได้ (lookups กรอง status=repair ออก)", () => {
  assert.deepEqual(planAssetActions("repair", false), { lead: "receive", rest: ["retire"] });
});

test("แจ้งชำรุด (retire) เปิดได้ทุกสถานะที่มี action รวมถึง retired/lost — ไว้ย้อนกลับมากรอก disposal", () => {
  for (const s of ["active", "spare", "repair", "retired", "lost"]) {
    assert.ok(all(s).includes("retire"), `${s} ควรมีปุ่มแจ้งชำรุด`);
  }
});

test("ทุกสถานะที่มี action ต้องมีปุ่มหลักเสมอ — โหมดกระชับจะได้ไม่เหลือแค่ปุ่ม … ลอย ๆ", () => {
  for (const s of ["active", "spare", "repair", "retired", "lost"]) {
    const p = planAssetActions(s, false);
    if (p.rest.length > 0) assert.ok(p.lead, `${s} มี rest แต่ไม่มี lead`);
  }
});

test("ไม่มี action ซ้ำในสถานะเดียวกัน — เมนูจะได้ไม่ขึ้นรายการซ้ำ", () => {
  for (const s of ["active", "spare", "repair", "retired", "lost"]) {
    for (const hasUser of [false, true]) {
      const keys = all(s, hasUser);
      assert.equal(new Set(keys).size, keys.length, `${s} hasUser=${hasUser} มี action ซ้ำ`);
    }
  }
});

test("สถานะแปลกปลอมไม่ทำให้พัง — ไม่มีปุ่มดีกว่าปุ่มที่กดแล้วพัง", () => {
  assert.deepEqual(planAssetActions("อะไรก็ไม่รู้", false), { lead: null, rest: [] });
});
