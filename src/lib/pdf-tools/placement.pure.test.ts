import { test } from "node:test";
import assert from "node:assert/strict";
import { boxToCanvas, boxToPdf, clampBox, fitContain, nudgeBox, replicateToPages, type PlacedBox } from "./placement.pure";

const box = (o: Partial<PlacedBox> = {}): PlacedBox => ({ id: 1, page: 0, x: 10, y: 20, w: 30, h: 10, ...o });

test("กล่องเป็น % ของหน้าที่เห็น (มุมบนซ้าย) → พิกัด PDF มุมล่างซ้าย (หน้าไม่หมุน)", () => {
  const r = boxToPdf(box(), 600, 800, 0);
  assert.deepEqual(r, { x: 60, y: 800 - 160 - 80, w: 180, h: 80, angle: 0 });
});

test("หน้าที่ฝัง /Rotate 90: ขนาดคิดจากหน้าที่เห็น (กว้าง = สูงของกระดาษ) และหมุนตามหน้า", () => {
  const r = boxToPdf(box({ x: 0, y: 0, w: 50, h: 50 }), 600, 800, 90);
  // หน้าที่เห็นกว้าง 800 สูง 600 · มุมล่างซ้ายของกล่อง = (0, 300) ในหน้าที่เห็น → PDF (600 - 300, 0)
  assert.deepEqual(r, { x: 300, y: 0, w: 400, h: 300, angle: 90 });
});

test("กล่อง → พิกเซลบนภาพหน้าที่วาดแล้ว (pdfjs วาดตามการหมุนอยู่แล้ว ใช้มุมบนซ้ายตรง ๆ)", () => {
  assert.deepEqual(boxToCanvas(box(), 1000, 2000), { x: 100, y: 400, w: 300, h: 200 });
});

test("กล่องไม่หลุดขอบหน้าและไม่เล็กจนกดไม่ได้", () => {
  assert.deepEqual(clampBox(box({ x: 95, y: -5, w: 30, h: 0.2 })), box({ x: 70, y: 0, w: 30, h: 1 }));
  assert.deepEqual(nudgeBox(box({ x: 99 - 30 }), 5, 0).x, 70);
});

test("รูปลายเซ็นวางในกล่องแบบไม่ยืด อยู่กลางกล่อง", () => {
  assert.deepEqual(fitContain(250, 100, { x: 0, y: 0, w: 100, h: 100 }), { x: 0, y: 30, w: 100, h: 40 });
});

test("วางทุกหน้า: กล่องของหน้าหนึ่งถูกคัดลอกไปทุกหน้า ตำแหน่งเดิม", () => {
  const out = replicateToPages([box({ page: 1 })], 3);
  assert.deepEqual(out.map((b) => [b.page, b.x, b.y]), [[0, 10, 20], [1, 10, 20], [2, 10, 20]]);
});
