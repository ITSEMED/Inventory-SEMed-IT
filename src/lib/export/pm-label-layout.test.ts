import { test } from "node:test";
import assert from "node:assert/strict";
import { pmLabelLayout, pmLabelOverflowLines, MM_PT } from "./pm-label-layout";

test("pmLabelLayout: ค่าเริ่มต้น 40x30mm ให้ QR 16mm และเหลือพื้นที่ข้อความฝั่งขวา", () => {
  const l = pmLabelLayout({});
  assert.equal(l.w, 40 * MM_PT);
  assert.equal(l.h, 30 * MM_PT);
  assert.equal(l.qr, 16 * MM_PT);
  // widthMm(40) - margin*2(2*2=4) - qr(16) - gap(2) = 18mm เหลือให้ข้อความ
  assert.ok(l.textAreaW > 0);
  assert.ok(l.textAreaW < l.w);
});

test("pmLabelLayout: ปรับ qrMm ใหญ่ขึ้น ทำให้ textAreaW แคบลง", () => {
  const small = pmLabelLayout({ qrMm: 14 });
  const big = pmLabelLayout({ qrMm: 20 });
  assert.ok(big.textAreaW < small.textAreaW);
});

test("pmLabelLayout: maxLines ไม่ติดลบแม้ป้ายเล็กมาก", () => {
  const l = pmLabelLayout({ heightMm: 5, qrMm: 16 });
  assert.ok(l.maxLines >= 0);
});

test("pmLabelOverflowLines: ข้อความพอดีคืน 0, เกินคืนจำนวนบรรทัดที่ล้น", () => {
  const l = pmLabelLayout({});
  assert.equal(pmLabelOverflowLines({}, 0), 0);
  assert.equal(pmLabelOverflowLines({}, l.maxLines), 0);
  assert.equal(pmLabelOverflowLines({}, l.maxLines + 3), 3);
});
