import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRecodePlan, departmentOfPrefix, type RecodePlanAsset } from "./recode-plan";

const IT = 14, HEALTH = 16;
const a = (assetId: string, o: Partial<RecodePlanAsset> = {}): RecodePlanAsset => ({
  id: Number(assetId.slice(-3)), assetId, deviceName: null, categoryCode: "01", status: "active", departmentId: HEALTH, ...o,
});
const USED = ["15001041", "15001042", "15001043", "15002001", "17001020", "17001009"];

test("ต่อจากเลขสูงสุดของแผนกปลายทาง ทีละหมวด", () => {
  const plan = buildRecodePlan({
    assets: [a("17001020"), a("17001009"), a("17002003", { categoryCode: "02" })],
    targetDepartmentId: IT, targetPrefix: "1500", usedCodes: USED, skipInactive: true,
  });
  assert.deepEqual(plan.map((r) => [r.assetId, r.action, r.newAssetId]), [
    ["17001009", "recode", "15001044"],
    ["17001020", "recode", "15001045"],
    ["17002003", "recode", "15002002"],
  ]);
});

test("รหัสเดิมของเครื่องอื่นนับเป็นเลขที่ถูกใช้ — ไม่ออกซ้ำ", () => {
  const plan = buildRecodePlan({
    assets: [a("17001020")], targetDepartmentId: IT, targetPrefix: "1500",
    usedCodes: [...USED, "15001044"], skipInactive: true,
  });
  assert.equal(plan[0].newAssetId, "15001045");
});

test("ข้ามเครื่องที่ไม่ได้ใช้งาน · หมวดไม่ผูกแผนกย้ายแผนกอย่างเดียว · รหัสของแผนกนี้อยู่แล้ว", () => {
  const plan = buildRecodePlan({
    assets: [
      a("17001001", { status: "retired" }),
      a("5001", { categoryCode: "05" }),
      a("15001030", { departmentId: HEALTH }),
      a("15001031", { departmentId: IT }),
    ],
    targetDepartmentId: IT, targetPrefix: "1500", usedCodes: USED, skipInactive: true,
  });
  const by = Object.fromEntries(plan.map((r) => [r.assetId, r.action]));
  assert.deepEqual(by, { "17001001": "skip", "5001": "move", "15001030": "move", "15001031": "skip" });
});

test("ไม่ข้ามเครื่องที่ไม่ได้ใช้งานเมื่อปิดตัวเลือก", () => {
  const plan = buildRecodePlan({
    assets: [a("17001001", { status: "retired" })], targetDepartmentId: IT, targetPrefix: "1500", usedCodes: USED, skipInactive: false,
  });
  assert.equal(plan[0].action, "recode");
});

test("แผนกปลายทางไม่มีชุดเลข → ข้าม ให้ใส่เอง", () => {
  const plan = buildRecodePlan({ assets: [a("17001020")], targetDepartmentId: 99, targetPrefix: null, usedCodes: USED, skipInactive: true });
  assert.equal(plan[0].action, "skip");
  assert.equal(plan[0].newAssetId, null);
});

test("departmentOfPrefix: แผนกที่ชุดเลขหลักของตัวเองคือชุดนั้น", () => {
  const m = new Map<number, string[]>([
    [HEALTH, ["17001001", "17001002", "17002001"]],
    [IT, ["15001041", "15001042", "17001020"]],
  ]);
  assert.equal(departmentOfPrefix("1700", m), HEALTH);
  assert.equal(departmentOfPrefix("1500", m), IT);
  assert.equal(departmentOfPrefix("9999", m), null);
});
