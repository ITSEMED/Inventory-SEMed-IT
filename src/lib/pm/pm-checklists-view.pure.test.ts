import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countTemplate, fingerprint, groupSheet, matchTemplateFilter, matchTemplateSearch, rangeText, ruleShortLabel, type TemplateItemView,
} from "./pm-checklists-view.pure";

const item = (over: Partial<TemplateItemView> = {}): TemplateItemView => ({ kind: "passfail", label: "ข้อ", unit: null, min: "", max: "", required: true, ruleKey: null, ...over });
// โครงเดียวกับแม่แบบจริง CL-SRV-M: 2 หัวข้อกลุ่ม · ข้อตัวเลข 2 · ข้อที่ Agent ตรวจให้ 1 · ข้อความไม่บังคับ 1
const SRV: TemplateItemView[] = [
  item({ kind: "section", label: "ฮาร์ดแวร์", required: false }),
  item({ label: "ไฟสถานะ" }),
  item({ label: "Power Supply" }),
  item({ kind: "number", label: "อุณหภูมิ Inlet", unit: "°C", min: "18", max: "27" }),
  item({ kind: "number", label: "พื้นที่ดิสก์คงเหลือ", unit: "%", min: "20", max: "100" }),
  item({ kind: "section", label: "ซอฟต์แวร์และความปลอดภัย", required: false }),
  item({ label: "Backup" }),
  item({ label: "Log" }),
  item({ label: "Security Patch", ruleKey: "os_patch_age" }),
  item({ kind: "text", label: "ข้อสังเกตเพิ่มเติม", required: false }),
];

test("countTemplate: ไม่นับหัวข้อกลุ่มเป็นข้อตรวจ และแยกว่าใครเป็นคนตอบ", () => {
  assert.deepEqual(countTemplate(SRV), { items: 8, required: 7, sections: 2, agent: 1, numbers: 2, texts: 1, self: 4 });
  assert.deepEqual(countTemplate([]), { items: 0, required: 0, sections: 0, agent: 0, numbers: 0, texts: 0, self: 0 });
});

test("fingerprint: 1 ช่อง = 1 ข้อ ตามลำดับ มีขีดคั่นระหว่างหัวข้อกลุ่มเท่านั้น", () => {
  const fp = fingerprint(SRV);
  assert.deepEqual(fp.cells.map((c) => c.type), ["self", "self", "number", "number", "gap", "self", "self", "agent", "text"]);
  assert.equal(fp.cells.filter((c) => c.type !== "gap" && c.optional).length, 1);
  assert.equal(fp.label, "8 ข้อ: ช่างตอบเอง 4 · Agent ตรวจให้ 1 · วัดค่า 2 · ข้อความ 1");
});

test("fingerprint: หัวข้อกลุ่มว่าง/ซ้อนกัน/อยู่ท้ายใบ ไม่ทำให้มีขีดเกิน", () => {
  const cells = fingerprint([item({ kind: "section" }), item(), item({ kind: "section" }), item({ kind: "section" }), item(), item({ kind: "section" })]).cells;
  assert.deepEqual(cells.map((c) => c.type), ["self", "gap", "self"]);
});

test("fingerprint: ข้อตัวเลขที่ผูกกฎของ Agent นับเป็น Agent ตรวจให้", () => {
  const fp = fingerprint([item({ kind: "number", ruleKey: "disk_free_space" })]);
  assert.equal(fp.cells[0].type, "agent");
  assert.equal(fp.label, "1 ข้อ: ช่างตอบเอง 0 · Agent ตรวจให้ 1");
});

test("groupSheet: เลขข้อนับต่อเนื่องข้ามกลุ่ม ข้อก่อนหัวข้อแรกอยู่ในกลุ่มไม่มีชื่อ", () => {
  const g = groupSheet(SRV);
  assert.deepEqual(g.map((x) => [x.title, x.items.length]), [["ฮาร์ดแวร์", 4], ["ซอฟต์แวร์และความปลอดภัย", 4]]);
  assert.deepEqual(g[1].items.map((i) => i.no), [5, 6, 7, 8]);
  const flat = groupSheet([item({ label: "ก" }), item({ kind: "section", label: "หมวด" }), item({ label: "ข" })]);
  assert.deepEqual(flat.map((x) => x.title), [null, "หมวด"]);
  assert.equal(flat[1].items[0].no, 2);
  assert.deepEqual(groupSheet([]), []);
});

test("rangeText: ด้านที่ไม่ตั้งแสดงเป็นขีด และไม่มีหน่วยก็ไม่เว้นวรรคท้าย", () => {
  assert.equal(rangeText({ min: "18", max: "27", unit: "°C" }), "เกณฑ์ 18–27 °C");
  assert.equal(rangeText({ min: "20", max: "", unit: null }), "เกณฑ์ 20–—");
});

test("matchTemplateFilter / matchTemplateSearch", () => {
  const t = { code: "CL-SRV-M", name: "ตรวจเช็คเซิร์ฟเวอร์ประจำเดือน", cycle: "monthly", usage: 0, isActive: true, items: SRV };
  assert.equal(matchTemplateFilter(t, "all"), true);
  assert.equal(matchTemplateFilter(t, "monthly"), true);
  assert.equal(matchTemplateFilter(t, "yearly"), false);
  assert.equal(matchTemplateFilter(t, "agent"), true);
  assert.equal(matchTemplateFilter({ ...t, items: SRV.map((i) => ({ ...i, ruleKey: null })) }, "agent"), false);
  assert.equal(matchTemplateFilter(t, "unused"), true);
  assert.equal(matchTemplateFilter({ ...t, usage: 3 }, "unused"), false);
  assert.equal(matchTemplateFilter(t, "off"), false);
  assert.equal(matchTemplateSearch(t, "เซิร์ฟเวอร์", "  cl-srv "), true);
  assert.equal(matchTemplateSearch(t, "เซิร์ฟเวอร์", "เซิร์ฟ"), true);
  assert.equal(matchTemplateSearch(t, "เซิร์ฟเวอร์", "แท็บเล็ต"), false);
  assert.equal(matchTemplateSearch(t, "เซิร์ฟเวอร์", ""), true);
});

test("ruleShortLabel: กฎที่ไม่รู้จักคืนคีย์เดิม ไม่คืนค่าว่าง", () => {
  assert.equal(ruleShortLabel("os_patch_age"), "อายุแพตช์ของระบบ");
  assert.equal(ruleShortLabel("new_rule"), "new_rule");
});
