import { test } from "node:test";
import assert from "node:assert/strict";
import { compressPageList, parsePageRange } from "./page-range.pure";
import { A4_PT, fitImageOnPage } from "./image-fit.pure";
import { guessTool } from "./guess.pure";
import { outputName, pageFileName } from "./file-name.pure";

test("ช่วงหน้า: ช่วง จุลภาค เว้นวรรค เรียงและตัดซ้ำ", () => {
  assert.deepEqual(parsePageRange("3-5,8", 12), { ok: true, pages: [3, 4, 5, 8] });
  assert.deepEqual(parsePageRange(" 8 , 1 - 2 ,2 ", 12), { ok: true, pages: [1, 2, 8] });
});

test("ช่วงหน้า: ข้อความผิดบอกสาเหตุและวิธีแก้", () => {
  assert.equal(parsePageRange("", 12).ok, false);
  assert.match(errorOf(parsePageRange("3-15", 12)), /มี 12 หน้า/);
  assert.match(errorOf(parsePageRange("5-3", 12)), /3-5/);
  assert.match(errorOf(parsePageRange("0", 12)), /เริ่มที่ 1/);
  assert.match(errorOf(parsePageRange("2;4", 12)), /อ่าน "2;4" ไม่ออก/);
});

test("ย่อรายการหน้ากลับเป็นข้อความช่วง", () => {
  assert.equal(compressPageList([1, 2, 3, 5, 8, 9]), "1-3,5,8-9");
  assert.equal(compressPageList([]), "");
});

test("วางรูปบน A4: ตามรูป = รูปแนวนอนได้กระดาษแนวนอน ย่อให้พอดีไม่ยืด อยู่กลางหน้า", () => {
  const r = fitImageOnPage({ imgW: 4000, imgH: 3000, orient: "auto", margin: "none", size: "a4" });
  assert.equal(r.pageW, A4_PT.h);
  assert.equal(r.pageH, A4_PT.w);
  assert.ok(Math.abs(r.w / r.h - 4 / 3) < 1e-9);
  assert.ok(r.w <= r.pageW + 1e-9 && r.h <= r.pageH + 1e-9);
  assert.ok(Math.abs(r.x - (r.pageW - r.w) / 2) < 1e-9 && Math.abs(r.y - (r.pageH - r.h) / 2) < 1e-9);
});

test("วางรูปบน A4: บังคับแนวตั้ง + ขอบ — รูปอยู่ในขอบ", () => {
  const r = fitImageOnPage({ imgW: 4000, imgH: 3000, orient: "port", margin: "m", size: "a4" });
  assert.equal(r.pageW, A4_PT.w);
  assert.ok(r.x >= 0 && r.w <= r.pageW - 2 * r.margin + 1e-9);
});

test("วางรูปบน A4: รูปเล็กขยายเต็มกรอบ (ไม่ลอยกลางหน้าขอบขาวเยอะ)", () => {
  const r = fitImageOnPage({ imgW: 200, imgH: 100, orient: "auto", margin: "none", size: "a4" });
  assert.ok(Math.abs(r.w - A4_PT.h) < 1e-9);
});

test("หน้าพอดีรูป: หน้าเท่ารูป + ขอบ ไม่มีพื้นที่ว่างเกิน", () => {
  const r = fitImageOnPage({ imgW: 1080, imgH: 2400, orient: "land", margin: "s" });
  assert.ok(Math.abs(r.pageW - (r.w + 36)) < 1e-9 && Math.abs(r.pageH - (r.h + 36)) < 1e-9);
  assert.equal(r.x, 18);
  assert.ok(r.h <= A4_PT.h - 36 + 1e-9);
  assert.ok(Math.abs(r.w / r.h - 1080 / 2400) < 1e-9);
});

test("หน้าพอดีรูป: รูปเล็กใช้ขนาดจริงที่ 96 dpi · รูปใหญ่ไม่เกิน A4 ตามแนวของรูป", () => {
  const small = fitImageOnPage({ imgW: 200, imgH: 100, orient: "auto", margin: "none" });
  assert.equal(small.w, 200 * 72 / 96);
  assert.equal(small.pageW, small.w);
  const big = fitImageOnPage({ imgW: 4000, imgH: 3000, orient: "auto", margin: "none" });
  assert.ok(big.pageW <= A4_PT.h + 1e-9 && big.pageH <= A4_PT.w + 1e-9);
});

test("เดาเครื่องมือจากไฟล์ที่วาง", () => {
  const pdf = (n: string) => ({ name: `${n}.pdf`, type: "application/pdf" });
  const img = (n: string) => ({ name: `${n}.jpg`, type: "image/jpeg" });
  assert.equal(guessTool([pdf("a"), pdf("b")]), "merge");
  assert.equal(guessTool([img("a"), img("b")]), "images");
  assert.equal(guessTool([pdf("a")]), "organize");
  assert.equal(guessTool([pdf("a"), img("b")]), null);
  assert.equal(guessTool([{ name: "x.docx", type: "" }]), null);
});

test("ชื่อไฟล์ผลลัพธ์: ตัดนามสกุลเดิม ตัดอักขระที่ใช้ในชื่อไฟล์ไม่ได้ และเลขหน้าเติมศูนย์ตามจำนวนหน้า", () => {
  assert.equal(outputName("ใบเสนอราคา/ร้าน:A?.pdf", "pdf"), "ใบเสนอราคา-ร้าน-A.pdf");
  assert.equal(outputName("   ", "zip"), "เอกสาร.zip");
  assert.equal(pageFileName("แคตตาล็อก", 3, 12, "pdf"), "แคตตาล็อก-p03.pdf");
  assert.equal(pageFileName("แคตตาล็อก", 7, 120, "jpg"), "แคตตาล็อก-p007.jpg");
});

function errorOf(r: ReturnType<typeof parsePageRange>): string {
  assert.equal(r.ok, false);
  return r.ok ? "" : r.error;
}
