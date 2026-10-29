import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type FileMeta, type MediaInputLike, isHHMM, isPosId, isSafeStoragePath, isThumbPath, oldPathsToDelete, validateFileMeta, validateHours, validateMediaInput,
} from "./signage-validate";
import { templateDoc } from "./slide-templates.pure";

const meta = (o: Partial<FileMeta> = {}): FileMeta => ({ width: 1920, height: 1080, bytes: 1000, durationSec: null, mime: "image/png", ...o });

test("validateFileMeta: แนวไม่ตรงช่อง", () => {
  assert.equal(validateFileMeta(meta(), "port"), "ไฟล์นี้เป็นแนวนอน (1920×1080) — ช่องนี้ใส่ได้เฉพาะแนวตั้ง");
  assert.equal(validateFileMeta(meta({ width: 1080, height: 1920 }), "land"), "ไฟล์นี้เป็นแนวตั้ง (1080×1920) — ช่องนี้ใส่ได้เฉพาะแนวนอน");
  assert.equal(validateFileMeta(meta(), "land"), null);
  assert.equal(validateFileMeta(meta({ width: 1080, height: 1920 }), "port"), null);
});

test("validateFileMeta: ไม่จำกัดความละเอียด / เกิน 50 MB / ชนิดไฟล์", () => {
  // คลิปไม่จำกัดความละเอียดแล้ว (ผู้ใช้สั่งปลด 2569-10-29) — เหลือเพดาน 50 MB
  assert.equal(validateFileMeta(meta({ width: 3840, height: 2160, mime: "video/mp4" }), "land"), null);
  assert.equal(validateFileMeta(meta({ width: 2160, height: 3840, mime: "video/mp4" }), "port"), null);
  // รูปภาพไม่จำกัดความละเอียด (2390×1792 เคยถูกปฏิเสธ)
  assert.equal(validateFileMeta(meta({ width: 2390, height: 1792 }), "land"), null);
  assert.equal(validateFileMeta(meta({ width: 3840, height: 2160, mime: "image/jpeg" }), "land"), null);
  assert.equal(validateFileMeta(meta({ width: 2160, height: 3840 }), "port"), null);
  assert.match(validateFileMeta(meta({ bytes: 52_428_801 }), "land")!, /เกิน 50 MB/);
  assert.equal(validateFileMeta(meta({ bytes: 52_428_800 }), "land"), null);
  assert.ok(validateFileMeta(meta({ mime: "image/gif" }), "land"));
});

const base = (o: Partial<MediaInputLike> = {}): MediaInputLike => ({
  name: "ประกาศ", kind: "file", landPath: "signage/media/a.png", landMeta: meta(), url: null, durationSec: null,
  startsOn: "2026-10-27", endsOn: null, targetMode: "all", siteIds: [], screenIds: [], ...o,
});

test("validateMediaInput: ผ่านเมื่อครบ", () => {
  assert.deepEqual(validateMediaInput(base()), {});
});

test("validateMediaInput: จำนวนรอบเล่นซ้ำ 1–10 (ไม่ส่ง = ผ่าน)", () => {
  assert.deepEqual(validateMediaInput(base({ repeatCount: 1 })), {});
  assert.deepEqual(validateMediaInput(base({ repeatCount: 10 })), {});
  for (const n of [0, 11, 2.5]) assert.equal(validateMediaInput(base({ repeatCount: n })).repeatCount, "จำนวนรอบต้องเป็น 1–10");
});

test("validateMediaInput: ไม่มีไฟล์และไม่ใช่ web", () => {
  assert.deepEqual(validateMediaInput(base({ landPath: undefined, landMeta: undefined })), { file: "ใส่ไฟล์อย่างน้อย 1 แนว" });
});

test("validateMediaInput: meta ผิดช่อง/ไม่มี meta", () => {
  assert.ok(validateMediaInput(base({ portPath: "signage/media/b.png", portMeta: meta() })).port);
  assert.ok(validateMediaInput(base({ landMeta: undefined })).land);
});

test("validateMediaInput: web ต้อง https", () => {
  const w = (url: string) => validateMediaInput(base({ kind: "web", landPath: undefined, landMeta: undefined, url }));
  assert.ok(w("http://x.com").url);
  assert.ok(w("").url);
  assert.deepEqual(w("https://x.com/q"), {});
});

test("validateMediaInput: ปลายทางและวันที่", () => {
  assert.ok(validateMediaInput(base({ targetMode: "sites" })).targets);
  assert.ok(validateMediaInput(base({ targetMode: "screens" })).targets);
  assert.deepEqual(validateMediaInput(base({ targetMode: "sites", siteIds: [1] })), {});
  assert.ok(validateMediaInput(base({ endsOn: "2026-10-01" })).endsOn);
  assert.ok(validateMediaInput(base({ startsOn: "2026-13-40" })).startsOn);
});

test("isSafeStoragePath / validateHours / isHHMM", () => {
  assert.ok(isSafeStoragePath("signage/media/a.png", "signage/media/"));
  assert.ok(!isSafeStoragePath("signage/media/../x.png", "signage/media/"));
  assert.ok(!isSafeStoragePath("signage\\media/a.png", "signage/media/"));
  assert.ok(!isSafeStoragePath("other/a.png", "signage/media/"));
  assert.ok(isHHMM("07:30") && !isHHMM("7:30") && !isHHMM("24:00"));
  assert.deepEqual(validateHours({ open: "07:30", close: "16:00", days: [1, 2] }), {});
  assert.ok(validateHours({ open: "16:00", close: "07:30", days: [1] }).close);
  assert.ok(validateHours({ open: "07:30", close: "16:00", days: [] }).days);
  assert.ok(validateHours({ open: "07:30", close: "16:00", days: [7] }).days);
});

test("oldPathsToDelete: ภาพย่อเก่าถูกลบเมื่อเปลี่ยน · เก็บไว้เมื่อยังใช้อยู่", () => {
  const o = { landPath: "a.mp4", portPath: null, thumbPath: "t1.jpg" };
  assert.deepEqual(oldPathsToDelete(o, { landPath: "b.mp4", portPath: null, thumbPath: "t2.jpg" }), ["a.mp4", "t1.jpg"]);
  assert.deepEqual(oldPathsToDelete(o, { landPath: "a.mp4", portPath: null, thumbPath: "t1.jpg" }), []);
  assert.deepEqual(oldPathsToDelete({ landPath: "a.mp4", portPath: null }, { landPath: "a.mp4", portPath: null }), []);
});

test("isThumbPath: เฉพาะ .jpg ใต้ prefix ไม่มี ..", () => {
  assert.equal(isThumbPath("signage/media/1-x.jpg", "signage/media/"), true);
  assert.equal(isThumbPath("signage/media/1-x.png", "signage/media/"), false);
  assert.equal(isThumbPath("signage/logos/1-x.jpg", "signage/media/"), false);
  assert.equal(isThumbPath("signage/media/../x.jpg", "signage/media/"), false);
});

test("oldPathsToDelete: สลับช่อง/ไฟล์เดียวกัน/แทนที่/เอาออก", () => {
  const n = (landPath: string | null, portPath: string | null) => ({ landPath, portPath });
  assert.deepEqual(oldPathsToDelete(n("A", null), n(null, "A")), []); // ย้ายช่อง
  assert.deepEqual(oldPathsToDelete(n("A", "B"), n("B", "A")), []); // สลับ
  assert.deepEqual(oldPathsToDelete(n("A", "B"), n("A", "C")), ["B"]); // แทนที่
  assert.deepEqual(oldPathsToDelete(n("A", "B"), n(null, null)), ["A", "B"]);
  assert.deepEqual(oldPathsToDelete(n("A", "A"), n("A", null)), []);
  assert.deepEqual(oldPathsToDelete(n("A", "A"), n(null, null)), ["A"]);
});

test("isPosId", () => {
  assert.ok(isPosId(1) && !isPosId(0) && !isPosId(-1) && !isPosId(1.5) && !isPosId("1") && !isPosId(NaN));
});

test("validateMediaInput: สื่อข้อความต้องมีเอกสารที่ถูกต้อง · ระยะเวลาว่าง = ค้างไว้", () => {
  const text = (o: Partial<MediaInputLike> = {}) => base({ kind: "text", landPath: null, landMeta: null, doc: templateDoc("notice"), durationSec: 15, ...o });
  assert.deepEqual(validateMediaInput(text()), {});
  assert.ok(validateMediaInput(text({ doc: undefined })).doc);
  assert.ok(validateMediaInput(text({ doc: { v: 9 } })).doc);
  const bad = templateDoc("notice");
  (bad.layers[1] as { color: string }).color = "red";
  assert.ok(validateMediaInput(text({ doc: bad })).doc);
  assert.deepEqual(validateMediaInput(text({ durationSec: null })), {});
  assert.ok(validateMediaInput(text({ durationSec: 0 })).durationSec);
});

test("oldPathsToDelete: รูปในสไลด์ที่เอาออกถูกลบ · ที่ยังใช้อยู่เก็บไว้", () => {
  const o = { landPath: null, portPath: null, docPaths: ["signage/media/a.png", "signage/media/b.png"] };
  assert.deepEqual(oldPathsToDelete(o, { landPath: null, portPath: null, docPaths: ["signage/media/b.png"] }), ["signage/media/a.png"]);
});
