import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMyWork, type MyWorkCounts } from "./my-work.pure";

const none: MyWorkCounts = { requests: [], pm: { late: 0, today: 0, soon: 0 }, design: { open: 0, late: 0, nearestDays: null }, approvals: { access: 0, change: 0 } };
const it = (open: number, late: number) => ({ code: "it_support", name: "IT", href: "/repairs/requests", open, late });

test("ไม่มีงานค้าง: ไม่มีแถว ยอดรวมเป็น 0 และยอดของทีมไม่ติดลบ", () => {
  assert.deepEqual(buildMyWork(none, -3), { rows: [], total: 0, teamTotal: 0 });
});

test("กองที่เป็น 0 ไม่แสดง และยอดรวมคือผลรวมของทุกแถว", () => {
  const w = buildMyWork({ ...none, requests: [it(4, 1), { code: "his", name: "HIS", href: "/his", open: 0, late: 0 }], design: { open: 1, late: 0, nearestDays: 3 } }, 12);
  assert.deepEqual(w.rows.map((r) => [r.key, r.count]), [["request:it_support", 4], ["design", 1]]);
  assert.equal(w.total, 5);
  assert.equal(w.teamTotal, 12);
});

test("กองที่เลยกำหนดขึ้นก่อน แล้วกองที่ถึงกำหนดวันนี้ ที่เหลือคงลำดับเดิม", () => {
  const w = buildMyWork({
    requests: [it(2, 0)],
    pm: { late: 0, today: 1, soon: 1 },
    approvals: { access: 2, change: 1 },
    design: { open: 3, late: 2, nearestDays: -4 },
  }, 0);
  assert.deepEqual(w.rows.map((r) => [r.key, r.tone]), [["design", "late"], ["pm", "due"], ["request:it_support", ""], ["approve", ""]]);
});

test("คำร้อง: บอกจำนวนที่เลยกำหนด หรือบอกว่าอยู่ในกำหนดทั้งหมด และลิงก์ไปกระดานของช่องนั้น", () => {
  const [late, ok] = buildMyWork({ ...none, requests: [it(4, 1), { code: "crm", name: "CRM", href: "/crm", open: 2, late: 0 }] }, 0).rows;
  assert.deepEqual([late.label, late.note, late.tone, late.href], ["คำร้อง IT ของคุณ", "เลยกำหนด 1 ใบ", "late", "/repairs/requests"]);
  assert.deepEqual([ok.label, ok.note, ok.tone, ok.href], ["คำร้อง CRM ของคุณ", "ยังอยู่ในกำหนดทั้งหมด", "", "/crm"]);
});

test("PM: นับเลยกำหนด + วันนี้ + ภายใน 7 วัน และหมายเหตุบอกเรื่องที่เร่งที่สุด", () => {
  const row = (pm: MyWorkCounts["pm"]) => buildMyWork({ ...none, pm }, 0).rows[0];
  assert.deepEqual([row({ late: 2, today: 1, soon: 3 }).count, row({ late: 2, today: 1, soon: 3 }).note], [6, "เลยกำหนด 2 งาน"]);
  assert.deepEqual([row({ late: 0, today: 1, soon: 3 }).note, row({ late: 0, today: 1, soon: 3 }).tone], ["ถึงกำหนดวันนี้ 1 งาน", "due"]);
  assert.deepEqual([row({ late: 0, today: 0, soon: 3 }).note, row({ late: 0, today: 0, soon: 3 }).tone], ["ถึงกำหนดภายใน 7 วัน", ""]);
});

test("รออนุมัติ: หมายเหตุบอกเฉพาะกองที่มีของ และลิงก์ไปกองที่มีของ", () => {
  const row = (approvals: MyWorkCounts["approvals"]) => buildMyWork({ ...none, approvals }, 0).rows[0];
  assert.deepEqual([row({ access: 2, change: 1 }).note, row({ access: 2, change: 1 }).href, row({ access: 2, change: 1 }).count], ["ใบขอสิทธิ์ 2 · คำขอแก้โครงการ 1", "/access-requests", 3]);
  assert.deepEqual([row({ access: 0, change: 1 }).note, row({ access: 0, change: 1 }).href], ["คำขอแก้โครงการ 1", "/budget/projects/change-requests"]);
});

test("งานกราฟิก: เลยกำหนด · ส่งวันนี้ · ส่งภายใน n วัน · ยังไม่ยืนยันวันส่ง", () => {
  const row = (design: MyWorkCounts["design"]) => buildMyWork({ ...none, design }, 0).rows[0];
  assert.deepEqual([row({ open: 2, late: 1, nearestDays: -2 }).note, row({ open: 2, late: 1, nearestDays: -2 }).tone], ["เลยกำหนดส่ง 1 ชิ้น", "late"]);
  assert.deepEqual([row({ open: 1, late: 0, nearestDays: 0 }).note, row({ open: 1, late: 0, nearestDays: 0 }).tone], ["ส่งวันนี้", "due"]);
  assert.deepEqual([row({ open: 1, late: 0, nearestDays: 3 }).note, row({ open: 1, late: 0, nearestDays: 3 }).tone], ["ส่งภายใน 3 วัน", ""]);
  assert.equal(row({ open: 1, late: 0, nearestDays: null }).note, "ยังไม่ยืนยันวันส่ง");
});
