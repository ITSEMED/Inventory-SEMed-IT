import { test } from "node:test";
import assert from "node:assert/strict";
import { type BroadcastInputLike, activeBroadcast, broadcastTargetsScreen, broadcastWindow, broadcastsForManifest, validateBroadcastInput } from "./broadcast.pure";
import { templateDoc } from "./slide-templates.pure";

const H = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] };
const at = (iso: string) => Date.parse(iso);
const b = (id: number, startsAt: string, endsAt: string | null) => ({ id, startsAt, endsAt });

test("activeBroadcast: ยังไม่ถึงเวลา / ระหว่างช่วง / หมดเวลาแล้ว / จนกว่าจะกดปิด / ซ้อนกันใช้อันที่เริ่มทีหลัง", () => {
  const now = at("2026-10-28T03:00:00Z");
  assert.equal(activeBroadcast([b(1, "2026-10-28T04:00:00Z", null)], now), null);
  assert.equal(activeBroadcast([b(1, "2026-10-28T02:00:00Z", "2026-10-28T05:00:00Z")], now)?.id, 1);
  assert.equal(activeBroadcast([b(1, "2026-10-28T01:00:00Z", "2026-10-28T02:59:00Z")], now), null);
  assert.equal(activeBroadcast([b(1, "2026-10-27T03:00:00Z", null)], now)?.id, 1);
  assert.equal(activeBroadcast([b(1, "2026-10-28T01:00:00Z", null), b(2, "2026-10-28T02:00:00Z", null)], now)?.id, 2);
  assert.equal(activeBroadcast([b(2, "2026-10-28T02:00:00Z", null), b(1, "2026-10-28T01:00:00Z", null)], now)?.id, 2);
});

test("broadcastTargetsScreen: ทุกจอ / สาขา / จอ", () => {
  const scr = { id: 7, siteId: 3 };
  assert.equal(broadcastTargetsScreen({ targetMode: "all", siteIds: [], screenIds: [] }, scr), true);
  assert.equal(broadcastTargetsScreen({ targetMode: "sites", siteIds: [3], screenIds: [] }, scr), true);
  assert.equal(broadcastTargetsScreen({ targetMode: "sites", siteIds: [4], screenIds: [] }, scr), false);
  assert.equal(broadcastTargetsScreen({ targetMode: "screens", siteIds: [], screenIds: [7] }, scr), true);
});

test("broadcastWindow: 30 นาที / ถึงสิ้นเวลาทำการ / เลยเวลาปิดแล้ว = เที่ยงคืน / จนกดปิด / ตั้งเอง", () => {
  const now = new Date("2026-10-28T03:00:00Z"); // 10:00 เวลาไทย
  assert.equal(broadcastWindow("now30", now, H).endsAt!.toISOString(), "2026-10-28T03:30:00.000Z");
  assert.equal(broadcastWindow("eod", now, H).endsAt!.toISOString(), "2026-10-28T09:00:00.000Z");
  const late = new Date("2026-10-28T11:00:00Z"); // 18:00 ไทย
  assert.equal(broadcastWindow("eod", late, H).endsAt!.toISOString(), "2026-10-28T17:00:00.000Z");
  assert.equal(broadcastWindow("manual", now, H).endsAt, null);
  assert.equal(broadcastWindow("now30", now, H).startsAt.getTime(), now.getTime());
  const c = broadcastWindow("custom", now, H, { startsAt: "2026-10-29T01:00:00.000Z", endsAt: "2026-10-29T02:00:00.000Z" });
  assert.equal(c.startsAt.toISOString(), "2026-10-29T01:00:00.000Z");
});

const base = (o: Partial<BroadcastInputLike> = {}): BroadcastInputLike => ({
  title: "ไฟดับ", doc: templateDoc("urgent"), mediaId: null, targetMode: "all", siteIds: [], screenIds: [], when: "now30", ...o,
});
const NOW = at("2026-10-28T03:00:00Z");

test("validateBroadcastInput: ผ่านเมื่อครบ · ต้องมีเนื้อหาอย่างเดียว · ปลายทาง · ชื่อ", () => {
  assert.deepEqual(validateBroadcastInput(base(), NOW), {});
  assert.deepEqual(validateBroadcastInput(base({ doc: null, mediaId: 5 }), NOW), {});
  assert.ok(validateBroadcastInput(base({ mediaId: 5 }), NOW).content);
  assert.ok(validateBroadcastInput(base({ doc: null }), NOW).content);
  assert.ok(validateBroadcastInput(base({ doc: { v: 1 } }), NOW).content);
  assert.ok(validateBroadcastInput(base({ targetMode: "sites" }), NOW).targets);
  assert.ok(validateBroadcastInput(base({ title: "  " }), NOW).title);
  assert.ok(validateBroadcastInput(base({ when: "x" as never }), NOW).when);
});

test("validateBroadcastInput: ตั้งเวลาเอง — สิ้นสุดหลังเริ่ม · ไม่จบในอดีต · ไม่เกิน 30 วัน", () => {
  const c = (s: string, e: string) => validateBroadcastInput(base({ when: "custom", startsAt: s, endsAt: e }), NOW);
  assert.deepEqual(c("2026-10-28T04:00:00.000Z", "2026-10-28T05:00:00.000Z"), {});
  assert.ok(c("2026-10-28T05:00:00.000Z", "2026-10-28T04:00:00.000Z").endsAt);
  assert.ok(c("2026-10-27T01:00:00.000Z", "2026-10-27T02:00:00.000Z").endsAt);
  assert.ok(c("2026-10-28T04:00:00.000Z", "2026-12-01T04:00:00.000Z").endsAt);
  assert.ok(c("2026-12-28T04:00:00.000Z", "2026-12-28T05:00:00.000Z").startsAt);
  assert.ok(c("bad", "2026-10-28T05:00:00.000Z").startsAt);
});

test("broadcastsForManifest: ทิ้งที่ปิดแล้ว/หมดเวลา/ไม่ใช่ปลายทาง/เริ่มเกิน 26 ชม. · คงประกาศจนกดปิด · เรียงตามเวลาเริ่ม", () => {
  const now = at("2026-10-28T03:00:00Z");
  const row = (id: number, o: Record<string, unknown>) => ({
    id, targetMode: "all" as const, siteIds: [] as number[], screenIds: [] as number[],
    startsAt: new Date("2026-10-28T02:00:00Z"), endsAt: null as Date | null, endedAt: null as Date | null, ...o,
  });
  const rows = [
    row(1, { endedAt: new Date("2026-10-28T02:30:00Z") }),
    row(2, { endsAt: new Date("2026-10-28T02:59:00Z") }),
    row(3, { targetMode: "screens", screenIds: [99] }),
    row(4, { startsAt: new Date("2026-10-29T06:00:00Z") }),
    row(5, { startsAt: new Date("2026-10-28T05:00:00Z"), endsAt: new Date("2026-10-28T06:00:00Z") }),
    row(6, { startsAt: new Date("2026-10-20T00:00:00Z") }),
  ];
  assert.deepEqual(broadcastsForManifest(rows, { id: 7, siteId: 3 }, now).map((r) => r.id), [6, 5]);
});

test("ตั้งวันเวลาเอง แต่เว้นเวลาสิ้นสุด = จนกว่าจะกดปิด", () => {
  assert.deepEqual(validateBroadcastInput(base({ when: "custom", startsAt: "2026-10-29T01:00:00.000Z", endsAt: null }), NOW), {});
  const w = broadcastWindow("custom", new Date(NOW), H, { startsAt: "2026-10-29T01:00:00.000Z", endsAt: null });
  assert.equal(w.endsAt, null);
});

test("broadcastOrientationGap: สื่อไฟล์แนวเดียวกับจอแนวตรงข้ามในปลายทาง", async () => {
  const { broadcastOrientationGap } = await import("./broadcast.pure");
  const screens = [{ orientation: "land" as const }, { orientation: "port_right" as const }];
  assert.equal(broadcastOrientationGap({ kind: "file", hasLand: true, hasPort: false }, screens), 1);
  assert.equal(broadcastOrientationGap({ kind: "file", hasLand: true, hasPort: true }, screens), 0);
  assert.equal(broadcastOrientationGap({ kind: "web", hasLand: false, hasPort: false }, screens), 0);
});
