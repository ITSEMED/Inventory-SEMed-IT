import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGE_FX_DEFAULT as FX0, parseSlideDoc as parseDoc, validateSlideDoc as checkDoc } from "./slide-doc.pure";
import { type SlideDoc, docPaths, docSummary, nextLayerId, parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";
import { TEMPLATE_KEYS, templateDoc } from "./slide-templates.pure";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const base = (): SlideDoc => templateDoc("notice");
function withText(patch: Record<string, unknown>): SlideDoc {
  const d = base();
  const i = d.layers.findIndex((l) => l.type === "text");
  d.layers[i] = { ...d.layers[i], ...patch } as SlideDoc["layers"][number];
  return d;
}
function withImage(patch: Record<string, unknown>): SlideDoc {
  const d = base();
  const i = d.layers.findIndex((l) => l.type === "image");
  d.layers[i] = { ...d.layers[i], ...patch } as SlideDoc["layers"][number];
  return d;
}

test("templateDoc: ทุกแบบผ่านการตรวจ และ parse ซ้ำได้ค่าเดิม", () => {
  for (const k of TEMPLATE_KEYS) {
    const d = templateDoc(k);
    assert.equal(validateSlideDoc(d), null, k);
    assert.deepStrictEqual(parseSlideDoc(clone(d)), d, k);
  }
});

test("templateDoc: โลโก้รพ.เป็น builtin · โลโก้ลูกค้าในแบบต้อนรับลูกค้าเป็นช่องว่าง", () => {
  const g = templateDoc("guest");
  const imgs = g.layers.filter((l) => l.type === "image");
  assert.ok(imgs.some((l) => l.type === "image" && l.src && "builtin" in l.src));
  assert.ok(imgs.some((l) => l.type === "image" && l.src === null));
});

test("parseSlideDoc: ทิ้งฟิลด์ที่ไม่รู้จัก", () => {
  const raw = clone(base()) as unknown as { layers: Record<string, unknown>[]; extra?: unknown };
  raw.layers[0].style = "position:fixed";
  raw.extra = 1;
  const d = parseSlideDoc(raw)!;
  assert.ok(d);
  assert.equal("style" in d.layers[0], false);
  assert.equal("extra" in d, false);
});

test("parseSlideDoc: โครงผิด = null", () => {
  assert.equal(parseSlideDoc("x"), null);
  assert.equal(parseSlideDoc(null), null);
  assert.equal(parseSlideDoc({ v: 2 }), null);
  assert.equal(parseSlideDoc({ v: 1, tpl: "notice", bg: { kind: "tpl" }, layers: "a" }), null);
});

test("validateSlideDoc: ปฏิเสธค่าที่ไม่ปลอดภัยหรือเกินขอบเขต", () => {
  const bad: [string, SlideDoc][] = [
    ["สีคำ", withText({ color: "red" })],
    ["สีแทรก CSS", withText({ color: "#fff;x" })],
    ["ฟอนต์แปลก", withText({ font: "Comic Sans" })],
    ["ข้อความยาว", withText({ text: "ก".repeat(2001) })],
    ["size ต่ำ", withText({ size: 7 })],
    ["size สูง", withText({ size: 601 })],
    ["weight ไม่ลงร้อย", withText({ weight: 450 })],
    ["opacity เกิน", withText({ opacity: 101 })],
    ["w ต่ำ", withText({ land: { x: 0, y: 0, w: 19, r: 0 } })],
    ["x เกิน", withText({ port: { x: 6001, y: 0, w: 100, r: 0 } })],
    ["path ..", withImage({ src: { path: "signage/media/../x.png" } })],
    ["path นอกโฟลเดอร์", withImage({ src: { path: "other/x.png" } })],
    ["path คลิป", withImage({ src: { path: "signage/media/a.mp4" } })],
  ];
  for (const [label, d] of bad) assert.notEqual(validateSlideDoc(d), null, label);

  const many = base();
  const t = many.layers.find((l) => l.type === "text")!;
  many.layers = Array.from({ length: 41 }, (_, i) => ({ ...t, id: i + 1 }));
  assert.notEqual(validateSlideDoc(many), null, "41 ชั้น");

  const grad = base();
  grad.bg = { kind: "grad", c1: "#000000", c2: "#ffffff", angle: 361 };
  assert.notEqual(validateSlideDoc(grad), null, "angle");

  const tpl = base() as unknown as { tpl: string };
  tpl.tpl = "nope";
  assert.notEqual(validateSlideDoc(tpl as unknown as SlideDoc), null, "tpl");
});

test("docPaths: path รูปชั้น + พื้นหลัง ไม่ซ้ำ ไม่รวม builtin/ช่องว่าง", () => {
  const d = templateDoc("guest");
  const imgs = d.layers.filter((l) => l.type === "image");
  (imgs[0] as { src: unknown }).src = { path: "signage/media/a.png" };
  (imgs[1] as { src: unknown }).src = { path: "signage/media/a.png" };
  d.bg = { kind: "img", path: "signage/media/b.jpg" };
  assert.deepStrictEqual(docPaths(d).sort(), ["signage/media/a.png", "signage/media/b.jpg"]);
  assert.deepStrictEqual(docPaths(templateDoc("guest")), []);
  assert.deepStrictEqual(docPaths(null), []);
});

test("docSummary + nextLayerId", () => {
  const d = templateDoc("notice");
  assert.equal(docSummary(d), "เปิดรับบริจาคโลหิต");
  assert.equal(nextLayerId(d), Math.max(...d.layers.map((l) => l.id)) + 1);
});

test("เอกสารเก่าที่ยังไม่มีฟิลด์ E4: parse เติมค่าเริ่มต้นและผ่านการตรวจ", () => {
  const old = { v: 1, tpl: "notice", bg: { kind: "tpl" }, layers: [
    { id: 1, type: "text", name: "ก", text: "ก", land: { x: 0, y: 0, w: 100, r: 0 }, port: { x: 0, y: 0, w: 100, r: 0 } },
    { id: 2, type: "image", name: "ข", src: { builtin: "semed-logo" }, land: { x: 0, y: 0, w: 100, r: 0 }, port: { x: 0, y: 0, w: 100, r: 0 } },
  ] };
  const d = parseDoc(old)!;
  assert.equal(checkDoc(d), null);
  assert.deepEqual((d.layers[1] as { img: unknown }).img, FX0);
  assert.equal(d.layers[0].land.h, undefined);
});

test("ความสูงและค่าปรับรูปนอกช่วงไม่ผ่าน", () => {
  const base = { id: 1, type: "image", name: "ข", src: null, land: { x: 0, y: 0, w: 100, r: 0, h: 5 }, port: { x: 0, y: 0, w: 100, r: 0 } };
  assert.match(checkDoc(parseDoc({ v: 1, tpl: "notice", bg: { kind: "tpl" }, layers: [base] })!)!, /ความสูง/);
  const ok = { ...base, land: { x: 0, y: 0, w: 100, r: 0, h: 50 }, img: { bright: 999 } };
  assert.match(checkDoc(parseDoc({ v: 1, tpl: "notice", bg: { kind: "tpl" }, layers: [ok] })!)!, /ปรับแสงสี/);
});

test("แบบป้ายไฟ LED ผ่าน validate · parse คืนเดิม · ค่าผิดไม่ผ่าน · เอกสารเก่าได้ anim ค่าเริ่มต้น", () => {
  const d = templateDoc("led");
  assert.equal(checkDoc(d), null);
  assert.deepEqual(parseDoc(JSON.parse(JSON.stringify(d))), d);
  const led = d.layers[0];
  assert.match(checkDoc({ ...d, layers: [{ ...led, dot: 1 } as typeof led] })!, /ป้าย LED/);
  assert.match(checkDoc({ ...d, layers: [{ ...led, anim: { ...led.anim, enter: "spin" } } as unknown as typeof led] })!, /การเคลื่อนไหว/);
});
