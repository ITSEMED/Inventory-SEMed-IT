import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCctvShareQuery, parseCctvShareQuery, type CctvShareState } from "./cctv-share";

const toParams = (q: string) => {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(q)) {
    const prev = out[k];
    out[k] = prev == null ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return out;
};

const STATE: CctvShareState = {
  mode: "disk",
  diskTb: 8,
  keep: 4,
  keepUnit: 7,
  hours: 18,
  groups: [
    { name: "ทางเดิน · ลานจอด~ชั้น 1", channels: 12, codec: "H.265", resolution: "4mp", fps: 25, kbps: 4096, manual: false },
    { name: "ห้องยา", channels: 4, codec: "H.265+", resolution: "8mp", fps: 20, kbps: 2500, manual: true },
  ],
};

test("ลิงก์ของชุดค่า: สร้างแล้วอ่านกลับได้ค่าเดิมครบ ทั้งชื่อกลุ่มที่มีอักขระคั่น", () => {
  assert.deepEqual(parseCctvShareQuery(toParams(buildCctvShareQuery(STATE))), STATE);
});

test("bitrate ค่าแนะนำไม่ถูกใส่ในลิงก์ — อ่านกลับแล้วคิดจากตารางใหม่", () => {
  const q = buildCctvShareQuery({ ...STATE, groups: [STATE.groups[0]] });
  assert.ok(!q.includes("4096"));
  assert.equal(parseCctvShareQuery(toParams(q)).groups?.[0].kbps, 4096);
});

test("กลุ่มเดียวในลิงก์ (ค่าเป็นข้อความ ไม่ใช่รายการ) ก็อ่านได้", () => {
  const back = parseCctvShareQuery({ g: "8~2~2mp~25~a~หน้าตึก" });
  assert.deepEqual(back.groups, [{ name: "หน้าตึก", channels: 8, codec: "H.265", resolution: "2mp", fps: 25, kbps: 2048, manual: false }]);
});

test("ค่าที่เกินช่วงหรืออ่านไม่ออกถูกทิ้งทีละช่อง กลุ่มที่เสียถูกข้าม", () => {
  const back = parseCctvShareQuery({ m: "zzz", disk: "-1", keep: "3", ku: "5", h: "30", g: ["0~2~4mp~25~a~ว่าง", "4~9~4mp~25~a~codec ผิด", "4~2~9mp~25~a~ความละเอียดผิด", "4~2~4mp~7~a~fps ผิด", "6~0~720p~10~a~ใช้ได้"] });
  assert.deepEqual(back, { keep: 3, groups: [{ name: "ใช้ได้", channels: 6, codec: "H.264", resolution: "720p", fps: 10, kbps: 768, manual: false }] });
});
