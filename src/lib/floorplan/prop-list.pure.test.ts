import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketPlaced } from "./prop-list.pure";

const ORDER = [{ key: "wall", label: "รั้วและกำแพง" }, { key: "green", label: "ต้นไม้และสวน" }, { key: "light", label: "เสาไฟและกล้อง" }];

test("ของวาง: จัดเป็นหมวดตามลำดับคลัง แล้วรวมชิ้นชนิดเดียวกันไว้ด้วยกัน", () => {
  const out = bucketPlaced([
    { type: "c:pole", group: "light", label: "เสาไฟฟ้า", item: 1 },
    { type: "c:tree", group: "green", label: "ต้นไม้", item: 2 },
    { type: "c:pole", group: "light", label: "เสาไฟฟ้า", item: 3 },
    { type: "c:fence", group: "wall", label: "รั้วโปร่ง", item: 4 },
    { type: "c:bench", group: "green", label: "ม้านั่งสวน", item: 5 },
  ], ORDER);
  assert.deepEqual(out.map((g) => [g.group, g.count]), [["wall", 1], ["green", 2], ["light", 2]]);
  assert.deepEqual(out[1].types.map((t) => t.label), ["ต้นไม้", "ม้านั่งสวน"]);
  assert.deepEqual(out[2].types[0].items, [1, 3], "ชิ้นในชนิดคงลำดับเดิม");
});

test("ของวาง: หมวดที่ไม่มีในคลังต่อท้ายเป็น อื่น ๆ และหมวดว่างไม่ถูกส่งกลับ", () => {
  const out = bucketPlaced([{ type: "f:x", group: "unknown", label: "ของแปลก", item: 1 }, { type: "c:wall", group: "wall", label: "กำแพงทึบ", item: 2 }], ORDER);
  assert.deepEqual(out.map((g) => [g.group, g.label]), [["wall", "รั้วและกำแพง"], ["unknown", "อื่น ๆ"]]);
  assert.deepEqual(bucketPlaced([], ORDER), []);
});

test("ของวาง: ชนิดเดียวกันจากสองระดับ (แคมปัส กับ ในชั้น) ไม่รวมกัน เพราะคีย์ต่างกัน", () => {
  const out = bucketPlaced([{ type: "c:f:dining", group: "lounge", label: "โต๊ะอาหาร", item: 1 }, { type: "f:dining", group: "lounge", label: "โต๊ะอาหาร", item: 2 }], [{ key: "lounge", label: "พักผ่อน" }]);
  assert.equal(out[0].types.length, 2);
});
