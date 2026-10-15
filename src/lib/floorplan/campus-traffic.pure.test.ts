import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMIT, frontToRect, pedWaits, speedFactors, type Vehicle } from "./campus-traffic.pure";

// ซอยคุ้มเกล้าฯ: เลนลงใต้ x 25.25 (+z) · เลนขึ้นเหนือ x 22.75 (−z) · ทางม้าลาย z 8–11 · แถบที่รถวิ่ง x 21.9–26.6
const car = (id: number, x: number, z: number, dir: 1 | -1, f = 1): Vehicle => ({ id, x, z, hx: 0, hz: dir, half: 0.9, len: 4.6, speed: 7, f });
const CW = { x0: 21.7, x1: 26.2, z0: 8, z1: 11 }, BAND = { x0: 21.9, x1: 26.6, z0: -150, z1: 140 };

test("frontToRect: ระยะจากหน้ารถถึงขอบใกล้ · รถที่วิ่งออกห่างหรือพ้นไปแล้วได้ null", () => {
  assert.equal(frontToRect(car(1, 25.25, -10, 1), CW), 8 - 0.9 - (-10) - 2.3);
  assert.equal(frontToRect(car(1, 25.25, 20, 1), CW), null);
  assert.equal(frontToRect(car(1, 40, -10, 1), CW), null, "คนละแนว");
});

test("รถคันหลังเว้นระยะรถคันหน้าเลนเดียวกัน · สวนกันคนละเลนไม่ชะลอ", () => {
  const [back, front] = speedFactors([car(1, 25.25, 0, 1), car(2, 25.25, 5.5, 1)], [], []);
  assert.ok(back < 0.2, `คันหลังต้องหยุด (${back})`); assert.equal(front, 1);
  assert.deepEqual(speedFactors([car(1, 25.25, 0, 1), car(2, 22.75, 8, -1)], [], []), [1, 1]);
});

test("รถหยุดก่อนชนคนที่ยืนอยู่ในเลน แต่ไม่หยุดให้คนเดินริมขอบถนน", () => {
  assert.equal(speedFactors([car(1, 22.75, 10, -1)], [{ x: 22.75, z: 7.2 }], [])[0], 0);
  assert.ok(speedFactors([car(1, 22.75, 10, -1)], [{ x: 22.75, z: 2 }], [])[0] < 1, "ชะลอเมื่อคนอยู่ข้างหน้าไม่ไกล");
  assert.equal(speedFactors([car(1, 22.75, 10, -1)], [{ x: 21.55, z: 6 }], [])[0], 1);
});

test("ทางม้าลาย: คนยืนรอที่ขอบ รถที่ยังไกลหยุดให้ · รถที่ใกล้กว่าระยะ COMMIT ผ่านไปก่อนและคนรอ", () => {
  const person = { x: 21.4, z: 9.5, hx: 1, hz: 0 };
  assert.ok(speedFactors([car(1, 25.25, -5, 1)], [person], [CW])[0] < 1, "รถที่ยังหยุดทันต้องชะลอ");
  assert.equal(speedFactors([car(1, 25.25, -40, 1)], [person], [CW])[0], 1, "ยังไกลมาก วิ่งปกติ");
  const near = car(2, 25.25, 8 - 0.9 - 2.3 - 2, 1);
  assert.equal(speedFactors([near], [person], [CW])[0], 1, "รถใกล้เกินหยุดไม่ทัน ผ่านไป");
  assert.equal(pedWaits(person, { x: 22.2, z: 9.5 }, [near], [BAND], [CW]), true);
  // รถไกลที่หยุดแล้ว (f ~ 0) ไม่ทำให้คนรอ
  const stopped = car(3, 25.25, 8 - 0.9 - 2.3 - (COMMIT + 0.6), 1, 0);
  assert.equal(pedWaits(person, { x: 22.2, z: 9.5 }, [stopped], [BAND], [CW]), false);
});

test("นอกทางม้าลาย: คนรอจนรถที่กำลังมาผ่านไป · ไม่มีรถ = ข้ามเลย · อยู่บนถนนแล้วไม่หยุดกลางถนน", () => {
  const at = { x: 21.4, z: 40 }, ahead = { x: 22.2, z: 40 };
  assert.equal(pedWaits(at, ahead, [car(1, 22.75, 52, -1)], [BAND], [CW]), true);
  assert.equal(pedWaits(at, ahead, [car(1, 22.75, 30, -1)], [BAND], [CW]), false, "รถผ่านจุดข้ามไปแล้ว");
  assert.equal(pedWaits(at, ahead, [], [BAND], [CW]), false);
  assert.equal(pedWaits({ x: 23, z: 40 }, { x: 23.8, z: 40 }, [car(1, 22.75, 52, -1)], [BAND], [CW]), false);
});

test("รถสองคันตัดกันที่ทางแยกและขวางกันเอง: คันที่ id น้อยกว่าไปก่อน ไม่ค้างทั้งคู่", () => {
  const a: Vehicle = { id: 1, x: 22.75, z: 17, hx: 0, hz: -1, half: 0.9, len: 4.6, speed: 7, f: 1 };
  const b: Vehicle = { id: 2, x: 19, z: 13.5, hx: 1, hz: 0, half: 0.9, len: 4.6, speed: 7, f: 1 };
  const [fa, fb] = speedFactors([a, b], [], []);
  assert.ok(fa === 1 || fb === 1, `อย่างน้อยหนึ่งคันต้องไปได้ (${fa}, ${fb})`);
});

test("ทางม้าลาย: คนที่เดินเลียบทางเท้าผ่านหัวทางม้าลายไม่ทำให้รถหยุด", async () => {
  const { wantsToCross } = await import("./campus-traffic.pure");
  assert.equal(wantsToCross(CW, { x: 21.4, z: 9.5, hx: 0, hz: 1 }), false);
  assert.equal(wantsToCross(CW, { x: 21.4, z: 9.5, hx: 1, hz: 0 }), true);
  assert.equal(wantsToCross(CW, { x: 23, z: 9.5 }), true, "อยู่บนลายแล้ว");
  assert.equal(speedFactors([car(1, 25.25, -5, 1)], [{ x: 21.4, z: 9.5, hx: 0, hz: 1 }], [CW])[0], 1);
});

test("นอกทางม้าลาย: รถที่จอดรออยู่ห่าง ๆ ไม่ทำให้คนรอ (ไม่ค้างกันทั้งคู่)", () => {
  assert.equal(pedWaits({ x: 21.4, z: 40 }, { x: 22.2, z: 40 }, [car(1, 22.75, 46, -1, 0)], [BAND], [CW]), false);
});

test("ห้ามจอดคาทางม้าลาย: คันหน้าจอดอยู่หลังทางม้าลายเหลือที่ไม่พอ = รอก่อนถึงทางม้าลาย", () => {
  // คันหน้าจอดนิ่งที่ z 13.5 (เลยทางม้าลาย 8–11 ไปนิดเดียว) · คันหลังหน้ารถยังห่างทางม้าลาย 1 ม.
  const [back] = speedFactors([car(1, 25.25, 8 - 0.9 - 1 - 2.3, 1), car(2, 25.25, 13.5, 1, 0)], [], [CW]);
  assert.ok(back < 0.2, `ต้องหยุดก่อนทางม้าลาย (${back})`);
  // คันหน้าอยู่ไกลพอให้ทั้งคันพ้นทางม้าลาย = ขับต่อได้
  assert.equal(speedFactors([car(1, 25.25, 8 - 0.9 - 6 - 2.3, 1), car(2, 25.25, 30, 1, 0)], [], [CW])[0], 1);
});

test("คนที่ตัวอยู่ข้างรถ (ไม่ใช่ข้างหน้า) รถก็หยุด", () => {
  assert.equal(speedFactors([car(1, 25.25, 0, 1)], [{ x: 25.25 + 0.5, z: -1, hx: 1, hz: 0 }], [])[0], 0);
});

test("คนที่ยังยืนบนทางม้าลายเดินต่อเสมอ (รถนับว่ากำลังข้ามและจอดรอให้แล้ว)", () => {
  const at = { x: 21.75, z: 9 }, ahead = { x: 22.3, z: 9.6 };
  assert.equal(pedWaits(at, ahead, [car(1, 22.75, 20, -1)], [BAND], [CW]), false);
});

test("รถที่จอดนิ่ง: คนรอเฉพาะเมื่อตัวรถขวางแนวเดิน 3 ม. ข้างหน้าจริง — แค่เฉียดกรอบของแนวเดินเฉียงไม่ต้องรอ", () => {
  const at = { x: 21.3, z: -2.7 }, ahead = { x: 21.95, z: -3.3 };
  // ท้ายรถขึ้นเหนือที่จอดรอ อยู่เลนไกล (x 25.25) ไม่ทับแนวเดิน 3 ม.
  assert.equal(pedWaits(at, ahead, [car(1, 25.25, -1, 1, 0)], [BAND], []), false);
  // รถจอดขวางตรงหน้า = รอ
  assert.equal(pedWaits(at, ahead, [{ ...car(1, 23.2, -4.6, 1, 0), hx: 1, hz: 0 }], [BAND], []), true);
});

test("รถที่หยุดอยู่: ก้าวถัดไปแค่เฉียดข้างรถ = เดินต่อ (รถหยุดให้อยู่ ถ้ารอด้วยจะรอกันไม่จบ) · เดินลึกเข้าตัวรถ = รอ", () => {
  // รถออกจากลานหยุดอยู่ หันตะวันตก กลางที่ (30, 23.6) · คนเดินเลียบขอบทาง x 27 ขึ้นไปทาง +z
  const stopped: Vehicle = { id: 1, x: 30, z: 23.6, hx: -1, hz: 0, half: 0.9, len: 4.6, speed: 5, f: 0 };
  // ก้าวถัดไปเฉียดหน้ารถ (เลยกันชนหน้าเข้ามา 0.1 ม.)
  assert.equal(pedWaits({ x: 27.6, z: 21.8 }, { x: 27.6, z: 22.8 }, [stopped], [], []), false);
  // ก้าวถัดไปเข้ากลางตัวรถ
  assert.equal(pedWaits({ x: 30, z: 21.8 }, { x: 30, z: 23 }, [stopped], [], []), true);
  // รถที่ยังวิ่งอยู่ เฉียดก็รอ
  assert.equal(pedWaits({ x: 27.6, z: 21.8 }, { x: 27.6, z: 22.8 }, [{ ...stopped, f: 1 }], [], []), true);
});
