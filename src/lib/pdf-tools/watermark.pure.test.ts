import { test } from "node:test";
import assert from "node:assert/strict";
import { WM_DIAG_DEG, headerSize, pageNumberText, toUserSpace, viewSize, watermarkSize, type MarkOptions, marksForPage } from "./watermark.pure";

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("ขนาดหน้าที่คนเห็น: หน้าที่หมุน 90/270 สลับกว้าง-สูง", () => {
  assert.deepEqual(viewSize(595, 842, 0), { w: 595, h: 842 });
  assert.deepEqual(viewSize(595, 842, 90), { w: 842, h: 595 });
  assert.deepEqual(viewSize(595, 842, 270), { w: 842, h: 595 });
});

test("แปลงจุดจากหน้าที่คนเห็นเป็นพิกัด PDF: มุมของหน้าที่เห็นตรงกับมุมของกระดาษจริงทุกการหมุน", () => {
  const W = 595, H = 842;
  // หมุน 90 (ตามเข็ม): มุมล่างซ้ายที่เห็น = มุมขวาล่างของกระดาษ
  assert.deepEqual(toUserSpace(0, 0, W, H, 90), { x: W, y: 0 });
  assert.deepEqual(toUserSpace(0, W, W, H, 90), { x: 0, y: 0 });
  // หมุน 180: กลับหัว
  assert.deepEqual(toUserSpace(0, 0, W, H, 180), { x: W, y: H });
  // หมุน 270: มุมล่างซ้ายที่เห็น = มุมซ้ายบนของกระดาษ
  assert.deepEqual(toUserSpace(0, 0, W, H, 270), { x: 0, y: H });
  assert.deepEqual(toUserSpace(5, 7, W, H, 0), { x: 5, y: 7 });
});

test("ขนาดลายน้ำเป็นสัดส่วนความกว้างที่เห็น (ตรงกับภาพตัวอย่างที่ใช้ cqi)", () => {
  near(watermarkSize("l", "diag", 595), 595 * 0.18);
  near(watermarkSize("s", "corner", 1000), 45);
  near(headerSize(1000), 34);
});

test("ข้อความเลขหน้า", () => {
  assert.equal(pageNumberText("full", 3, 12), "หน้า 3/12");
  assert.equal(pageNumberText("n", 3, 12), "3");
});

const OPTS: MarkOptions = { text: "สำเนา", pos: "diag", size: "m", alpha: 20, num: true, numFmt: "full", numPos: "br", skipFirst: false, header: "" };
const width = (s: string, size: number) => s.length * size * 0.5;

test("ลายน้ำกลางเฉียง: จุดกลางของข้อความอยู่กลางหน้าที่เห็น และเอียงตามมุมที่ตั้ง (หน้าไม่หมุน)", () => {
  const m = marksForPage(OPTS, { pageW: 595, pageH: 842, rotation: 0, index: 0, total: 3 }, width);
  const wm = m.find((x) => x.kind === "watermark")!;
  const rad = (wm.angle * Math.PI) / 180;
  // จุดกลางของข้อความ = จุดเริ่ม + ครึ่งความกว้างตามทิศของข้อความ + ครึ่งความสูงตั้งฉาก
  const cx = wm.x + Math.cos(rad) * (wm.width / 2) - Math.sin(rad) * (wm.size * 0.35);
  const cy = wm.y + Math.sin(rad) * (wm.width / 2) + Math.cos(rad) * (wm.size * 0.35);
  near(cx, 595 / 2, 1e-6);
  near(cy, 842 / 2, 1e-6);
  near(wm.angle, WM_DIAG_DEG);
});

test("หน้าที่หมุน 90: มุมของข้อความบวกการหมุนของหน้า (ให้คนเห็นตั้งตรงเหมือนหน้าอื่น)", () => {
  const m = marksForPage({ ...OPTS, pos: "corner" }, { pageW: 595, pageH: 842, rotation: 90, index: 0, total: 1 }, width);
  assert.equal(m.find((x) => x.kind === "watermark")!.angle, 90);
});

test("เลขหน้า: ข้ามหน้าแรกได้ · ไม่ใส่ลายน้ำเมื่อข้อความว่าง · หัวกระดาษใส่เมื่อมีข้อความ", () => {
  const first = marksForPage({ ...OPTS, skipFirst: true, text: "" }, { pageW: 595, pageH: 842, rotation: 0, index: 0, total: 3 }, width);
  assert.deepEqual(first, []);
  const second = marksForPage({ ...OPTS, skipFirst: true, text: "", header: "PR2569-0142" }, { pageW: 595, pageH: 842, rotation: 0, index: 1, total: 3 }, width);
  assert.deepEqual(second.map((x) => [x.kind, x.text]), [["header", "PR2569-0142"], ["number", "หน้า 2/3"]]);
});

test("เลขหน้าล่างขวาชิดขอบขวา 7% ของความกว้างที่เห็น", () => {
  const n = marksForPage(OPTS, { pageW: 1000, pageH: 1414, rotation: 0, index: 0, total: 1 }, width).find((x) => x.kind === "number")!;
  near(n.x + n.width, 1000 * 0.93);
});
