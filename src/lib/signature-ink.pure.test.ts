import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SIGNATURE_STYLE, drawInk, inkPoints, parseSignatureStyle, penWidths, resample, smoothLabel,
  type InkContext, type InkStroke,
} from "./signature-ink.pure";

/** เส้นหยักสั่น ๆ แบบลายเซ็นจริง (สัดส่วน 0..1) */
function jagged(n = 120): InkStroke {
  const out: InkStroke = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push({ x: 0.1 + t * 0.8, y: 0.5 + Math.sin(t * 12) * 0.2 + (i % 2 ? 0.02 : -0.02), t: i * 8 });
  }
  return out;
}
/** ความหยัก = ผลรวมการเปลี่ยนทิศของเส้น (ยิ่งเนียนยิ่งน้อย) */
function wiggle(pts: { x: number; y: number }[]): number {
  let s = 0;
  for (let i = 2; i < pts.length; i++) {
    const a = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
    const b = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d;
    s += d;
  }
  return s;
}

test("parseSignatureStyle: ว่าง/เสีย = ค่าเริ่มต้น (น้อย + เส้นหนาบาง)", () => {
  assert.deepEqual(parseSignatureStyle(null), { smooth: 25, pen: true });
  assert.deepEqual(parseSignatureStyle("{oops"), DEFAULT_SIGNATURE_STYLE);
  assert.deepEqual(parseSignatureStyle('{"smooth":250,"pen":false}'), { smooth: 100, pen: false });
  assert.deepEqual(parseSignatureStyle('{"smooth":-3}'), { smooth: 0, pen: true });
  assert.deepEqual(parseSignatureStyle('{"smooth":"x","pen":"yes"}'), DEFAULT_SIGNATURE_STYLE);
});

test("smoothLabel ตรงกับปุ่มใน mockup", () => {
  assert.equal(smoothLabel(0), "ปิด");
  assert.equal(smoothLabel(25), "น้อย");
  assert.equal(smoothLabel(50), "กลาง");
  assert.equal(smoothLabel(75), "มาก");
  assert.equal(smoothLabel(100), "สูงสุด");
});

test("ระดับ 0 = จุดเดิมทุกจุด ไม่ resample (เหมือนก่อนมีฟีเจอร์)", () => {
  const s = jagged();
  const pts = inkPoints(s, 1000, 400, 0);
  assert.equal(pts.length, s.length);
  pts.forEach((p, i) => { assert.equal(p.x, s[i].x * 1000); assert.equal(p.y, s[i].y * 400); });
});

test("ปรับแล้ว: ปลายทั้งสองอยู่ที่เดิม และเส้นเนียนขึ้นตามระดับ", () => {
  const s = jagged();
  const raw = inkPoints(s, 1000, 400, 0);
  const low = inkPoints(s, 1000, 400, 25);
  const high = inkPoints(s, 1000, 400, 100);
  for (const pts of [low, high]) {
    assert.ok(Math.abs(pts[0].x - 100) < 1e-6 && Math.abs(pts[0].y - s[0].y * 400) < 1e-6);
    const L = pts[pts.length - 1], E = s[s.length - 1];
    assert.ok(Math.abs(L.x - E.x * 1000) < 1e-6 && Math.abs(L.y - E.y * 400) < 1e-6);
  }
  const wr = wiggle(resample(s, 1000, 400, 1.5 * 2)), wl = wiggle(low), wh = wiggle(high);
  assert.ok(wl < wr, `low ${wl} < raw ${wr}`);
  assert.ok(wh < wl, `high ${wh} < low ${wl}`);
  assert.ok(raw.length > 0);
});

test("settle f=0 = เส้นที่ resample แล้วไม่ปรับ · f=1 = เท่ากับปรับเต็ม", () => {
  const s = jagged();
  const full = inkPoints(s, 500, 200, 50, 1);
  const half = inkPoints(s, 500, 200, 50, 0.5);
  assert.equal(full.length, half.length);
  const zero = inkPoints(s, 500, 200, 50, 0);
  assert.equal(zero.length, s.length);
});

test("penWidths: ช้า = หนากว่าเร็ว และอยู่ในช่วง 0.45×–1.5×", () => {
  const slow = [{ x: 0, y: 0, t: 0 }, { x: 1, y: 0, t: 100 }, { x: 2, y: 0, t: 200 }, { x: 3, y: 0, t: 300 }];
  const fast = [{ x: 0, y: 0, t: 0 }, { x: 50, y: 0, t: 1 }, { x: 100, y: 0, t: 2 }, { x: 150, y: 0, t: 3 }];
  const ws = penWidths(slow, 4, 500, 200), wf = penWidths(fast, 4, 500, 200);
  assert.ok(ws[2] > wf[2]);
  for (const w of [...ws, ...wf]) assert.ok(w >= 4 * 0.45 - 1e-9 && w <= 4 * 1.5 + 1e-9);
});

test("drawInk: เส้นที่กำลังลากวาดดิบ ไม่ใช้เส้นโค้ง", () => {
  const calls: string[] = [];
  const ctx: InkContext = {
    beginPath: () => calls.push("b"), moveTo: () => calls.push("m"), lineTo: () => calls.push("l"),
    quadraticCurveTo: () => calls.push("q"), stroke: () => calls.push("s"),
    lineWidth: 1, lineCap: "butt", lineJoin: "miter", strokeStyle: "",
  };
  const live = jagged(10);
  drawInk(ctx, [], 500, 200, 3, { smooth: 100, pen: false }, { live });
  assert.ok(!calls.includes("q"));
  assert.equal(calls.filter((c) => c === "l").length, live.length - 1);
  calls.length = 0;
  drawInk(ctx, [live], 500, 200, 3, { smooth: 100, pen: false });
  assert.ok(calls.includes("q"));
});
