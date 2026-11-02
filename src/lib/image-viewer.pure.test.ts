import { test } from "node:test";
import assert from "node:assert/strict";
import { viewerImages, wrapIndex } from "./image-viewer.pure";

test("viewerImages: คัด PDF ไฟล์อื่น และไฟล์ที่ไม่มีลิงก์ออก", () => {
  const got = viewerImages([
    { url: "https://x/a.png", fileName: "a.png", contentType: "image/png" },
    { url: "https://x/b", fileName: "ใบเสนอราคา.pdf", contentType: "application/pdf" },
    { url: "https://x/c.docx", fileName: "c.docx", contentType: "application/msword" },
    { url: null, fileName: "d.png", contentType: "image/png" },
  ]);
  assert.deepEqual(got, [{ src: "https://x/a.png", name: "a.png" }]);
});

test("viewerImages: ไม่มี contentType ดูจากนามสกุล โดยไม่สนใจ query ของ signed URL", () => {
  const got = viewerImages(["https://x/a.jpg?token=1", "https://x/b.PDF?token=2", ""]);
  assert.deepEqual(got, [{ src: "https://x/a.jpg?token=1", name: null }]);
});

test("viewerImages: ไม่มี contentType แต่มีชื่อไฟล์ ใช้ชื่อไฟล์ตัดสิน", () => {
  assert.deepEqual(viewerImages([{ url: "https://x/1", fileName: "สัญญา.pdf" }]), []);
});

test("wrapIndex: วนรอบทั้งสองทิศ", () => {
  assert.equal(wrapIndex(3, 3), 0);
  assert.equal(wrapIndex(-1, 3), 2);
  assert.equal(wrapIndex(1, 3), 1);
  assert.equal(wrapIndex(0, 0), 0);
});
