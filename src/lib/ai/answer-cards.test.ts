import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAnswerCards, type ToolCall } from "./answer-cards";

const call = (name: string, result: unknown, args: Record<string, unknown> = {}): ToolCall => ({ name, args, result });

test("นับทั้งหมด → การ์ดตัวเลข", () => {
  const [c] = buildAnswerCards([call("count_assets", { total: 927 })]);
  assert.deepEqual(c, { kind: "number", title: "อุปกรณ์ทั้งหมดในทะเบียน", value: 927, unit: "เครื่อง" });
});

test("นับตามสถานะ → ป้ายไทย เรียงตามลำดับที่กำหนด และยอดรวมถูก", () => {
  const [c] = buildAnswerCards([call("count_assets", { groupBy: "status", counts: [
    { key: "lost", count: 1 }, { key: "active", count: 606 }, { key: "retired", count: 55 }, { key: "spare", count: 264 }, { key: "repair", count: 1 },
  ] })]);
  assert.equal(c.kind, "status");
  if (c.kind !== "status") return;
  assert.equal(c.total, 927);
  assert.deepEqual(c.items.map((i) => i.label), ["ใช้งาน", "สำรอง", "ยกเลิก", "ส่งซ่อม", "สูญหาย"]);
  assert.equal(c.items[0].tone, "ok");
});

test("นับตามหมวด → เรียงมากไปน้อย ตัดรหัสนำหน้า และบอกจำนวนที่ไม่ได้แสดง", () => {
  const counts = Array.from({ length: 11 }, (_, i) => ({ key: `${String(i + 1).padStart(2, "0")} หมวด${i + 1}`, count: i + 1 }));
  const [c] = buildAnswerCards([call("count_assets", { groupBy: "category", counts })]);
  assert.equal(c.kind, "ranked");
  if (c.kind !== "ranked") return;
  assert.equal(c.items.length, 8);
  assert.equal(c.items[0].label, "หมวด11");
  assert.equal(c.more, 3);
  assert.equal(c.total, 66);
});

test("ประกันใกล้หมด → มีวันที่แบบไทย จำนวนวัน และลิงก์ไปหน้าแจ้งเตือน", () => {
  const [c] = buildAnswerCards([call("warranty_expiring", { days: 30, count: 1, assets: [
    { assetId: "3036", deviceName: null, brand: "Nubwo", series: null, category: "03 คีย์บอร์ด/เมาส์", department: "อาชีวอนามัย", status: "active", warrantyEnd: "2026-10-24", daysLeft: 21 },
  ] })]);
  assert.equal(c.kind, "assets");
  if (c.kind !== "assets") return;
  assert.equal(c.href, "/alerts");
  assert.equal(c.note, "ใกล้สุดอีก 21 วัน");
  assert.equal(c.items[0].name, "Nubwo");
  assert.equal(c.items[0].status, "ใช้งาน");
  assert.match(c.items[0].right ?? "", /2569 · อีก 21 วัน$/);
});

test("รายการเกิน 10 เครื่อง → ตัดที่ 10 และบอกจำนวนที่เหลือ", () => {
  const assets = Array.from({ length: 14 }, (_, i) => ({ assetId: String(1000 + i), deviceName: `PC-${i}`, status: "active" }));
  const [c] = buildAnswerCards([call("search_assets", { count: 14, assets }, { query: "PC" })]);
  if (c.kind !== "assets") return assert.fail("ต้องเป็นการ์ดรายการ");
  assert.equal(c.items.length, 10);
  assert.equal(c.more, 4);
});

test("ผลที่ผิดพลาดหรือว่าง ไม่สร้างการ์ด", () => {
  assert.deepEqual(buildAnswerCards([
    call("get_asset_detail", { error: "ไม่พบอุปกรณ์รหัส 999" }),
    call("search_assets", { count: 0, assets: [] }),
    call("count_assets", { groupBy: "site", counts: [] }),
    call("unknown_tool", { anything: 1 }),
  ]), []);
});

test("มีการ์ดรายการแล้ว ไม่โชว์การ์ดรายเครื่องซ้ำ · ผลซ้ำกันถูกรวม · ไม่เกิน 3 ใบ", () => {
  const list = call("find_by_user", { count: 1, assets: [{ assetId: "11001005", deviceName: "PC-05", status: "active" }] }, { userName: "สมชาย" });
  const detail = call("get_asset_detail", { assetId: "11001005", deviceName: "PC-05", status: "active" });
  assert.deepEqual(buildAnswerCards([list, detail, list]).map((c) => c.kind), ["assets"]);
  assert.deepEqual(buildAnswerCards([detail, detail]).map((c) => c.kind), ["asset"]);
  const many = ["1", "2", "3", "4"].map((id) => call("get_asset_detail", { assetId: id, status: "spare" }));
  assert.equal(buildAnswerCards(many).length, 3);
});

test("รายละเอียดรายเครื่อง → เฉพาะแถวที่มีค่า", () => {
  const [c] = buildAnswerCards([call("get_asset_detail", {
    assetId: "11001005", deviceName: "PC-05", category: "01 เครื่องคอมพิวเตอร์", brand: "Dell", series: "OptiPlex", serialNo: null,
    department: "บัญชี", status: "repair", warrantyEnd: null, computerSpecs: { cpu: "i5-12400", ram: "", storage: null },
  })]);
  if (c.kind !== "asset") return assert.fail("ต้องเป็นการ์ดรายเครื่อง");
  assert.equal(c.status, "ส่งซ่อม");
  assert.equal(c.tone, "warn");
  assert.deepEqual(c.rows.map((r) => r.label), ["หมวด", "ยี่ห้อ / รุ่น", "แผนก", "CPU"]);
  assert.equal(c.rows[0].value, "เครื่องคอมพิวเตอร์");
});
