import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeTrackToken, formatTrackToken, TRACK_TOKEN_LENGTH } from "./track-token";
import { generateTrackToken } from "./track-token-server";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

test("generate: ยาว 8 ตัวและอยู่ในชุดอักษรที่กำหนด", () => {
  for (let i = 0; i < 200; i++) {
    const t = generateTrackToken();
    assert.equal(t.length, TRACK_TOKEN_LENGTH);
    for (const ch of t) assert.ok(ALPHABET.includes(ch), `เจออักขระนอกชุด: ${ch}`);
  }
});

test("generate: ไม่มี I L O U (กันสับสนกับ 1 0 และกันคำหยาบ)", () => {
  for (let i = 0; i < 200; i++) {
    assert.ok(!/[ILOU]/.test(generateTrackToken()));
  }
});

test("generate: ไม่ซ้ำกันในการสุ่ม 500 ครั้ง", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) seen.add(generateTrackToken());
  assert.equal(seen.size, 500);
});

test("normalize: ตัวเล็กกลายเป็นตัวใหญ่", () => {
  assert.equal(normalizeTrackToken("k7m2p9x4"), "K7M2P9X4");
});

test("normalize: ตัดขีดและช่องว่างทิ้ง", () => {
  assert.equal(normalizeTrackToken("K7M2-P9X4"), "K7M2P9X4");
  assert.equal(normalizeTrackToken(" K7M2 P9X4 "), "K7M2P9X4");
});

test("normalize: map O→0 และ I/L→1 ตามแบบ Crockford", () => {
  assert.equal(normalizeTrackToken("OIL23456"), "011" + "23456");
});

test("normalize: ตัดส่วนเกินให้เหลือ 8 ตัว", () => {
  assert.equal(normalizeTrackToken("K7M2P9X4ZZZZ"), "K7M2P9X4");
});

test("normalize: input ที่ไม่ครบคืนสั้นกว่า 8 (ให้ผู้เรียกเช็คความยาวเอง)", () => {
  assert.equal(normalizeTrackToken("K7M2"), "K7M2");
  assert.equal(normalizeTrackToken(""), "");
});

test("normalize: เลขคำร้องแบบเก่าถูกตัดเหลือ 8 ตัวแรกที่อยู่ในชุดอักษร", () => {
  // R และ Q อยู่ในชุด Crockford ทั้งคู่ → RQ-20260721-0042 กลายเป็น RQ202607
  // คือได้ค่าที่ "หน้าตาเหมือน token" แต่จะไม่ตรงกับ trackToken จริงของใครใน DB
  // ความปลอดภัยจึงมาจากการที่ค่านี้ไม่ match ตอน query ไม่ใช่จากการ normalize ไม่ผ่าน
  assert.equal(normalizeTrackToken("RQ-20260721-0042"), "RQ202607");
});

test("normalize: token ที่ generate มาแล้ว normalize ซ้ำต้องได้ค่าเดิม", () => {
  for (let i = 0; i < 100; i++) {
    const t = generateTrackToken();
    assert.equal(normalizeTrackToken(t), t);
  }
});

test("format: ใส่ขีดกลางให้อ่านง่าย", () => {
  assert.equal(formatTrackToken("K7M2P9X4"), "K7M2-P9X4");
});

test("format: ความยาวไม่ครบคืนค่าเดิมไม่ใส่ขีด", () => {
  assert.equal(formatTrackToken("K7M2"), "K7M2");
});
