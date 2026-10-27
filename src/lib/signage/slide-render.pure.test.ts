import { test } from "node:test";
import assert from "node:assert/strict";
import { type ImageLayer, type SlideDoc, type TextLayer } from "./slide-doc.pure";
import { templateDoc } from "./slide-templates.pure";
import { type AssetResolver, bgCss, fontFamily, imageFilter, layerBoxStyle, rgba } from "./slide-render.pure";

const resolve: AssetResolver = (s) => ("path" in s ? `https://x/${s.path}` : "/semed-logo.png");

test("bgCss: แบบต้อนรับลูกค้าแทน {{SW}} เป็นพิกเซล (62% ของด้านสั้น) ทั้งสองแนว", () => {
  for (const ori of ["land", "port"] as const) {
    const css = bgCss(templateDoc("guest"), ori, resolve);
    assert.ok(css.includes("670px 670px"), ori);
    assert.ok(!css.includes("{{SW}}"), ori);
  }
});

test("bgCss: ไล่สี / สีเดียว / รูป", () => {
  const d: SlideDoc = { ...templateDoc("notice"), bg: { kind: "grad", c1: "#000000", c2: "#ffffff", angle: 90 } };
  assert.equal(bgCss(d, "land", resolve), "linear-gradient(90deg, #000000, #ffffff)");
  assert.equal(bgCss({ ...d, bg: { kind: "solid", c1: "#112233" } }, "land", resolve), "#112233");
  assert.match(bgCss({ ...d, bg: { kind: "img", path: "signage/media/a.jpg" } }, "land", resolve), /url\("https:\/\/x\/signage\/media\/a\.jpg"\) center \/ cover no-repeat/);
  assert.equal(bgCss({ ...d, bg: { kind: "img", path: "signage/media/a.jpg" } }, "land", () => null), "#000000");
});

test("rgba: ความโปร่งของสีคูณกับ alpha", () => {
  assert.match(rgba("#ff000080", 50), /^rgb\(255 0 0 \/ 0\.25\d*\)$/);
  assert.equal(rgba("#00ff00"), "rgb(0 255 0 / 1)");
});

test("imageFilter: เส้นขอบรูป = drop-shadow 8 ทิศ + เงา", () => {
  const img = templateDoc("notice").layers.find((l) => l.type === "image") as ImageLayer;
  assert.equal(imageFilter(img), undefined);
  const f = imageFilter({ ...img, stroke: { on: true, w: 4, color: "#ffffff" }, shadow: { ...img.shadow, on: true } })!;
  assert.equal(f.match(/drop-shadow\(/g)!.length, 9);
});

test("layerBoxStyle: ใช้ตำแหน่งตามแนวจอ", () => {
  const t = templateDoc("notice").layers.find((l) => l.type === "text") as TextLayer;
  const s = layerBoxStyle(t, "port");
  assert.equal(s.left, t.port.x);
  assert.equal(s.top, t.port.y);
  assert.equal(s.width, t.port.w);
});

test("fontFamily: อ้างตัวแปรฟอนต์ที่ฝังในระบบ", () => {
  assert.ok(fontFamily("Noto Serif Thai").includes("--sf-noto-serif-thai"));
});

test("bgCss: แบบที่ไม่รู้จัก (ข้อมูลเก่า) ไม่ทำให้พัง — ใช้สีดำ", () => {
  const d = { ...templateDoc("notice"), tpl: "gone" } as unknown as SlideDoc;
  assert.equal(bgCss(d, "land", resolve), "#000000");
});
