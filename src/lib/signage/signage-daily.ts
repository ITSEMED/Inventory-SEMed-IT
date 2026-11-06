import "server-only";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { purgeMedia } from "@/lib/storage-cleanup";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { thTodayDate, todayISOInThailand } from "@/lib/utils";
import { describeMediaForHistory, loadHistoryScreens } from "./signage-history";
import { resolveHours } from "./signage-server.pure";
import { boxDecision, orphanPaths } from "./signage-daily.pure";
import { docPaths, parseSlideDoc } from "./slide-doc.pure";
import { playStatCutoff } from "./play-tally.pure";
import { PLAY_BATCH_KEEP_DAYS } from "./play-batch.pure";
import { Prisma } from "@prisma/client";

/** เก็บรูปในสไลด์ของประกาศด่วนไว้กี่วันหลังประกาศจบ (ไว้ดูย้อนหลัง/ประกาศซ้ำ) */
const BROADCAST_KEEP_DAYS = 30;

/** ไฟล์กำพร้าต้องเก่ากว่านี้ถึงลบ — กันลบไฟล์ที่เพิ่งอัปโหลดแล้วยังไม่กดบันทึกสื่อ */
const ORPHAN_MIN_AGE_MS = 24 * 3600_000;
/** เพดานการลบไฟล์กำพร้าต่อรอบ — เกินนี้รอรอบพรุ่งนี้ */
const ORPHAN_MAX_PER_RUN = 200;
const ORPHAN_PREFIXES = ["signage/media/", "signage/logos/"];

export type SignageDailyResult = {
  expired: number; filesDeleted: number; pairingsPurged: number; boxFlagged: number; boxCleared: number; orphansDeleted: number;
  playStatsPurged: number; playBatchesPurged: number;
};

/** list ไฟล์ใต้ prefix ชั้นเดียว (signage/media/, signage/logos/ เป็นโฟลเดอร์แบนราบ) พร้อม paginate */
async function listFlat(prefix: string): Promise<{ name: string; createdAtMs: number | null }[]> {
  const admin = createAdminClient();
  const out: { name: string; createdAtMs: number | null }[] = [];
  for (let offset = 0; ; ) {
    const { data, error } = await admin.storage.from(MEDIA_BUCKET).list(prefix.replace(/\/$/, ""), { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error || !data || data.length === 0) break;
    for (const f of data) {
      if (!f.metadata) continue; // โฟลเดอร์ย่อย/placeholder
      const t = f.created_at ? Date.parse(f.created_at) : NaN;
      out.push({ name: `${prefix}${f.name}`, createdAtMs: Number.isFinite(t) ? t : null });
    }
    if (data.length < 1000) break;
    offset += data.length;
  }
  return out;
}

/**
 * งานรายวันของจอประชาสัมพันธ์ (เกาะ cron notify — ห้ามเพิ่ม cron ตัวที่ 3)
 *
 * 1) สื่อที่ endsOn < วันนี้(ไทย): เขียนประวัติ → ลบแถวถาวร → ลบไฟล์ใน Storage (ไม่ผ่านถังขยะ)
 *    กันประวัติซ้ำกับ stopMedia: stopMedia เขียนแถวประวัติที่ (name, kind, startsOn, endsOn) ตรงกับสื่อเป๊ะ
 *    จึงข้ามการเขียนประวัติเมื่อมีแถวที่ 4 ค่านี้ตรงกันอยู่แล้ว (รันซ้ำก็ไม่ซ้ำ)
 * 2) ลบรหัสผูกจอที่หมดอายุเกิน 1 วัน
 * 3) ป้าย needsBox: ตั้ง/ล้างตาม lastInfo (ตรรกะ signage-daily.pure.ts)
 * 4) กวาดไฟล์กำพร้าใน signage/media/ และ signage/logos/ ที่เก่ากว่า 24 ชม. และไม่มีสื่อ (รวมที่อยู่ถังขยะ) หรือโลโก้สาขาอ้างอยู่
 *    รูปในสไลด์ของประกาศด่วนนับเป็น "ใช้อยู่" จนประกาศจบเกิน 30 วัน — แล้วข้อ 5 ลบรูปและล้างเอกสาร (เหลือหัวข้อไว้ดูย้อนหลัง)
 */
export async function runSignageDaily(now: Date): Promise<SignageDailyResult> {
  const result: SignageDailyResult = {
    expired: 0, filesDeleted: 0, pairingsPurged: 0, boxFlagged: 0, boxCleared: 0, orphansDeleted: 0, playStatsPurged: 0, playBatchesPurged: 0,
  };

  // ── 1) สื่อหมดอายุ ──
  const today = thTodayDate(now);
  const expiring = await prisma.signageMedia.findMany({ where: { deletedAt: null, endsOn: { lt: today } }, include: { targets: true } });
  if (expiring.length > 0) {
    const screens = await loadHistoryScreens();
    for (const m of expiring) {
      // แถวเสียแถวเดียวต้องไม่ทำให้ข้ามรหัสผูกจอ/needsBox/ไฟล์กำพร้า — แถวที่พลาดจะถูกลองใหม่พรุ่งนี้
      try {
        const hasHistory = await prisma.signageHistory.findFirst({
          where: { name: m.name, kind: m.kind, startsOn: m.startsOn, endsOn: m.endsOn }, select: { id: true },
        });
        // ลบแถวถาวร ไม่ soft delete (2569-11-06 — ผู้ใช้สั่งให้สื่อที่ลบไม่ผ่านถังขยะ) · ประวัติเก็บไว้ใน signage_history แล้ว
        const ops = [prisma.signageMedia.delete({ where: { id: m.id } })];
        if (!hasHistory) {
          const { targetsLabel, screenCount } = await describeMediaForHistory(m, screens);
          await prisma.$transaction([
            ...ops,
            prisma.signageHistory.create({ data: { name: m.name, kind: m.kind, startsOn: m.startsOn, endsOn: m.endsOn, targetsLabel, screenCount } }),
          ]);
        } else {
          await prisma.$transaction(ops);
        }
        result.expired++;
        // ลบไฟล์หลัง DB สำเร็จ (ลบไฟล์พลาด = กลายเป็นไฟล์กำพร้า ข้อ 4 เก็บให้ทีหลัง)
        result.filesDeleted += await purgeMedia([m.landPath, m.portPath, m.thumbPath, ...docPaths(parseSlideDoc(m.doc))]);
      } catch (e) {
        console.error(`signage daily: expire media ${m.id} failed:`, (e as Error).message);
      }
    }
  }

  // ── 2) รหัสผูกจอหมดอายุ ──
  result.pairingsPurged = (await prisma.signagePairing.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } } })).count;

  // ── 3) ป้ายควรใช้กล่อง Android ──
  const [screenRows, configs, bh] = await Promise.all([
    prisma.signageScreen.findMany({ where: { deletedAt: null }, select: { id: true, siteId: true, needsBox: true, hoursOverride: true, lastInfo: true } }),
    prisma.signageSiteConfig.findMany(),
    loadBusinessHours(),
  ]);
  const cfgBySite = new Map(configs.map((c) => [c.siteId, c]));
  const todayKey = todayISOInThailand(now);
  const toSet: number[] = [], toClear: number[] = [];
  for (const s of screenRows) {
    const d = boxDecision({ current: s.needsBox, lastInfo: s.lastInfo, hours: resolveHours(s.hoursOverride, cfgBySite.get(s.siteId)), holidays: bh.config.holidays, todayKey });
    if (d === "set") toSet.push(s.id);
    else if (d === "clear") toClear.push(s.id);
  }
  if (toSet.length) result.boxFlagged = (await prisma.signageScreen.updateMany({ where: { id: { in: toSet } }, data: { needsBox: true } })).count;
  if (toClear.length) result.boxCleared = (await prisma.signageScreen.updateMany({ where: { id: { in: toClear } }, data: { needsBox: false } })).count;

  // ── 5) ประกาศด่วนที่จบเกิน 30 วัน: ลบรูปในสไลด์ + ล้างเอกสาร ──
  const oldCut = new Date(now.getTime() - BROADCAST_KEEP_DAYS * 86_400_000);
  const oldBroadcasts = await prisma.signageBroadcast.findMany({
    where: { doc: { not: Prisma.DbNull }, OR: [{ endedAt: { lt: oldCut } }, { endedAt: null, endsAt: { lt: oldCut } }] },
    select: { id: true, doc: true },
  });
  for (const b of oldBroadcasts) {
    try {
      await prisma.signageBroadcast.update({ where: { id: b.id }, data: { doc: Prisma.DbNull } });
      result.filesDeleted += await purgeMedia(docPaths(parseSlideDoc(b.doc)));
    } catch (e) {
      console.error(`signage daily: clean broadcast ${b.id} failed:`, (e as Error).message);
    }
  }

  // ── 6) ยอดการเล่น (ชุด C): ชุดกันส่งซ้ำเก่ากว่า PLAY_BATCH_KEEP_DAYS · ยอดเก่ากว่า 13 เดือน ──
  try {
    result.playBatchesPurged = (await prisma.signagePlayBatch.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - PLAY_BATCH_KEEP_DAYS * 86_400_000) } } })).count;
    const cut = new Date(`${playStatCutoff(now.getTime())}T00:00:00Z`);
    result.playStatsPurged = (await prisma.signagePlayStat.deleteMany({ where: { day: { lt: cut } } })).count;
  } catch (e) {
    console.error("signage daily: purge play stats failed:", (e as Error).message);
  }

  // ── 4) ไฟล์กำพร้า ──
  const [mediaRefs, logoRefs, broadcastRefs, ...listings] = await Promise.all([
    prisma.signageMedia.findMany({ select: { landPath: true, portPath: true, thumbPath: true, doc: true } }), // รวมแถวในถังขยะ — กู้คืนได้ ห้ามลบไฟล์
    prisma.signageSiteConfig.findMany({ select: { idleLogoPath: true } }),
    prisma.signageBroadcast.findMany({ where: { doc: { not: Prisma.DbNull } }, select: { doc: true } }),
    ...ORPHAN_PREFIXES.map(listFlat),
  ]);
  const referenced = new Set<string>();
  for (const r of mediaRefs) for (const p of [r.landPath, r.portPath, r.thumbPath, ...docPaths(parseSlideDoc(r.doc))]) if (p) referenced.add(p);
  for (const r of logoRefs) if (r.idleLogoPath) referenced.add(r.idleLogoPath);
  for (const r of broadcastRefs) for (const p of docPaths(parseSlideDoc(r.doc))) referenced.add(p);
  const orphans = orphanPaths(listings.flat(), referenced, now.getTime(), ORPHAN_MIN_AGE_MS).slice(0, ORPHAN_MAX_PER_RUN);
  if (orphans.length) result.orphansDeleted = await purgeMedia(orphans);

  return result;
}
