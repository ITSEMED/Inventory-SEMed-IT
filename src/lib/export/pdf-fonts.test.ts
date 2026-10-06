import { test } from "node:test";
import assert from "node:assert/strict";
import { decomposeSaraAm, splitCodeAtHyphens } from "./pdf-fonts";

const ZWNBSP = "\uFEFF";

test("เลขที่เอกสารตัดบรรทัดได้หลังขีด (คั่นด้วย ZWNBSP ไม่เติมขีดเพิ่ม)", () => {
  assert.deepEqual(splitCodeAtHyphens("RQ-20260929-0001"), ["RQ-", ZWNBSP, "20260929-", ZWNBSP, "0001"]);
});

test("รุ่นสินค้าคั่นด้วย / ตัดบรรทัดได้หลัง /", () => {
  assert.deepEqual(splitCodeAtHyphens("TTP244/Plus/244PRO"), ["TTP244/", ZWNBSP, "Plus/", ZWNBSP, "244PRO"]);
});

test("อีเมลตัดได้หลัง . และ @", () => {
  assert.deepEqual(splitCodeAtHyphens("a.b@semed.co.th"), ["a.", ZWNBSP, "b@", ZWNBSP, "semed.", ZWNBSP, "co.", ZWNBSP, "th"]);
});

test("ตัวเลขติดลบ/คำที่ไม่มีขีดระหว่างตัวอักษร ไม่ถูกซอย", () => {
  assert.deepEqual(splitCodeAtHyphens("-12"), ["-12"]);
  assert.deepEqual(splitCodeAtHyphens("(-12%)"), ["(-12%)"]);
  assert.deepEqual(splitCodeAtHyphens("65790"), ["65790"]);
  assert.deepEqual(splitCodeAtHyphens("abc-"), ["abc-"]);
  assert.deepEqual(splitCodeAtHyphens("31/10/2568"), ["31/10/2568"]); // วันที่ไม่หัก
  assert.deepEqual(splitCodeAtHyphens("1919094.5"), ["1919094.5"]); // ทศนิยมไม่หัก
});

test("react-pdf textkit ถูกแพตช์ให้ตัดบรรทัดไทยโดยไม่แทรกขีด (scripts/patch-react-pdf-textkit.mjs)", async () => {
  // ถ้าเทสต์นี้แดง: postinstall ไม่ได้รัน หรืออัปเกรด react-pdf แล้วสคริปต์หาบรรทัดไม่เจอ → PDF ทุกใบจะมี "-" ปลอมกลางคำไทย
  const { readFileSync } = await import("node:fs");
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const req = createRequire(import.meta.url);
  const file = path.join(path.dirname(req.resolve("@react-pdf/textkit/package.json")), "lib", "textkit.js");
  assert.ok(readFileSync(file, "utf8").includes("semed-thai-linebreak-patch v2"));
});

test("สระอำถูกแตกเป็นนิคหิต + สระอา (กันอักษรท้ายข้อความหายใน PDF)", () => {
  const NIKHAHIT = "\u0E4D", AA = "\u0E32", AM = "\u0E33", MAI_THO = "\u0E49", MAI_EK = "\u0E48";
  assert.equal(decomposeSaraAm(`ช${AM}รุด`), `ช${NIKHAHIT}${AA}รุด`);
  // วรรณยุกต์ต้องย้ายไปอยู่หลังนิคหิต ไม่งั้นวรรณยุกต์จะจมอยู่ใต้วงกลม
  assert.equal(decomposeSaraAm(`น${MAI_THO}${AM}`), `น${NIKHAHIT}${MAI_THO}${AA}`);
  assert.equal(decomposeSaraAm(`ป${MAI_EK}${AM}`), `ป${NIKHAHIT}${MAI_EK}${AA}`);
  // หลายตัวในข้อความเดียว และข้อความที่ไม่มีสระอำต้องไม่ถูกแตะ
  assert.equal(decomposeSaraAm(`ท${AM}ค${AM}`).includes(AM), false);
  assert.equal(decomposeSaraAm("ไม่มีอะไรต้องแก้ 2569-09-01"), "ไม่มีอะไรต้องแก้ 2569-09-01");
});

test("PDF จริง: ข้อความที่มีสระอำหลายตัวไม่เสียอักษรท้าย และ \"า\" ไม่ซ้ำขึ้นบรรทัดใหม่", async () => {
  // เรนเดอร์จริงในโปรเซสแยก (pdf-fonts.render-check.ts) — ถ้าเทสต์นี้แดงหลังอัปเกรด react-pdf/fontkit
  // แปลว่าวิธีนับตำแหน่งของ textkit เปลี่ยน ต้องตรวจ decomposeSaraAm ใหม่ (อย่าลบเทสต์)
  const { execFileSync } = await import("node:child_process");
  const path = await import("node:path");
  const text = "จอเก่า/ชำรุด ไม่ได้ใช้งานแล้ว ปลดระวางและย้ายเก็บห้องเซิร์ฟเวอร์ อาคาร 111 ตามคำสั่งผู้ใช้ 2569-09-01";
  const stdout = execFileSync(process.execPath, ["--import", "tsx", path.resolve("src/lib/export/pdf-fonts.render-check.ts"), text, "70", "110", "260"], { encoding: "utf8" });
  const results = JSON.parse(stdout.trim().split("\n").pop() ?? "[]") as { width: number; drawn: string }[];
  assert.equal(results.length, 3);
  const expectedAa = (decomposeSaraAm(text).match(/า/g) ?? []).length;
  for (const { width, drawn } of results) {
    assert.ok(drawn.endsWith("2569-09-01"), `กว้าง ${width}: อักษรท้ายหาย — ได้ "${drawn.slice(-12)}"`);
    assert.equal((drawn.match(/า/g) ?? []).length, expectedAa, `กว้าง ${width}: จำนวน "า" ไม่ตรง`);
  }
});
