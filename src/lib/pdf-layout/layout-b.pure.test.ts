import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCESS_FORM_FIELDS } from "@/lib/access-form-fields";
import { accessOptionalReason, accessStages, kpiMonthRuler, kpiRowContext, kpiRowFlags, kpiTotalRowY } from "./layout-b.pure";

const box = (y: number, rowCount = 12, rowHeight = 22, height = 18) => ({ y, height, rowCount, rowHeight });
const groups: Record<string, string> = { a: "row", b: "row", c: "row", col_input_values_header: "row", t: "total", h: "header" };
const groupOf = (k: string) => groups[k];

test("แถวรายเดือน: ค่าส่วนใหญ่ของ y และระยะห่าง แล้วติดป้ายคอลัมน์ที่เหลื่อม", () => {
  const p = { a: box(202), b: box(202), c: box(203, 12, 21), col_input_values_header: box(187, 1, 0), h: box(50, 1, 0) };
  const ctx = kpiRowContext(p, groupOf);
  assert.deepEqual(ctx, { y: 202, rowHeight: 22 });
  assert.deepEqual(kpiRowFlags(p.a, ctx), { yOff: false, gapOff: false });
  assert.deepEqual(kpiRowFlags(p.c, ctx), { yOff: true, gapOff: true });
});

test("แถวรายเดือน: ยังไม่มีคอลัมน์ที่ซ้ำ = ไม่มีค่ากลาง ไม่ติดป้าย", () => {
  const ctx = kpiRowContext({ a: box(202, 1, 0) }, groupOf);
  assert.equal(ctx, null);
  assert.deepEqual(kpiRowFlags(box(202), ctx), { yOff: false, gapOff: false });
});

test("ไม้บรรทัดเดือน: y ของแต่ละเดือน และเตือนเมื่อแถวท้ายชนแถวรวม", () => {
  const ok = kpiMonthRuler(box(202), 466);
  assert.equal(ok[11].y, 444);
  assert.ok(ok.every((m) => !m.clash));
  const bad = kpiMonthRuler(box(202, 12, 24), 466);
  assert.equal(bad[11].clash, true);
  const short = kpiMonthRuler(box(202, 3), 466);
  assert.equal(short[3].y, null);
  assert.equal(kpiTotalRowY({ t: { y: 466 }, a: { y: 202 } }, groupOf), 466);
  assert.equal(kpiTotalRowY({ a: { y: 202 } }, groupOf), null);
});

test("ใบขอสิทธิ์: ทุกช่องอยู่ในช่วงใดช่วงหนึ่งพอดีหนึ่งครั้ง เรียงยื่น → ขั้นอนุมัติ → แจ้งผล → รับทราบ", () => {
  for (const form of ["FM-IT-01", "FM-IT-09", "FM-IT-10"] as const) {
    const keys = ACCESS_FORM_FIELDS[form].map((f) => f.key);
    const st = accessStages(form, keys);
    assert.deepEqual(st.flatMap((s) => s.keys).sort(), [...keys].sort(), form);
    assert.equal(st[0].title, "ยื่นคำขอ");
    assert.ok(st[1].title.startsWith("ขั้นที่ 1"));
  }
  const ten = accessStages("FM-IT-10", ACCESS_FORM_FIELDS["FM-IT-10"].map((f) => f.key));
  assert.equal(ten.length, 4); // ยื่น + 3 ขั้น ไม่มีแจ้งผล/รับทราบ
  const one = accessStages("FM-IT-01", ACCESS_FORM_FIELDS["FM-IT-01"].map((f) => f.key));
  assert.equal(one.at(-1)?.title, "ผู้ขอรับทราบ");
});

test("ใบขอสิทธิ์: ช่องไม่บังคับ — วันที่บน 01/09 ไม่มีเส้น แต่ FM-IT-10 มี", () => {
  assert.ok(accessOptionalReason("FM-IT-01", "step2Date"));
  assert.equal(accessOptionalReason("FM-IT-10", "step2Date"), null);
  assert.ok(accessOptionalReason("FM-IT-10", "step2ApprovedAt"));
  assert.equal(accessOptionalReason("FM-IT-01", "step2Name"), null);
});
