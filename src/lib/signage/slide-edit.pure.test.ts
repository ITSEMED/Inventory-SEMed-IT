import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATE_KEYS, fontWeights, parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";
import { templateDoc } from "./slide-templates.pure";
import { HIST_MAX, alignToCanvas, copyLayout, eraseInk, extendInk, newDrawLayer, newShapeLayer, histInit, histPush, histRedo, histUndo, layoutTargetNote, moveLayer, placeLayer, resizeBox, snapMove } from "./slide-edit.pure";

test("placeLayer: ลากขึ้นและลงได้ตำแหน่งของเป้าหมาย · เป้าหมายไม่มีจริง = เอกสารเดิม", () => {
  const d = templateDoc("notice"), ids = d.layers.map((l) => l.id), [a, b] = [ids[0], ids[ids.length - 1]];
  assert.equal(placeLayer(d, a, b).layers.at(-1)!.id, a);
  assert.equal(placeLayer(d, b, a).layers[0].id, b);
  assert.equal(placeLayer(d, a, 9999), d);
  assert.equal(placeLayer(d, a, a), d);
  assert.deepEqual([...placeLayer(d, a, b).layers.map((l) => l.id)].sort(), [...ids].sort());
});

test("layoutTargetNote: แยกตามแนวจอ · จอตั้งทั้งสองทิศนับเป็นแนวตั้ง · ไม่มีจอแนวนี้ = เตือน · เกิน 3 ชื่อย่อ", () => {
  const land = { name: "A", portrait: false }, port = { name: "B", portrait: true };
  assert.deepEqual(layoutTargetNote("land", [land, port]), { warn: false, text: "แบบจอนอนนี้จะขึ้นบน 1 จอแนวนอน: A" });
  assert.equal(layoutTargetNote("port", [land]).warn, true);
  assert.match(layoutTargetNote("port", [land]).text, /ไม่มีจอแนวตั้ง/);
  assert.match(layoutTargetNote("land", []).text, /ยังไม่ได้เลือกจอปลายทาง/);
  assert.match(layoutTargetNote("land", [land, land, land, land, land]).text, /และอีก 2 จอ$/);
});

test("resizeBox: ยืดอิสระทุกทิศ · ขอบซ้าย/บนยึดด้านตรงข้าม · ยืดข้างไม่สร้างความสูง", () => {
  const s = { x: 100, y: 100, w: 400, r: 0 };
  assert.deepEqual(resizeBox(s, 200, "e", 50, 0, false).pos, { ...s, w: 450 });
  assert.deepEqual(resizeBox(s, 200, "s", 0, 60, false).pos, { ...s, h: 260 });
  assert.deepEqual(resizeBox(s, 200, "n", 0, -60, false).pos, { ...s, y: 40, h: 260 });
  assert.deepEqual(resizeBox(s, 200, "nw", -40, -20, false).pos, { ...s, x: 60, y: 80, w: 440, h: 220 });
  assert.equal(resizeBox(s, 200, "e", -999, 0, false).pos.w, 40);
});

test("resizeBox: Shift รักษาสัดส่วน · มุมยึดมุมตรงข้าม · ขอบขยายรอบแกนกลาง · คืนตัวคูณ", () => {
  const s = { x: 100, y: 100, w: 400, r: 0 };
  const a = resizeBox(s, 200, "se", 100, 10, true);
  assert.equal(a.f, 1.25);
  assert.deepEqual(a.pos, { ...s, w: 500, h: 250 });
  const b = resizeBox(s, 200, "nw", -100, 0, true).pos;
  assert.deepEqual([b.x + b.w, b.y + b.h!], [500, 300]);
  const c = resizeBox(s, 200, "s", 0, 100, true).pos;
  assert.deepEqual(c, { ...s, x: 0, w: 600, h: 300 });
});

test("copyLayout: ความสูงที่ตั้งไว้แปลงสัดส่วนตามแนวจอ", () => {
  const d = templateDoc("notice"), id = d.layers[0].id;
  const set = { ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, land: { ...l.land, h: 540 } } : l)) };
  assert.equal(copyLayout(set, "land").layers.find((l) => l.id === id)!.port.h, 960);
});

test("snapMove: ขอบซ้ายห่างกึ่งกลางจอ ≤ เกณฑ์ → ดูดเข้า พร้อมเส้นนำแนว", () => {
  const r = snapMove({ x: 955, y: 300, w: 200, h: 100 }, [], "land", 8);
  assert.equal(r.x, 960);
  assert.deepEqual(r.guides.filter((g) => g.v !== undefined).map((g) => g.v), [960]);
  assert.equal(r.y, 300);
});

test("snapMove: ไกลเกินเกณฑ์ไม่ดูด · ดูดเข้าขอบขวาของชั้นอื่น · ด้านล่างชิดขอบล่างจอ", () => {
  assert.equal(snapMove({ x: 900, y: 300, w: 200, h: 100 }, [], "land", 8).x, 900);
  assert.equal(snapMove({ x: 505, y: 300, w: 200, h: 100 }, [{ x: 100, y: 0, w: 400, r: 0 }], "land", 8).x, 500);
  assert.equal(snapMove({ x: 300, y: 975, w: 200, h: 100 }, [], "land", 8).y, 980);
});

test("copyLayout: ตำแหน่งแนวตั้งแปลงสัดส่วนจากแนวนอน และยังผ่านการตรวจ", () => {
  const d = copyLayout(templateDoc("notice"), "land");
  for (const l of d.layers) {
    assert.equal(l.port.x, Math.round((l.land.x / 1920) * 1080));
    assert.equal(l.port.y, Math.round((l.land.y / 1080) * 1920));
    assert.equal(l.port.w, Math.round((l.land.w / 1920) * 1080));
  }
  assert.equal(validateSlideDoc(d), null);
});

test("moveLayer: top ไปท้าย array (บนสุด) · down เลื่อนลงหนึ่ง · ขอบไม่ล้น", () => {
  const d = templateDoc("notice");
  const first = d.layers[0].id;
  assert.equal(moveLayer(d, first, "top").layers.at(-1)!.id, first);
  assert.equal(moveLayer(d, first, "down").layers[0].id, first);
  assert.equal(moveLayer(d, d.layers[1].id, "down").layers[0].id, d.layers[1].id);
});

test("alignToCanvas: กึ่งกลางแนวนอน/ชิดล่าง", () => {
  const p = { x: 10, y: 10, w: 400, r: 0 };
  assert.equal(alignToCanvas(p, 100, "land", "cx").x, 760);
  assert.equal(alignToCanvas(p, 100, "land", "b").y, 980);
  assert.equal(alignToCanvas(p, 100, "port", "r").x, 680);
});

test("ประวัติ: undo กลับสถานะก่อนหน้า redo กลับมา · push ใหม่ล้าง future · เพดานจำนวน", () => {
  const a = templateDoc("notice"), b = templateDoc("urgent"), c = templateDoc("hours");
  let h = histPush(histPush(histInit(a), b), c);
  h = histUndo(histUndo(h));
  assert.deepEqual(h.present, a);
  h = histRedo(h);
  assert.deepEqual(h.present, b);
  h = histPush(h, a);
  assert.equal(h.future.length, 0);
  let big = histInit(a);
  for (let i = 0; i < HIST_MAX + 10; i++) big = histPush(big, i % 2 ? a : b);
  assert.equal(big.past.length, HIST_MAX);
});

test("newTextLayer/newImageLayer: ชั้นใหม่ผ่านการตรวจ", async () => {
  const { newTextLayer, newImageLayer } = await import("./slide-edit.pure");
  const d = templateDoc("notice");
  d.layers.push(newTextLayer(50), newImageLayer(51, null));
  assert.equal(validateSlideDoc(d), null);
});

test("parseNumInput: ระหว่างพิมพ์ค่าที่ยังไม่อยู่ในช่วงไม่ถูกบังคับ (คืน null) · ค่าในช่วงคืนตัวเลข", async () => {
  const { parseNumInput } = await import("./slide-edit.pure");
  assert.equal(parseNumInput("5", 12, 400), null);
  assert.equal(parseNumInput("50", 12, 400), 50);
  assert.equal(parseNumInput("0.", 0.8, 3), null);
  assert.equal(parseNumInput("0.9", 0.8, 3), 0.9);
  assert.equal(parseNumInput("", 0, 100), null);
});

test("extendInk: ใกล้เกินไปข้าม · ไกลเติมจุดคั่น", () => {
  assert.deepEqual(extendInk([0, 0], 1, 1), [0, 0]);
  const p = extendInk([0, 0], 20, 0);
  assert.equal(p[p.length - 2], 20);
  for (let i = 2; i < p.length; i += 2) assert.ok(p[i] - p[i - 2] <= 8);
});

test("eraseInk: เส้นขาดเป็นสองเส้น · ไม่โดนคืนชุดเดิม · เหลือจุดเดียวทิ้ง", () => {
  const s = [{ c: "#000000", w: 2, pts: [0, 0, 10, 0, 20, 0, 30, 0, 40, 0, 50, 0] }];
  assert.equal(eraseInk(s, 500, 500, 10), s);
  assert.deepEqual(eraseInk(s, 25, 0, 6).map((x) => x.pts), [[0, 0, 10, 0], [40, 0, 50, 0]]);
  assert.deepEqual(eraseInk([{ c: "#000000", w: 2, pts: [0, 0, 100, 0] }], 0, 0, 5), []);
});

test("ชั้นรูปทรงและลายเส้นผ่าน validate + parse คืนเดิม · คัดลอกตำแหน่งข้ามแนวแปลงลายเส้น", () => {
  const d = templateDoc("notice");
  const ink = newDrawLayer(90);
  ink.ink.land = [{ c: "#ff0000", w: 10, pts: [960, 540, 1920, 1080] }];
  const doc = { ...d, layers: [...d.layers, newShapeLayer(91, "star"), ink] };
  assert.equal(validateSlideDoc(doc), null);
  assert.deepEqual(parseSlideDoc(JSON.parse(JSON.stringify(doc))), doc);
  const moved = copyLayout(doc, "land").layers.find((l) => l.id === 90);
  assert.deepEqual(moved?.type === "draw" && moved.ink.port[0].pts, [540, 960, 1080, 1920]);
});

test("ลายเส้นพิกัดผิดหรือจำนวนคี่ไม่ผ่าน", () => {
  const d = templateDoc("notice"), ink = newDrawLayer(90);
  ink.ink.port = [{ c: "#ff0000", w: 10, pts: [1, 2, 3] }];
  assert.match(validateSlideDoc({ ...d, layers: [...d.layers, ink] })!, /ลายเส้น/);
});

test("เอกสารทุกแบบเริ่มต้นใช้น้ำหนักตัวอักษรที่ฟอนต์นั้นมีจริง", () => {
  for (const k of TEMPLATE_KEYS) for (const l of templateDoc(k).layers) {
    if (l.type === "text") assert.ok(fontWeights(l.font).includes(l.weight), `${k}/${l.name}`);
  }
  assert.deepEqual(fontWeights("Kanit"), [400, 500, 600, 700, 800]);
  assert.ok(fontWeights("Noto Sans Thai").includes(900));
});
