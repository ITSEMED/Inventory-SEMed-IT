import test from "node:test";
import assert from "node:assert/strict";
import { getUsefulLife, forecastBudget } from "./depreciation";
import { DEFAULT_USEFUL_LIFE } from "@/lib/lifecycle/config";

test("getUsefulLife: ใช้ค่าที่แอดมินตั้งก่อน แล้วค่อยถอยไปค่าเริ่มต้นของหน้าตั้งค่า", () => {
  assert.equal(getUsefulLife("02", { "02": 9 }), 9);
  assert.equal(getUsefulLife("02", {}), DEFAULT_USEFUL_LIFE["02"]);
  assert.equal(getUsefulLife("99", {}), 5);
});

test("forecastBudget: นับเครื่องที่ครบอายุตามค่าที่ตั้ง ไม่ใช่ตารางเดิมในโค้ด", () => {
  const now = new Date();
  const bought = new Date(now.getFullYear() - 2, now.getMonth(), now.getDate());
  const assets = [{ purchasePrice: 1000, dateAdded: bought, categoryCode: "02" }];
  // อายุ 3 ปี → ครบอายุภายในปีถัดไป · อายุ 20 ปี → ไม่ครบใน 3 ปีข้างหน้า
  assert.equal(forecastBudget(assets, { "02": 3 }, 3).reduce((s, y) => s + y.totalRefreshCost, 0), 1000);
  assert.equal(forecastBudget(assets, { "02": 20 }, 3).reduce((s, y) => s + y.totalRefreshCost, 0), 0);
});

test("forecastBudget: เครื่องเดียวถูกนับในปีที่ครบอายุปีเดียว ไม่ซ้ำปีถัด ๆ ไป", () => {
  const now = new Date();
  const bought = new Date(now.getFullYear() - 2, now.getMonth(), now.getDate());
  const years = forecastBudget([{ purchasePrice: 1000, dateAdded: bought, categoryCode: "02" }], { "02": 3 }, 3);
  assert.equal(years.filter((y) => y.totalRefreshCost > 0).length, 1);
});
