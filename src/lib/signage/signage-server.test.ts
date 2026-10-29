import { templateDoc } from "./slide-templates.pure";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateScreenToken, hashScreenToken, resolveHours, signDocAssets, toManifestItemBase, toMediaLite,
} from "./signage-server.pure";

test("hashScreenToken = sha256 hex", () => {
  assert.equal(hashScreenToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("generateScreenToken ขึ้นต้น tv_ ยาว > 40 และไม่ซ้ำ", () => {
  const a = generateScreenToken();
  assert.ok(a.startsWith("tv_") && a.length > 40);
  assert.notEqual(a, generateScreenToken());
});

test("resolveHours: override > site > default", () => {
  const site = { open: "08:00", close: "17:00", days: [0, 1] };
  assert.deepEqual(resolveHours({ open: "09:00", close: "10:00", days: [2] }, site), { open: "09:00", close: "10:00", days: [2] });
  assert.deepEqual(resolveHours(null, site), { open: "08:00", close: "17:00", days: [0, 1] });
  assert.deepEqual(resolveHours(null, null), { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(resolveHours({ bad: 1 }, null).open, "07:30");
});

test("toMediaLite: web เล่นได้ทั้งสองแนว, ไฟล์ดู path, วันที่เป็น yyyy-mm-dd", () => {
  const base = {
    id: 1, startsOn: new Date("2026-10-15T00:00:00Z"), endsOn: null, targetMode: "sites", sortOrder: 2,
    targets: [{ siteId: 3, screenId: null }, { siteId: null, screenId: 9 }],
  };
  const f = toMediaLite({ ...base, kind: "file", landPath: "a", portPath: null });
  assert.deepEqual([f.kind, f.hasLand, f.hasPort, f.startsOn, f.endsOn, f.siteIds, f.screenIds], ["file", true, false, "2026-10-15", null, [3], [9]]);
  const w = toMediaLite({ ...base, kind: "web", landPath: null, portPath: null, endsOn: new Date("2026-10-31T00:00:00Z") });
  assert.deepEqual([w.hasLand, w.hasPort, w.endsOn], [true, true, "2026-10-31"]);
});

test("toManifestItemBase: เลือก path ตามแนวภาพ + kind จาก mime", () => {
  const m = {
    id: 5, name: "x", kind: "file", url: null, durationSec: 10, repeatCount: 3, schedule: null as unknown,
    landPath: "l.mp4", portPath: "p.jpg", landMeta: { mime: "video/mp4" }, portMeta: { mime: "image/jpeg" },
  };
  assert.deepEqual(toManifestItemBase(m, "land"), { id: 5, kind: "video", path: "l.mp4", webUrl: null, durationSec: 10, name: "x", repeat: 3, schedule: null });
  const sched = [{ days: [1, 2], from: "10:00", to: "11:00" }];
  assert.deepEqual(toManifestItemBase({ ...m, schedule: sched }, "land").schedule, sched);
  assert.equal(toManifestItemBase(m, "port_left").path, "p.jpg");
  assert.equal(toManifestItemBase(m, "port_right").kind, "image");
  const w = toManifestItemBase({ ...m, kind: "web", url: "https://e.com" }, "land");
  assert.deepEqual([w.kind, w.path, w.webUrl], ["web", null, "https://e.com"]);
});

test("toManifestItemBase: รอบเล่นซ้ำใช้เฉพาะคลิป — รูป/เว็บเป็น 1 เสมอ", () => {
  const m = {
    id: 5, name: "x", kind: "file", url: null, durationSec: 10, repeatCount: 3, schedule: null,
    landPath: "l.mp4", portPath: "p.jpg", landMeta: { mime: "video/mp4" }, portMeta: { mime: "image/jpeg" },
  };
  assert.equal(toManifestItemBase(m, "port_left").repeat, 1);
  assert.equal(toManifestItemBase({ ...m, kind: "web", url: "https://e.com" }, "land").repeat, 1);
  assert.equal(toManifestItemBase({ ...m, repeatCount: 0 }, "land").repeat, 1);
});

import { interpretSignResult, computeManifestEtag, etagBucket, missingSignedPaths, ETAG_BUCKET_MS } from "./signage-server.pure";

test("etagBucket: นิ่งในช่วง 30 นาที เปลี่ยนเมื่อข้ามขอบ", () => {
  const t = 10 * ETAG_BUCKET_MS;
  assert.equal(etagBucket(t), etagBucket(t + ETAG_BUCKET_MS - 1));
  assert.notEqual(etagBucket(t), etagBucket(t + ETAG_BUCKET_MS));
});

test("computeManifestEtag: เหมือนเดิมใน bucket เดียว, เปลี่ยนเมื่อ bucket/รายการ/เนื้อหาเปลี่ยน", () => {
  const a = computeManifestEtag({ x: 1 }, [1, 2], 5);
  assert.equal(a, computeManifestEtag({ x: 1 }, [1, 2], 5));
  assert.notEqual(a, computeManifestEtag({ x: 1 }, [1, 2], 6));
  assert.notEqual(a, computeManifestEtag({ x: 1 }, [1], 5));
  assert.notEqual(a, computeManifestEtag({ x: 2 }, [1, 2], 5));
});

test("missingSignedPaths: ไฟล์ที่เซ็นไม่ได้ต้องถูกรายงาน เว็บไม่ต้องเซ็น", () => {
  const items = [{ kind: "video", path: "a" }, { kind: "image", path: "b" }, { kind: "web", path: null }];
  assert.deepEqual(missingSignedPaths(items, { a: "u", b: "u" }), []);
  assert.deepEqual(missingSignedPaths(items, { a: "u" }), ["b"]);
  assert.deepEqual(missingSignedPaths(items, { a: "u", b: "u" }, "logo"), ["logo"]);
  assert.deepEqual(missingSignedPaths([{ kind: "image", path: null }], {}), ["(ไม่มี path)"]);
});

test("interpretSignResult: batch ล้ม (error/null/จำนวนไม่ครบ) -> batchOk=false", () => {
  assert.equal(interpretSignResult(["a"], null).batchOk, false);
  assert.equal(interpretSignResult(["a"], { data: null }).batchOk, false);
  assert.equal(interpretSignResult(["a"], { data: [], error: null }).batchOk, false);
  assert.equal(interpretSignResult(["a"], { data: [{ path: "a", signedUrl: "u" }], error: new Error("x") }).batchOk, false);
});

test("interpretSignResult: ไฟล์เดียวหาย (signedUrl null) -> batchOk, ตัดเฉพาะตัวนั้น, ETag เปลี่ยนตาม id ที่เหลือ", () => {
  const r = interpretSignResult(["a", "b"], { data: [{ path: "a", signedUrl: "u" }, { path: "b", signedUrl: null }] });
  assert.equal(r.batchOk, true);
  assert.deepEqual(r.urls, { a: "u" });
  assert.deepEqual(missingSignedPaths([{ kind: "video", path: "a" }, { kind: "image", path: "b" }], r.urls), ["b"]);
  assert.notEqual(computeManifestEtag({}, [1, 2], 1), computeManifestEtag({}, [1], 1));
});

test("toMediaLite/toManifestItemBase: สื่อข้อความขึ้นได้ทุกแนว ไม่มี path ส่งเอกสารไปด้วย", () => {
  const doc = templateDoc("notice");
  const row = { id: 9, kind: "text", landPath: null, portPath: null, startsOn: new Date("2026-10-01T00:00:00Z"), endsOn: null, targetMode: "all", sortOrder: 0, targets: [] };
  const lite = toMediaLite(row);
  assert.equal(lite.kind, "text");
  assert.equal(lite.hasLand && lite.hasPort, true);
  const it = toManifestItemBase({ id: 9, name: "t", kind: "text", url: null, durationSec: 15, repeatCount: 1, schedule: null, landPath: null, portPath: null, landMeta: null, portMeta: null, doc }, "port_right");
  assert.equal(it.kind, "text");
  assert.equal(it.path, null);
  assert.deepEqual(it.doc, doc);
});

test("signDocAssets: ชั้นรูปที่เซ็นไม่ได้ถูกตัด ชั้นข้อความคงอยู่ · พื้นหลังรูปหายเป็นสีดำ", () => {
  const doc = templateDoc("guest");
  const imgs = doc.layers.filter((l) => l.type === "image");
  (imgs[1] as { src: unknown }).src = { path: "signage/media/cust.png" };
  doc.bg = { kind: "img", path: "signage/media/bg.jpg" };
  const ok = signDocAssets(doc, { "signage/media/cust.png": "https://s/cust", "signage/media/bg.jpg": "https://s/bg" });
  assert.deepEqual(ok.assets, { "signage/media/cust.png": "https://s/cust", "signage/media/bg.jpg": "https://s/bg" });
  assert.equal(ok.doc.layers.length, doc.layers.length);
  const miss = signDocAssets(doc, {});
  assert.deepEqual(miss.assets, {});
  assert.equal(miss.doc.layers.length, doc.layers.length - 1);
  assert.equal(miss.doc.layers.filter((l) => l.type === "text").length, doc.layers.filter((l) => l.type === "text").length);
  assert.deepEqual(miss.doc.bg, { kind: "solid", c1: "#000000" });
});

test("toManifestItemBase: เอกสารที่เก็บไว้แต่ไม่ผ่านการตรวจแล้ว = ไม่ส่งเอกสาร (หน้าเล่นข้ามชิ้นนี้)", () => {
  const bad = { ...templateDoc("notice"), tpl: "gone" };
  const it = toManifestItemBase({ id: 9, name: "t", kind: "text", url: null, durationSec: 15, repeatCount: 1, schedule: null, landPath: null, portPath: null, landMeta: null, portMeta: null, doc: bad }, "land");
  assert.equal(it.doc, null);
});

test("letterbox: ไฟล์แนวเดียวขึ้นจออีกแนวด้วยไฟล์เดิม (ทีวีวาดขอบดำเอง) · ไม่ตั้ง = ข้ามจอนั้นเหมือนเดิม", () => {
  const m = {
    id: 7, name: "h", kind: "file", url: null, durationSec: 30, repeatCount: 1, schedule: null,
    landPath: null, portPath: "p.mp4", landMeta: null, portMeta: { mime: "video/mp4" },
  };
  assert.equal(toManifestItemBase(m, "land").path, null);
  const lb = toManifestItemBase({ ...m, letterbox: true }, "land");
  assert.deepEqual([lb.path, lb.kind], ["p.mp4", "video"]);
  assert.equal(toManifestItemBase({ ...m, letterbox: true }, "port_right").path, "p.mp4");
  const base = { id: 7, kind: "file", startsOn: new Date("2026-10-15T00:00:00Z"), endsOn: null, targetMode: "all", sortOrder: 1, targets: [] };
  const off = toMediaLite({ ...base, landPath: null, portPath: "p.mp4" });
  const on = toMediaLite({ ...base, landPath: null, portPath: "p.mp4", letterbox: true });
  assert.deepEqual([off.hasLand, off.hasPort, on.hasLand, on.hasPort], [false, true, true, true]);
  // ไม่มีไฟล์เลย letterbox ก็ไม่ช่วย
  assert.deepEqual([toMediaLite({ ...base, landPath: null, portPath: null, letterbox: true }).hasLand], [false]);
});

test("crossFit: วิธีวาดไฟล์อีกแนว ส่งไปหน้าเล่นเฉพาะตอนใช้ไฟล์อีกแนวจริง · contain/ค่าแปลก = ไม่ส่ง (ขอบดำแบบเดิม)", () => {
  const m = {
    id: 7, name: "h", kind: "file", url: null, durationSec: 30, repeatCount: 1, schedule: null,
    landPath: null, portPath: "p.mp4", landMeta: null, portMeta: { mime: "video/mp4" }, letterbox: true,
  };
  assert.equal(toManifestItemBase({ ...m, crossFit: "cw" }, "land").fit, "cw");
  assert.equal(toManifestItemBase({ ...m, crossFit: "ccw" }, "land").fit, "ccw");
  assert.equal(toManifestItemBase({ ...m, crossFit: "cover" }, "land").fit, "cover");
  assert.equal("fit" in toManifestItemBase({ ...m, crossFit: "contain" }, "land"), false);
  assert.equal("fit" in toManifestItemBase({ ...m, crossFit: "bogus" }, "land"), false);
  // จอแนวเดียวกับไฟล์ = เล่นไฟล์ตัวเองตรงๆ ไม่ต้องหมุน
  assert.equal("fit" in toManifestItemBase({ ...m, crossFit: "cw" }, "port_right"), false);
  // ปิด letterbox = ไม่ใช้ไฟล์อีกแนวเลย
  assert.equal("fit" in toManifestItemBase({ ...m, letterbox: false, crossFit: "cw" }, "land"), false);
});
