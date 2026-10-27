import { test } from "node:test";
import assert from "node:assert/strict";
import {
  barRange, daysLabel, endFor, firstGap, gapFill, hoursLabel, parseInfo, parseMeta, playCount, shortBranch,
  thRange, weekLabels, weekPos,
} from "./signage-view.pure";

test("weekLabels: สัปดาห์แรกและสัปดาห์ขึ้นเดือนใหม่มีชื่อเดือน", () => {
  const l = weekLabels(["2026-10-26", "2026-11-02", "2026-11-09"]);
  assert.deepEqual(l.map((x) => x.short), ["26 ต.ค.", "2 พ.ย.", "9"]);
  assert.deepEqual(l.map((x) => x.mo), [true, true, false]);
});

test("barRange: endsOn รวมวันนั้น · ไม่มีวันจบยาวถึงขอบ · นอกผังไม่แสดง", () => {
  assert.deepEqual(barRange("2026-10-26", "2026-11-01", "2026-10-26", 11), { a: 0, b: 1, openEnd: false, visible: true });
  const open = barRange("2026-11-02", null, "2026-10-26", 11);
  assert.equal(open.b, 11);
  assert.equal(open.openEnd, true);
  assert.equal(barRange("2026-09-01", "2026-10-20", "2026-10-26", 11).visible, false);
  assert.equal(weekPos("2026-10-29", "2026-10-26"), 3 / 7);
});

test("thRange: เดือนเดียวกัน / ข้ามเดือน / ไม่มีวันหมด", () => {
  assert.equal(thRange("2026-10-15", "2026-10-31"), "15 – 31 ต.ค. 69");
  assert.equal(thRange("2026-10-20", "2026-11-09"), "20 ต.ค. – 9 พ.ย. 69");
  assert.match(thRange("2026-11-03", null), /ไม่มีวันหมดอายุ/);
});

test("shortBranch + hoursLabel", () => {
  assert.equal(shortBranch("คลินิกสาขาโรจนะ"), "โรจนะ");
  assert.equal(shortBranch("คลินิกสาขาเดอะไนน์เซ็นเตอร์ติวานนท์"), "ติวานนท์");
  assert.equal(shortBranch("โรงพยาบาลซีเมดลีฟวิ่งแคร์"), "โรงพยาบาล");
  assert.equal(hoursLabel({ open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] }), "07:30–16:00 · จ.–ส.");
  assert.equal(daysLabel([0, 1, 2, 3, 4, 5, 6]), "ทุกวัน");
  assert.equal(daysLabel([1, 3, 5]), "จ. พ. ศ.");
});

test("endFor: 1 สัปดาห์ / 2 สัปดาห์ / สิ้นเดือน / ไม่มีวันหมด", () => {
  assert.equal(endFor("2026-10-27", "1w"), "2026-11-02");
  assert.equal(endFor("2026-10-27", "2w"), "2026-11-09");
  assert.equal(endFor("2026-02-10", "eom"), "2026-02-28");
  assert.equal(endFor("2026-10-27", "none"), null);
});

test("playCount: ข้ามจอแนวตั้งเมื่อไม่มีไฟล์แนวตั้ง · เว็บขึ้นทุกแนว", () => {
  const screens = [
    { id: 1, siteId: 10, orientation: "land" as const },
    { id: 2, siteId: 10, orientation: "port_right" as const },
    { id: 3, siteId: 20, orientation: "land" as const },
  ];
  const file = { kind: "file" as const, hasLand: true, hasPort: false, targetMode: "sites" as const, siteIds: [10], screenIds: [] };
  assert.deepEqual(playCount(file, screens), { total: 2, plays: 1, land: 1, port: 1, skipLand: 0, skipPort: 1 });
  assert.equal(playCount({ ...file, kind: "web", hasLand: false }, screens).plays, 2);
  assert.equal(playCount({ ...file, targetMode: "screens", screenIds: [3] }, screens).plays, 1);
});

test("gapFill + firstGap", () => {
  const ws = ["2026-10-26", "2026-11-02", "2026-11-09"];
  const branches = [{ id: 1, coverage: [1, 0, 1] }, { id: 2, coverage: [1, 1, 1] }];
  assert.deepEqual(gapFill(branches, [1, 2], "2026-10-27", "2026-11-05", ws), [1]);
  assert.deepEqual(gapFill(branches, [1, 2], "2026-10-27", "2026-10-30", ws), []);
  assert.equal(firstGap([1, 0, 1], 1), 1);
  assert.equal(firstGap([1, 1, 1], 0), -1);
});

test("parseMeta / parseInfo อ่าน JSON แบบระวัง", () => {
  assert.equal(parseMeta(null), null);
  assert.equal(parseMeta({ width: "x" }), null);
  assert.deepEqual(parseMeta({ width: 1920, height: 1080, bytes: 10, durationSec: null, mime: "image/png" }),
    { width: 1920, height: 1080, bytes: 10, durationSec: null, mime: "image/png" });
  assert.deepEqual(parseInfo("oops"), { appVersion: null, device: null, autoStart: null });
  assert.equal(parseInfo({ device: "TCL 43", appVersion: 5 }).device, "TCL 43");
});
