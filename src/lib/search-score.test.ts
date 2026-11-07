import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreHit, EXACT_SCORE, rankHits, shouldJumpDirectly, phoneDigits } from "./search-score";

test("scoreHit: ตรงเป๊ะได้เต็ม", () => {
  assert.equal(scoreHit("11001005", ["11001005"]), EXACT_SCORE);
  assert.equal(scoreHit("11001005", ["  11001005 "]), EXACT_SCORE, "ช่องว่างหัวท้ายไม่ควรทำให้พลาด");
  assert.equal(scoreHit("rp-2569-0007", ["RP-2569-0007"]), EXACT_SCORE, "ตัวพิมพ์ไม่ควรมีผล");
});

test("scoreHit: ขึ้นต้นตรง > มีคำนั้นอยู่ข้างใน", () => {
  const prefix = scoreHit("dell", ["Dell Latitude 5420"]);
  const contains = scoreHit("lat", ["Dell Latitude 5420"]);
  assert.ok(prefix > contains);
  assert.ok(contains > 0);
});

test("scoreHit: ไม่เจอเลย = 0", () => {
  assert.equal(scoreHit("zzz", ["Dell", "Latitude"]), 0);
});

test("scoreHit: ใช้ช่องที่ได้คะแนนสูงสุด ไม่ใช่ช่องแรก", () => {
  assert.equal(scoreHit("acer", ["Dell Latitude", "Acer"]), EXACT_SCORE);
});

test("scoreHit: ช่องว่าง/null ไม่ทำให้พัง", () => {
  assert.equal(scoreHit("x", [null, undefined, ""]), 0);
  assert.equal(scoreHit("", ["อะไรก็ได้"]), 0, "คำค้นว่างไม่ควรแมตช์ทุกอย่าง");
});

// ── จัดอันดับ ────────────────────────────────────────────────────────────────

const hit = (o: Partial<Parameters<typeof rankHits>[0][number]>) =>
  ({ type: "asset", href: "/x", title: "t", sub: "", score: 10, recency: 0, ...o }) as Parameters<typeof rankHits>[0][number];

test("rankHits: เรียงตามคะแนนก่อน", () => {
  const r = rankHits([hit({ title: "a", score: 10 }), hit({ title: "b", score: 60 })]);
  assert.deepEqual(r.map((h) => h.title), ["b", "a"]);
});

test("rankHits: อุปกรณ์ได้แต้มบวก — เป็นสิ่งที่คนค้นบ่อยที่สุดในระบบทะเบียนทรัพย์สิน", () => {
  const r = rankHits([hit({ title: "ใบซ่อม", type: "repair", score: 30 }), hit({ title: "เครื่อง", type: "asset", score: 30 })]);
  assert.equal(r[0].title, "เครื่อง");
});

test("rankHits: คะแนนเท่ากันทุกอย่าง ตัดสินด้วยความใหม่", () => {
  const r = rankHits([
    hit({ title: "เก่า", score: 30, recency: 1000 }),
    hit({ title: "ใหม่", score: 30, recency: 9000 }),
  ]);
  assert.equal(r[0].title, "ใหม่");
});

// ── กด Enter แล้วเด้งเลยหรือไม่ ──────────────────────────────────────────────

test("กด Enter เด้งทันทีเฉพาะตอนตรงเป๊ะ — พาไปผิดตัวเงียบ ๆ แย่กว่าให้กดเพิ่มอีกครั้ง", () => {
  assert.equal(shouldJumpDirectly([hit({ score: EXACT_SCORE })]), true);
  assert.equal(shouldJumpDirectly([hit({ score: 60 })]), false);
  assert.equal(shouldJumpDirectly([]), false);
});

test("กด Enter ไม่เด้ง ถ้ามีผลตรงเป๊ะมากกว่าหนึ่ง (เลือกให้ไม่ได้)", () => {
  assert.equal(shouldJumpDirectly([hit({ score: EXACT_SCORE }), hit({ score: EXACT_SCORE })]), false);
});

test("phoneDigits: search phone numbers regardless of dashes/brackets", () => {
  assert.equal(phoneDigits("086-330-1206"), "0863301206");
  assert.equal(phoneDigits("(02-199-2111) 110"), "021992111110");
  assert.ok(phoneDigits("(02-199-2111) 110").includes(phoneDigits("110")));
  assert.equal(phoneDigits(null), "");
});
