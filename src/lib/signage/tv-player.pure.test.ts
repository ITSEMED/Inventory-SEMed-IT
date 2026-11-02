import test from "node:test";
import assert from "node:assert/strict";
import {
  backoffMs, cachePaths, canAutoStart, extraPlays, msUntilNextReload, nextBroadcastEdge, playlistSignature, recordFirstBeat, shouldReload, shouldRestartPlayback, thaiDayKey,
} from "./tv-player.pure";

test("extraPlays: รอบเพิ่มหลังรอบแรก · ไม่มีค่า/ผิด = 0 · เพดาน 10 รอบ", () => {
  assert.equal(extraPlays(undefined), 0);
  assert.equal(extraPlays(1), 0);
  assert.equal(extraPlays(3), 2);
  assert.equal(extraPlays(0), 0);
  assert.equal(extraPlays(2.5), 0);
  assert.equal(extraPlays(99), 9);
});

test("shouldReload: รีโหลดเมื่อเวลาสั่งใหม่ต่างจากที่จำไว้เท่านั้น", () => {
  assert.equal(shouldReload(null, null), false);
  assert.equal(shouldReload(undefined, "2026-10-27T10:00:00.000Z"), false);
  assert.equal(shouldReload("2026-10-27T10:00:00.000Z", null), true);
  assert.equal(shouldReload("2026-10-27T10:00:00.000Z", "2026-10-27T10:00:00.000Z"), false);
  assert.equal(shouldReload("2026-10-27T11:00:00.000Z", "2026-10-27T10:00:00.000Z"), true);
});

test("playlistSignature เปลี่ยนเมื่อจำนวนรอบเล่นซ้ำเปลี่ยน (manifest เก่าไม่มี repeat = 1)", () => {
  const base = { id: 1, kind: "video", path: "p/a.mp4", url: "u", durationSec: 30 };
  assert.equal(playlistSignature([base]), playlistSignature([{ ...base, repeat: 1 }]));
  assert.notEqual(playlistSignature([base]), playlistSignature([{ ...base, repeat: 2 }]));
});

test("playlistSignature เปลี่ยนเมื่อวิธีวาดไฟล์อีกแนว (fit) เปลี่ยน — ไม่มี fit = เหมือนเดิม", () => {
  const base = { id: 1, kind: "video", path: "p/a.mp4", url: "u", durationSec: 30 };
  assert.notEqual(playlistSignature([base]), playlistSignature([{ ...base, fit: "cw" }]));
  assert.notEqual(playlistSignature([{ ...base, fit: "cw" }]), playlistSignature([{ ...base, fit: "ccw" }]));
  assert.equal(playlistSignature([base]), "1:video:p/a.mp4:30:1:");
});

test("canAutoStart: ใช่เมื่อหน้าแรกของทีวี=ใช่ หรือสิทธิ์แสดงทับ=มี", () => {
  assert.equal(canAutoStart("หน้าแรกของทีวี=ใช่ · สิทธิ์แสดงทับ=ไม่มี"), true);
  assert.equal(canAutoStart("หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=มี"), true);
  assert.equal(canAutoStart("หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=ไม่มี"), false);
  assert.equal(canAutoStart(null), false);
  assert.equal(canAutoStart(undefined), false);
});

test("thaiDayKey: 17:30 UTC เป็นวันถัดไปในไทย", () => {
  assert.equal(thaiDayKey(new Date("2026-10-27T17:30:00Z")), "2026-10-28");
  assert.equal(thaiDayKey(new Date("2026-10-27T16:59:00Z")), "2026-10-27");
});

test("msUntilNextReload: ก่อน/หลังตี 3 เวลาไทย", () => {
  // 02:00 ไทย = 19:00 UTC ก่อนหน้า → อีก 1 ชม.
  assert.equal(msUntilNextReload(new Date("2026-10-26T19:00:00Z")), 3600_000);
  // 03:00 ไทยพอดี → รอบหน้าอีก 24 ชม.
  assert.equal(msUntilNextReload(new Date("2026-10-26T20:00:00Z")), 86400_000);
  // 10:00 ไทย → อีก 17 ชม.
  assert.equal(msUntilNextReload(new Date("2026-10-27T03:00:00Z")), 17 * 3600_000);
});

test("recordFirstBeat: เก็บ beat แรกของวัน และตัดเหลือ 3 วัน", () => {
  let log = recordFirstBeat(null, new Date("2026-10-24T01:00:00Z"));
  log = recordFirstBeat(log, new Date("2026-10-24T05:00:00Z"));
  assert.equal(log["2026-10-24"], "2026-10-24T01:00:00.000Z");
  log = recordFirstBeat(log, new Date("2026-10-25T01:00:00Z"));
  log = recordFirstBeat(log, new Date("2026-10-26T01:00:00Z"));
  log = recordFirstBeat(log, new Date("2026-10-27T01:00:00Z"));
  assert.deepEqual(Object.keys(log).sort(), ["2026-10-25", "2026-10-26", "2026-10-27"]);
});

test("playlistSignature ไม่ขึ้นกับ url เซ็นของไฟล์ แต่ขึ้นกับ url ของเว็บ", () => {
  const a = [{ id: 1, kind: "video", path: "p/a.mp4", url: "https://x/a?t=1", durationSec: null }];
  const b = [{ id: 1, kind: "video", path: "p/a.mp4", url: "https://x/a?t=2", durationSec: null }];
  assert.equal(playlistSignature(a), playlistSignature(b));
  const w1 = [{ id: 2, kind: "web", path: null, url: "https://a", durationSec: 10 }];
  const w2 = [{ id: 2, kind: "web", path: null, url: "https://b", durationSec: 10 }];
  assert.notEqual(playlistSignature(w1), playlistSignature(w2));
});

test("cachePaths: ไม่รวมเว็บ ไม่ซ้ำ", () => {
  assert.deepEqual(cachePaths([
    { kind: "video", path: "a" }, { kind: "image", path: "a" }, { kind: "web", path: null }, { kind: "image", path: "b" },
  ]), ["a", "b"]);
});

test("backoffMs: เพดาน 60 วินาที", () => {
  assert.equal(backoffMs(0), 5000);
  assert.equal(backoffMs(2), 20000);
  assert.equal(backoffMs(10), 60000);
});

import { pairExpired, reloadDecision, RELOAD_RETRY_MS } from "./tv-player.pure";

test("playlistSignature ไม่ขึ้นกับ url เซ็นของไฟล์ (bucket ใหม่ไม่ทำให้เริ่มเล่นใหม่)", () => {
  const a = [{ id: 1, kind: "video", path: "p/a.mp4", url: "https://x/a?token=1", durationSec: null }];
  const b = [{ id: 1, kind: "video", path: "p/a.mp4", url: "https://x/a?token=2", durationSec: null }];
  assert.equal(playlistSignature(a), playlistSignature(b));
});

test("pairExpired: นับจากเวลาที่ได้รับรหัส 10 นาที", () => {
  assert.equal(pairExpired(1000, 1000 + 599_999), false);
  assert.equal(pairExpired(1000, 1000 + 600_000), true);
});

test("reloadDecision: probe OK → รีโหลด, ไม่ OK → ลองใหม่ 10 นาที", () => {
  assert.deepEqual(reloadDecision(true), { reload: true, retryInMs: null });
  assert.deepEqual(reloadDecision(false), { reload: false, retryInMs: RELOAD_RETRY_MS });
});

test("cachePaths รวมรูปในสไลด์ข้อความ · playlistSignature เปลี่ยนเมื่อข้อความในสไลด์เปลี่ยน", () => {
  const t = { id: 3, kind: "text", path: null, url: "", durationSec: 15, assets: { "signage/media/a.png": "https://s/a" }, doc: { v: 1, text: "ก" } };
  assert.deepEqual(cachePaths([t, { kind: "image", path: "signage/media/b.jpg" }]), ["signage/media/a.png", "signage/media/b.jpg"]);
  assert.notEqual(playlistSignature([t]), playlistSignature([{ ...t, doc: { v: 1, text: "ข" } }]));
});

test("manifestSignature: ประกาศที่ตั้งเวลาไว้ล่วงหน้าไม่ทำให้เริ่มรายการใหม่ · ประกาศที่มีผลอยู่และเนื้อหาของมันนับ", async () => {
  const { manifestSignature } = await import("./tv-player.pure");
  const items = [{ id: 1, kind: "image", path: "a.jpg", url: "u", durationSec: 10 }];
  const content = { id: 9, kind: "text", path: null, url: "", durationSec: null, doc: { v: 1, t: "ก" } };
  const base = manifestSignature(items, null, null);
  assert.equal(manifestSignature(items, null, null), base);
  assert.notEqual(manifestSignature(items, "https://q", null), base);
  const active = { id: 5, content };
  assert.notEqual(manifestSignature(items, null, active), base);
  assert.notEqual(manifestSignature(items, null, { id: 5, content: { ...content, doc: { v: 1, t: "ข" } } }), manifestSignature(items, null, active));
});

test("tvSlideScale: ผืนสไลด์พอดีจอทีวี ทั้งจอนอนและจอตั้งที่หมุน", async () => {
  const { tvSlideScale } = await import("./tv-player.pure");
  assert.equal(tvSlideScale("land", 1920, 1080), 1);
  assert.equal(tvSlideScale("port_right", 1920, 1080), 1);
  assert.equal(tvSlideScale("land", 960, 540), 0.5);
});

test("tvSlideOffset: ผืนสไลด์อยู่กลางจอเมื่อสัดส่วนจอไม่ใช่ 16:9", async () => {
  const { tvSlideOffset } = await import("./tv-player.pure");
  assert.deepEqual(tvSlideOffset("land", 1920, 1080), { x: 0, y: 0 });
  const o = tvSlideOffset("land", 2400, 1080);
  assert.deepEqual(o, { x: 240, y: 0 });
});

import { afterSend, nextBatch } from "./tv-player.pure";
import type { Tally } from "./play-tally.pure";

const T1: Tally = { "2026-10-28|10|media|1": { plays: 2, sec: 20.4 } };

test("nextBatch: ไม่มีชุดรอส่ง → สร้างชุดใหม่จากยอดทั้งหมดแล้วล้างยอด", () => {
  const r = nextBatch(null, T1, () => "batch-0000000000001");
  assert.deepEqual(r.send, { batchId: "batch-0000000000001", rows: [{ day: "2026-10-28", hour: 10, kind: "media", ref: 1, plays: 2, sec: 20 }] });
  assert.deepEqual(r.pending, r.send);
  assert.deepEqual(r.tally, {});
});

test("nextBatch: มีชุดรอส่ง → ส่งชุดเดิม (batchId เดิม) ยอดใหม่ยังอยู่ในเครื่อง", () => {
  const pending = { batchId: "old-batch-00000001", rows: [{ day: "2026-10-28", hour: 9, kind: "idle" as const, ref: 0, plays: 0, sec: 60 }] };
  const r = nextBatch(pending, T1, () => "never-used-0000001");
  assert.equal(r.send, pending);
  assert.equal(r.pending, pending);
  assert.deepEqual(r.tally, T1);
});

test("nextBatch: ยอดว่าง (หรือมีแต่เศษวินาทีที่ปัดเป็นศูนย์) → ไม่ส่ง", () => {
  const r = nextBatch(null, { "2026-10-28|10|media|1": { plays: 0, sec: 0.3 } }, () => "x-000000000000001");
  assert.equal(r.send, null);
  assert.equal(r.pending, null);
});

test("afterSend: 204/400/422 = clear · 401 = drop-all · 429/5xx/เน็ตหลุด = keep", () => {
  assert.equal(afterSend(204), "clear");
  assert.equal(afterSend(400), "clear");
  assert.equal(afterSend(422), "clear");
  assert.equal(afterSend(401), "drop-all");
  assert.equal(afterSend(429), "keep");
  assert.equal(afterSend(500), "keep");
  assert.equal(afterSend(503), "keep");
  assert.equal(afterSend("network"), "keep");
});

import { segOnOpen } from "./tv-player.pure";

test("segOnOpen: แท็บซ่อนอยู่ → ไม่เปิดช่วงนับ จำไว้เปิดตอนกลับมา · แสดงอยู่ → เปิดช่วงทันที", () => {
  assert.deepEqual(segOnOpen(true, "media", 5, 1000), { seg: null, hiddenSeg: { kind: "media", ref: 5 } });
  assert.deepEqual(segOnOpen(false, "media", 5, 1000), { seg: { kind: "media", ref: 5, lastMs: 1000 }, hiddenSeg: null });
});

test("shouldRestartPlayback: ลายเซ็นเปลี่ยน = เริ่มใหม่ · จอว่างเริ่มใหม่เพื่อกลับจอพัก · ประกาศที่เล่นอยู่ไม่ถูกขัดเมื่อ manifest รีเฟรช", () => {
  assert.equal(shouldRestartPlayback("a", "b", 1, false), true);
  assert.equal(shouldRestartPlayback("a", "a", 1, false), false);
  assert.equal(shouldRestartPlayback("a", "a", 0, false), true);
  assert.equal(shouldRestartPlayback("a", "a", 0, true), false);
});

test("nextBroadcastEdge: เวลาเริ่ม/จบที่ใกล้ที่สุดหลังตอนนี้ · ไม่มี = null · ค่าเสียข้าม", () => {
  const t = (s: string) => new Date(s).toISOString();
  const now = Date.parse("2026-11-02T10:00:00+07:00");
  const list = [{ startsAt: t("2026-11-02T09:00:00+07:00"), endsAt: t("2026-11-02T10:05:00+07:00") }, { startsAt: t("2026-11-02T10:02:00+07:00"), endsAt: null }];
  assert.equal(nextBroadcastEdge(list, now), Date.parse("2026-11-02T10:02:00+07:00"));
  assert.equal(nextBroadcastEdge([{ startsAt: t("2026-11-02T09:00:00+07:00"), endsAt: null }], now), null);
  assert.equal(nextBroadcastEdge([], now), null);
  assert.equal(nextBroadcastEdge([{ startsAt: "เสีย", endsAt: null }], now), null);
});
