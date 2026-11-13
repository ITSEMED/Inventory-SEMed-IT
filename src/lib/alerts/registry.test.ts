import { test } from "node:test";
import assert from "node:assert/strict";
import { ALERT_CATEGORIES, ALERT_CATEGORY_BY_KEY, categoriesFor, countRedTier } from "./registry";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";

test("registry: ครบ 51 หมวดและ key ไม่ซ้ำ", () => {
  assert.equal(ALERT_CATEGORIES.length, 51);
  assert.equal(new Set(ALERT_CATEGORIES.map((c) => c.key)).size, 51);
});

test("registry: ทุกหมวดมีข้อความครบ ไม่มีช่องว่างหลุด", () => {
  for (const c of ALERT_CATEGORIES) {
    assert.ok(c.title.trim(), `${c.key}: ไม่มี title`);
    assert.ok(c.digestLabel.trim(), `${c.key}: ไม่มี digestLabel`);
    assert.ok(c.empty.trim(), `${c.key}: ไม่มีข้อความตอนว่าง`);
    assert.ok(c.href.startsWith("/"), `${c.key}: href ต้องเป็น path`);
    assert.ok(c.surfaces.length > 0, `${c.key}: ไม่ได้แสดงที่ไหนเลย`);
  }
});

test("registry: ทุกหมวดต้องอยู่บนกระดาน /alerts — กระดานคือที่รวมที่ครบที่สุด", () => {
  assert.equal(categoriesFor("board").length, 51);
});

test("registry: ทุกหมวดต้องเข้า digest — ไม่งั้นจะมีเรื่องที่ไม่มีใครรู้เลย", () => {
  assert.equal(categoriesFor("digest").length, 51);
});

test("registry: countdown ทุกตัวต้อง throttle digest ส่วน state ต้องไม่ throttle", () => {
  for (const c of ALERT_CATEGORIES) {
    if (c.kind === "countdown") assert.equal(c.throttleDigest, true, `${c.key}: countdown ต้อง throttle ไม่งั้นส่งซ้ำ 90 วันติด`);
    else assert.notEqual(c.throttleDigest, true, `${c.key}: state ต้องเตือนทุกวันจนกว่าจะแก้`);
  }
});

test("registry: countdown ต้องใช้ redRule byDays — ถ้า always เลขแดงจะบวมจากของที่ยังอีกตั้ง 90 วัน", () => {
  for (const c of ALERT_CATEGORIES.filter((x) => x.kind === "countdown")) {
    assert.equal(c.redRule, "byDays", `${c.key}`);
  }
});

test("registry: กองงานสะสมไม่ขึ้นหน้าแรกและไม่บวกเลขแดง", () => {
  const chronic = ALERT_CATEGORIES.filter((c) => c.redRule === "never").map((c) => c.key);
  // kpiPending = งานเอกสารรายเดือน กรอกช้าไปวันสองวันไม่ได้ทำให้ระบบพัง — ไม่ควรบวกเลขแดง
  // แต่ยังอยู่ใน /today เพราะกดเข้าไปกรอกทีละงวดได้จริง (เหตุผลเดียวกับ noOwner/lowStock)
  assert.deepEqual(chronic.sort(), ["agentEdrMissing", "agentOffline", "ipScanNewUnknown", "kpiPending", "lowStock", "m365OrphanLicense", "m365VanishedAccount", "noOwner", "onboardingNotReady", "projectChangeRequestPending", "projectOverdue", "resignedHolding", "restoreDrillDue", "waitingPartsLong", "warrantyExpired"]);
  for (const k of chronic) {
    assert.ok(!ALERT_CATEGORY_BY_KEY[k as keyof typeof ALERT_CATEGORY_BY_KEY].surfaces.includes("dashboard"), `${k} ไม่ควรอยู่หน้าแรก`);
  }
  // noOwner/lowStock ยังอยู่ /today เพราะหน้านั้นกดแก้ทีละรายการได้ ทยอยเคลียร์กองได้จริง
  assert.ok(ALERT_CATEGORY_BY_KEY.noOwner.surfaces.includes("today"));
  assert.ok(!ALERT_CATEGORY_BY_KEY.warrantyExpired.surfaces.includes("today"));
  assert.ok(ALERT_CATEGORY_BY_KEY.kpiPending.surfaces.includes("today"));
  // เหตุผลเดียวกับ kpiPending — โครงการ/คำขอแก้ไขค้าง กดเข้าไปดู/แก้ทีละรายการได้จริงจาก /today
  assert.ok(ALERT_CATEGORY_BY_KEY.projectOverdue.surfaces.includes("today"));
  assert.ok(ALERT_CATEGORY_BY_KEY.projectChangeRequestPending.surfaces.includes("today"));
  // รออะไหล่ค้างนาน — ไม่มีเพดานหยุดนาฬิกาแล้ว (2569-09-30) หมวดนี้คือตัวกันลืมแทน กดเข้าใบได้จาก /today
  assert.ok(ALERT_CATEGORY_BY_KEY.waitingPartsLong.surfaces.includes("today"));
  // ลาออกแล้วยังค้างคืน — กดเข้าโปรไฟล์แล้ว "ได้รับคืนแล้ว" ทีละชิ้นได้จาก /today
  assert.ok(ALERT_CATEGORY_BY_KEY.resignedHolding.surfaces.includes("today"));
});

test("countRedTier: กองข้อมูลค้างต้องไม่ทำให้เลขแดงบวม (เคสจริง noOwner 92)", () => {
  const backlog = Array.from({ length: 92 }, () => ({}));
  const redToday = countRedTier({ noOwner: backlog, overdueRepair: [{}], warranty: [{ days: 12 }, { days: 20 }] }, DEFAULT_POLICY.redTierDays);
  assert.equal(redToday, 3, "ต้องนับแค่งานที่ทำวันนี้แล้วจบ ไม่ใช่ 95");
});

// ── เลขแดงบนกระดิ่ง ──────────────────────────────────────────────────────────

test("countRedTier: นับ state ที่ค้างอยู่ทุกรายการ", () => {
  assert.equal(countRedTier({ overdueRepair: [{}, {}], pmOverdue: [{}] }, DEFAULT_POLICY.redTierDays), 3);
});

test("countRedTier: นับถอยหลังเข้าเลขเฉพาะ ≤30 วัน", () => {
  assert.equal(countRedTier({ warranty: [{ days: 90 }, { days: 45 }, { days: 30 }, { days: 3 }] }, DEFAULT_POLICY.redTierDays), 2);
});

test("countRedTier: หมวดเรื้อรังไม่เข้าเลขแดงเลย แม้จะมีเป็นร้อย", () => {
  const many = Array.from({ length: 229 }, () => ({ days: -100 }));
  assert.equal(countRedTier({ warrantyExpired: many, lowStock: [{}, {}] }, DEFAULT_POLICY.redTierDays), 0,
    "229 เครื่องประกันหมดคือสภาพปกติของฝูงที่มีอายุ ไม่ใช่งานที่ทำวันนี้แล้วจบ");
});

test("countRedTier: หมวดที่ยังไม่มีข้อมูลไม่ทำให้พัง", () => {
  assert.equal(countRedTier({}, DEFAULT_POLICY.redTierDays), 0);
  assert.equal(countRedTier({ sim: undefined }, DEFAULT_POLICY.redTierDays), 0);
});

test("countRedTier: นับถอยหลังที่ไม่ทราบกำหนดไม่เข้าเลขแดง (SIM 0/70 ยังไม่ได้กรอก)", () => {
  assert.equal(countRedTier({ sim: [{ days: null }, { days: undefined }] }, DEFAULT_POLICY.redTierDays), 0);
});
