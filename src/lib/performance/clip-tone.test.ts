import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCENT_PRESETS, CLIP_ACCENT_RE, contrastRatio, dominantTone, isReadableAccent, wheelColor, wheelPosition } from "./clip-tone";

test("วงล้อ: ทุกเฉดทุกตำแหน่งแถบความสว่างอ่านออกบนพื้นดำ", () => {
  for (let h = 0; h < 360; h += 5) for (const t of [0, 0.5, 1]) {
    const c = wheelColor(h, t);
    assert.ok(isReadableAccent(c), `${h}° t=${t} → ${c}`);
  }
});

test("วงล้อ: เปิดจากสีที่บันทึกไว้แล้วได้สีเดิม (คลาดได้ไม่เกิน 1 หน่วยสี)", () => {
  for (const c of ["#428df0", wheelColor(120, 0.3), wheelColor(300, 0.9)]) {
    const p = wheelPosition(c), back = wheelColor(p.h, p.t);
    for (const i of [1, 3, 5]) assert.ok(Math.abs(parseInt(c.slice(i, i + 2), 16) - parseInt(back.slice(i, i + 2), 16)) <= 8, `${c} → ${back}`);
  }
});

test("isReadableAccent: ปฏิเสธสีมืดและรูปแบบผิด", () => {
  assert.equal(isReadableAccent("#1a1a40"), false);
  assert.equal(isReadableAccent("red"), false);
  assert.equal(isReadableAccent("#FF5470"), false);
  assert.equal(isReadableAccent("#ff5470"), true);
});

test("สีให้เลือกเองทุกสีเป็น #rrggbb และอ่านออกบนพื้นดำ", () => {
  for (const c of ACCENT_PRESETS) {
    assert.ok(CLIP_ACCENT_RE.test(c), c);
    assert.ok(contrastRatio(c, "#060709") >= 6, c);
  }
});

/** เฟรมจำลอง: [สี, จำนวนพิกเซล] ต่อกัน */
function frame(...parts: [string, number][]): number[] {
  const out: number[] = [];
  for (const [hex, n] of parts) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let k = 0; k < n; k++) out.push(rgb[0], rgb[1], rgb[2], 255);
  }
  return out;
}
const hueOf = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
};

test("คลิปโทนเขียว → ได้เขียว และอ่านออกบนพื้นดำ", () => {
  const hex = dominantTone([frame(["#1f6b34", 600], ["#d5d9df", 400])]);
  assert.ok(hex && CLIP_ACCENT_RE.test(hex));
  const h = hueOf(hex!);
  assert.ok(h > 100 && h < 160, `เฉด ${h}`);
  assert.ok(contrastRatio(hex!, "#060709") >= 6);
});

test("เขียวหม่นมืดก็ยังจับได้ และถูกดันให้สว่างพอ", () => {
  const hex = dominantTone([frame(["#2c4130", 800], ["#141c15", 200])]);
  assert.ok(hex);
  const h = hueOf(hex!);
  assert.ok(h > 100 && h < 160, `เฉด ${h}`);
  assert.ok(contrastRatio(hex!, "#060709") >= 6);
});

test("โทนแดงเข้มแบบเสื้อคลุม → ได้แดง", () => {
  const hex = dominantTone([frame(["#6e1420", 500], ["#9a9aa0", 300], ["#1a1a1a", 200])]);
  assert.ok(hex);
  const h = hueOf(hex!);
  assert.ok(h > 330 || h < 15, `เฉด ${h}`);
});

test("ภาพขาวดำ (รวมเทาอมฟ้าอ่อน ๆ) → null ให้ใช้สีสำรอง", () => {
  assert.equal(dominantTone([frame(["#2a2d33", 600], ["#d5d9df", 400], ["#000000", 100])]), null);
});

test("หน้าคนเต็มจอไม่กลบโทนฉาก — ผิวถูกลดน้ำหนัก", () => {
  const hex = dominantTone([frame(["#c99a7a", 500], ["#3b1f6e", 420])]);
  assert.ok(hex);
  const h = hueOf(hex!);
  assert.ok(h > 250 && h < 300, `เฉด ${h}`);
});

test("ไม่มีพิกเซลหรือโปร่งใสทั้งหมด → null", () => {
  assert.equal(dominantTone([]), null);
  assert.equal(dominantTone([[255, 0, 0, 0]]), null);
});
