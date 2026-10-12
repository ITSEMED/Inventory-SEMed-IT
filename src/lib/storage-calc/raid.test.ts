import { test } from "node:test";
import assert from "node:assert/strict";
import { calcRaid, rebuildInfo, survives, tbToTib } from "./raid";

const ok = (r: ReturnType<typeof calcRaid>) => {
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  return r as Extract<ReturnType<typeof calcRaid>, { ok: true }>;
};

test("RAID 5: (n-1) × ลูกเล็กสุด และส่วนเกินของลูกใหญ่เป็นพื้นที่ใช้ไม่ได้", () => {
  const r = ok(calcRaid("raid5", [4, 4, 8]));
  assert.equal(r.usable, 8);
  assert.equal(r.protection, 4);
  assert.equal(r.wasted, 4);
  assert.equal(r.raw, 16);
});

test("RAID 6 ดิสก์เท่ากัน 6 ลูก × 16TB = 64TB ใช้ได้, ทนพัง 2 ลูก", () => {
  const r = ok(calcRaid("raid6", Array(6).fill(16)));
  assert.equal(r.usable, 64);
  assert.equal(r.protection, 32);
  assert.deepEqual(r.tolerance, { guaranteed: 2, max: 2 });
});

test("RAID 1 ใช้ได้เท่าลูกเดียว ทนพังได้ n-1 ลูก", () => {
  const r = ok(calcRaid("raid1", [8, 8, 8]));
  assert.equal(r.usable, 8);
  assert.deepEqual(r.tolerance, { guaranteed: 2, max: 2 });
});

test("RAID 0 / JBOD ไม่มีการป้องกัน", () => {
  const z = ok(calcRaid("raid0", [4, 4]));
  assert.equal(z.usable, 8);
  assert.equal(z.tolerance.guaranteed, 0);
  const j = ok(calcRaid("jbod", [4, 8]));
  assert.equal(j.usable, 12);
  assert.equal(j.wasted, 0);
});

test("RAID 10: ต้องเป็นจำนวนคู่ ≥4 — คี่เป็นข้อผิดพลาด, รับประกัน 1 สูงสุด n/2", () => {
  const bad = calcRaid("raid10", [4, 4, 4, 4, 4]);
  assert.equal(bad.ok, false);
  const r = ok(calcRaid("raid10", [4, 4, 4, 4]));
  assert.equal(r.usable, 8);
  assert.deepEqual(r.tolerance, { guaranteed: 1, max: 2 });
});

test("ดิสก์น้อยกว่าขั้นต่ำของชนิด RAID → ข้อผิดพลาดบอกจำนวน", () => {
  const r = calcRaid("raid6", [4, 4, 4]);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /อย่างน้อย 4/);
});

test("SHR-1 ดิสก์ต่างขนาด: รวม − ลูกใหญ่สุด (4+4+1 → 5, 1+2+3 → 3)", () => {
  assert.equal(ok(calcRaid("shr1", [4, 4, 1])).usable, 5);
  assert.equal(ok(calcRaid("shr1", [1, 2, 3])).usable, 3);
});

test("SHR-1 ลูกใหญ่เกินผลรวมที่เหลือ → ส่วนเกินเป็นพื้นที่ใช้ไม่ได้", () => {
  const r = ok(calcRaid("shr1", [10, 1]));
  assert.equal(r.usable, 1);
  assert.equal(r.wasted, 9);
});

test("SHR ดิสก์ต่างขนาด: ตัวป้องกัน = k × ลูกใหญ่อันดับ k+1 ที่เหลือของลูกใหญ่สุดใช้ไม่ได้ และสามส่วนรวมกันเท่าความจุดิบ", () => {
  // 16+4+4: ชั้นล่าง 3 ลูก × 4 เป็น RAID 5 (ใช้ได้ 8 เสีย 4) อีก 12 ของลูก 16 ไม่มีคู่
  const a = ok(calcRaid("shr1", [16, 4, 4]));
  assert.deepEqual([a.usable, a.protection, a.wasted], [8, 4, 12]);
  // 8+8+8+4 แบบทน 2 ลูก: ชั้น 4 ลูก × 4 เป็น RAID 6 (ใช้ได้ 8) + ชั้น 3 ลูก × 4 เป็นสำเนา 3 ชุด (ใช้ได้ 4)
  const b = ok(calcRaid("shr2", [8, 8, 8, 4]));
  assert.deepEqual([b.usable, b.protection, b.wasted], [12, 16, 0]);
  const c = ok(calcRaid("shr2", [8, 8, 4, 4]));
  assert.deepEqual([c.usable, c.protection, c.wasted], [8, 8, 8]);
  for (const r of [a, b, c]) assert.equal(r.usable + r.protection + r.wasted, r.raw);
});

test("SHR-2: รวม − สองลูกใหญ่สุด และต้อง ≥4 ลูก", () => {
  assert.equal(ok(calcRaid("shr2", [4, 4, 4, 4])).usable, 8);
  assert.equal(calcRaid("shr2", [4, 4, 4]).ok, false);
});

test("ค่าที่ไม่ใช่ตัวเลข/ติดลบถูกตัดทิ้งก่อนนับจำนวนดิสก์", () => {
  const r = calcRaid("raid5", [4, 4, NaN, -1, 0]);
  assert.equal(r.ok, false);
});

test("survives: RAID 5/6/SHR ตามจำนวนลูกที่พัง", () => {
  assert.equal(survives("raid5", 4, [0]), true);
  assert.equal(survives("raid5", 4, [0, 1]), false);
  assert.equal(survives("raid6", 6, [0, 5]), true);
  assert.equal(survives("raid6", 6, [0, 1, 2]), false);
  assert.equal(survives("shr1", 3, [2]), true);
  assert.equal(survives("raid0", 2, []), true);
  assert.equal(survives("raid0", 2, [1]), false);
  assert.equal(survives("raid1", 3, [0, 1]), true);
  assert.equal(survives("raid1", 3, [0, 1, 2]), false);
});

test("survives RAID 10: พังคนละคู่ผ่าน พังทั้งคู่เดียวกันไม่ผ่าน", () => {
  assert.equal(survives("raid10", 4, [0, 2]), true);
  assert.equal(survives("raid10", 4, [0, 1]), false);
  assert.equal(survives("raid10", 4, [1, 3]), true);
});

test("survives: ช่องที่เกินจำนวนดิสก์ถูกเมิน", () => {
  assert.equal(survives("raid5", 3, [9]), true);
});

test("tbToTib: ดิสก์ 16TB ตามฉลาก ≈ 14.55 TiB", () => {
  assert.ok(Math.abs(tbToTib(16) - 14.55) < 0.01);
});

test("rebuildInfo: ชนิดที่ไม่มีการป้องกันไม่มี rebuild และชุดดิสก์ที่ใช้ไม่ได้คืน null", () => {
  assert.deepEqual(rebuildInfo("raid0", [4, 4]), { kind: "none" });
  assert.equal(rebuildInfo("raid6", [4, 4]), null);
});

test("rebuildInfo: RAID 6 และ RAID 1 สามลูก ยังทนพังได้อีกระหว่าง rebuild", () => {
  const a = rebuildInfo("raid6", Array(6).fill(16));
  assert.equal(a?.kind, "protected");
  if (a?.kind === "protected") {
    assert.equal(a.remaining, 1);
    // 16 TB ที่ 150 MB/s ≈ 29.6 ชม.
    assert.ok(Math.abs(a.hours - 29.63) < 0.01);
  }
  const b = rebuildInfo("raid1", [8, 8, 8]);
  assert.equal(b?.kind === "protected" && b.remaining, 1);
});

test("rebuildInfo: RAID 5 ต้องอ่านดิสก์ที่เหลือทั้งหมด — ดิสก์ใหญ่หลายลูกเสี่ยงสูง ดิสก์เล็กแค่เฝ้าระวัง", () => {
  const big = rebuildInfo("raid5", Array(6).fill(16));
  assert.equal(big?.kind, "exposed");
  if (big?.kind === "exposed") {
    assert.equal(big.readTb, 80);
    assert.ok(Math.abs(big.ureProb - 0.4727) < 0.001);
    assert.equal(big.risk, "high");
  }
  const small = rebuildInfo("raid5", [4, 4, 4, 4]);
  assert.equal(small?.kind === "exposed" && small.risk, "watch");
  if (small?.kind === "exposed") assert.equal(small.readTb, 12);
});

test("rebuildInfo: RAID 10 และ RAID 1 สองลูก อ่านเฉพาะคู่ของลูกที่พัง", () => {
  const a = rebuildInfo("raid10", [16, 16, 16, 16]);
  assert.equal(a?.kind === "exposed" && a.readTb, 16);
  const b = rebuildInfo("raid1", [8, 8]);
  assert.equal(b?.kind === "exposed" && b.readTb, 8);
});
