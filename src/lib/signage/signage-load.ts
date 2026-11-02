import "server-only";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import type { ShotStatus } from "@/lib/signage/shot.pure";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { todayISOInThailand } from "@/lib/utils";
import {
  type CrossFit, type Hours, type Orientation, type ScreenStatus, isCrossFit, mediaForScreen, screenStatus, weekCoverage,
} from "./signage.pure";
import { resolveHours, toMediaLite } from "./signage-server.pure";
import { type Schedule, parseSchedule } from "./schedule.pure";
import { type SlideDoc, docPaths, parseSlideDoc } from "./slide-doc.pure";
import { activeOverrideFilter, overrideUrlForScreen } from "./signage-server";
import { activeBroadcast, broadcastTargetsScreen } from "./broadcast.pure";

export const SIGNAGE_WEEKS = 11;

// ทุกอย่างในนี้ JSON-serializable (ISO string ไม่มี Date) — UI ฝั่ง /signage ใช้ตรงๆ
export type SignageScreenRow = {
  id: number; name: string; siteId: number; siteName: string; location: string | null; orientation: Orientation;
  status: ScreenStatus; lastSeenAt: string | null; lastInfo: unknown; needsBox: boolean;
  assetId: number | null; assetCode: string | null; hoursOverride: Hours | null; hours: Hours; mediaCount: number;
  lastMediaId: number | null; // สื่อที่จอรายงานว่ากำลังเล่น (beat ล่าสุด)
  paired: boolean; // มีทีวีผูกอยู่ (สั่งรีโหลดได้)
  reloadRequestedAt: string | null;
  shotAt: string | null; // ภาพหน้าจอล่าสุด (ชุด D)
  shotStatus: ShotStatus | null;
  shotUrl: string | null; // เฉพาะ status ok
  shotCapable: boolean; // แอป ≥ 0.3.0 รายงานใน beat
};
export type SignageMediaRow = {
  id: number; name: string; kind: "file" | "web" | "text"; landPath: string | null; portPath: string | null;
  landMeta: unknown; portMeta: unknown; url: string | null; durationSec: number | null; repeatCount: number;
  letterbox: boolean; // ไฟล์แนวเดียวเล่นบนจออีกแนวแบบมีขอบดำ
  crossFit: CrossFit; // วิธีวาดไฟล์อีกแนว (ขอบดำ/หมุน/เต็มจอ) เมื่อ letterbox
  thumbPath: string | null; thumbUrl: string | null; // ภาพย่อ (null = สื่อเก่า/เว็บ → ใช้สี)
  schedule: Schedule | null; // กฎเวลาฉาย (null = ทั้งวัน)
  doc: SlideDoc | null; // สไลด์ข้อความ (kind=text)
  docUrls: Record<string, string>; // URL เซ็นของรูปในสไลด์ (วาดภาพย่อ/แก้ไข)
  startsOn: string; endsOn: string | null; targetMode: "all" | "sites" | "screens";
  siteIds: number[]; screenIds: number[]; sortOrder: number;
};
export type SignageBranch = {
  id: number; code: string; name: string; hours: Hours; idleLogoPath: string | null; idleLogoUrl: string | null;
  coverage: number[]; // จำนวนสื่อต่อสัปดาห์ ตรงกับ weekStarts
};
/** ประกาศด่วนที่ยังไม่จบ (กำลังประกาศ หรือตั้งเวลาไว้) — แถบแดงบนหน้า /signage */
export type SignageBroadcastRow = {
  id: number; title: string; doc: SlideDoc | null; docUrls: Record<string, string>;
  mediaId: number | null; mediaName: string | null;
  mediaGone: boolean; // สื่อที่ประกาศใช้ถูกลบ/หมดอายุแล้ว — จอจะไม่แสดงประกาศนี้
  targetMode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[];
  startsAt: string; endsAt: string | null; createdByEmail: string | null;
  active: boolean; // มีผลอยู่ตอนโหลดหน้า (false = ตั้งเวลาไว้)
  screenCount: number; // จอในปลายทาง
};
/** ทีวีในทะเบียนทรัพย์สิน (หมวด 08) ให้เลือกผูกกับจอ — จอไหนผูกแล้ว UI กรองออกเองจาก screens[].assetId */
export type SignageTvAsset = { id: number; code: string; label: string; siteId: number | null };
export type SignagePageData = {
  todayISO: string;
  nowISO: string; // เวลาเซิร์ฟเวอร์ตอนโหลด — UI ใช้คิด "เห็นล่าสุด N นาทีก่อน" ให้ตรงกันทั้ง server/client
  tvAssets: SignageTvAsset[];
  weekStarts: string[]; // วันจันทร์ yyyy-mm-dd ของ 11 สัปดาห์ เริ่มสัปดาห์ปัจจุบัน
  screens: SignageScreenRow[];
  media: SignageMediaRow[];
  branches: SignageBranch[];
  presets: { id: number; name: string; items: { screenId: number; url: string }[]; defaultMinutes: number }[];
  override: { id: number; presetId: number; presetName: string; startedAt: string; endsAt: string | null; startedByEmail: string | null } | null;
  broadcasts: SignageBroadcastRow[];
  history: { id: number; name: string; kind: string; startsOn: string; endsOn: string | null; targetsLabel: string; screenCount: number; createdAt: string }[];
  counts: Record<ScreenStatus, number> & { total: number };
  holidays: string[]; // วันหยุดองค์กร 14 วันข้างหน้า (ผังรายชั่วโมงของจอถือว่าปิดทั้งวัน)
};

function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** วันจันทร์ของสัปดาห์ที่มี `iso` (เป็นข้อความวันที่ไทยอยู่แล้ว จึงคิดด้วย UTC ได้) */
function mondayOf(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=อา
  return addDaysISO(iso, -((dow + 6) % 7));
}
const dateOnly = (d: Date) => d.toISOString().slice(0, 10); // คอลัมน์ @db.Date

export async function loadSignagePage(): Promise<SignagePageData> {
  const now = new Date();
  const todayISO = todayISOInThailand(now);
  const weekStarts = Array.from({ length: SIGNAGE_WEEKS }, (_, i) => addDaysISO(mondayOf(todayISO), i * 7));
  // ประวัติ: ตั้งแต่วันที่ 1 ของเดือนที่ 3 ก่อนเดือนนี้ (วันไทย) — หน้าต่างประวัติแสดงครบ 4 เดือน (~125 วัน)
  const [ty, tm] = todayISO.split("-").map(Number);
  const historySince = new Date(Date.UTC(ty, tm - 1 - 3, 1) - 7 * 3600_000);

  const [bh, sites, configs, screenRows, mediaRows, presetRows, overrideRows, historyRows, tvRows, bcRows] = await Promise.all([
    loadBusinessHours(),
    prisma.site.findMany({ where: { kind: "branch" }, select: { id: true, code: true, name: true }, orderBy: { id: "asc" } }),
    prisma.signageSiteConfig.findMany(),
    prisma.signageScreen.findMany({
      where: { deletedAt: null },
      include: { site: { select: { name: true } }, asset: { select: { assetId: true } } },
      orderBy: [{ siteId: "asc" }, { id: "asc" }],
    }),
    prisma.signageMedia.findMany({ where: { deletedAt: null }, include: { targets: true } }),
    prisma.signagePreset.findMany({ orderBy: { id: "asc" } }),
    prisma.signageOverride.findMany({ where: activeOverrideFilter(now), include: { preset: true }, orderBy: { startedAt: "desc" } }),
    prisma.signageHistory.findMany({ where: { createdAt: { gte: historySince } }, orderBy: { createdAt: "desc" } }),
    prisma.asset.findMany({
      where: { category: { code: "08" }, status: { notIn: ["retired", "lost", "transferred"] } },
      select: { id: true, assetId: true, brand: true, series: true, location: true, siteId: true },
      orderBy: { assetId: "asc" },
    }),
    prisma.signageBroadcast.findMany({
      where: { endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      include: { media: { select: { name: true, deletedAt: true } } }, orderBy: { startsAt: "asc" },
    }),
  ]);
  const bcLite = bcRows.map((b) => ({ ...b, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt ? b.endsAt.toISOString() : null }));

  const cfgBySite = new Map(configs.map((c) => [c.siteId, c]));
  const lite = mediaRows.map(toMediaLite);
  const holidays = bh.config.holidays;
  const override = overrideRows[0] ?? null;

  const screens: SignageScreenRow[] = screenRows.map((s) => {
    const orientation = s.orientation as Orientation;
    const hours = resolveHours(s.hoursOverride, cfgBySite.get(s.siteId));
    const mediaCount = mediaForScreen(lite, { id: s.id, siteId: s.siteId, orientation }, todayISO).length;
    // โหมดแขก = มี override ที่ยังมีผลและมีจอนี้อยู่ในชุด (กฎเดียวกับ manifest)
    const inGuest = overrideRows.some((o) => overrideUrlForScreen(o.preset.items, s.id) !== null);
    const inBroadcast = activeBroadcast(bcLite.filter((b) => broadcastTargetsScreen(b, s)), now.getTime()) !== null;
    return {
      id: s.id, name: s.name, siteId: s.siteId, siteName: s.site.name, location: s.location, orientation,
      status: screenStatus({ hours, now, holidays, lastSeenAt: s.lastSeenAt, needsBox: s.needsBox, mediaCount, inGuest, inBroadcast }),
      lastSeenAt: s.lastSeenAt ? s.lastSeenAt.toISOString() : null, lastInfo: s.lastInfo, needsBox: s.needsBox,
      assetId: s.assetId, assetCode: s.asset?.assetId ?? null,
      hoursOverride: s.hoursOverride ? resolveHours(s.hoursOverride, null) : null, hours, mediaCount,
      lastMediaId: s.lastMediaId,
      paired: s.tokenHash !== null,
      reloadRequestedAt: s.reloadRequestedAt ? s.reloadRequestedAt.toISOString() : null,
      shotAt: s.shotAt ? s.shotAt.toISOString() : null,
      shotStatus: s.shotStatus as ShotStatus | null,
      shotUrl: null,
      shotCapable: !!s.lastInfo && typeof s.lastInfo === "object" && (s.lastInfo as { shotCapable?: unknown }).shotCapable === true,
    };
  });

  const counts = { alert: 0, on: 0, guest: 0, down: 0, box: 0, empty: 0, off: 0, total: screens.length };
  for (const s of screens) counts[s.status]++;

  const signed = await getSignedUrls([
    ...configs.flatMap((c) => (c.idleLogoPath ? [c.idleLogoPath] : [])),
    ...mediaRows.flatMap((m) => (m.thumbPath ? [m.thumbPath] : [])),
    ...mediaRows.flatMap((m) => (m.kind === "text" ? docPaths(parseSlideDoc(m.doc)) : [])),
    ...bcRows.flatMap((b) => docPaths(parseSlideDoc(b.doc))),
    ...screenRows.flatMap((s) => (s.shotPath ? [s.shotPath] : [])),
  ]);
  screenRows.forEach((s, i) => { if (s.shotPath && s.shotStatus === "ok") screens[i].shotUrl = signed[s.shotPath] ?? null; });
  const screenLite = screens.map((s) => ({ id: s.id, siteId: s.siteId, orientation: s.orientation }));
  const branches: SignageBranch[] = sites.map((st) => {
    const cfg = cfgBySite.get(st.id) ?? null;
    return {
      id: st.id, code: st.code, name: st.name, hours: resolveHours(null, cfg),
      idleLogoPath: cfg?.idleLogoPath ?? null, idleLogoUrl: cfg?.idleLogoPath ? signed[cfg.idleLogoPath] ?? null : null,
      coverage: weekCoverage(lite, st.id, weekStarts, screenLite),
    };
  });

  const media: SignageMediaRow[] = mediaRows
    .map((m) => {
      const doc = m.kind === "text" ? parseSlideDoc(m.doc) : null;
      return {
      id: m.id, name: m.name, kind: (m.kind === "web" || m.kind === "text" ? m.kind : "file") as SignageMediaRow["kind"],
      doc, docUrls: Object.fromEntries(docPaths(doc).flatMap((p) => (signed[p] ? [[p, signed[p]]] : []))),
      landPath: m.landPath, portPath: m.portPath, landMeta: m.landMeta, portMeta: m.portMeta, url: m.url,
      durationSec: m.durationSec, repeatCount: m.repeatCount, letterbox: m.letterbox,
      crossFit: isCrossFit(m.crossFit) ? m.crossFit : "contain",
      thumbPath: m.thumbPath, thumbUrl: m.thumbPath ? signed[m.thumbPath] ?? null : null, schedule: parseSchedule(m.schedule), startsOn: dateOnly(m.startsOn), endsOn: m.endsOn ? dateOnly(m.endsOn) : null,
      targetMode: m.targetMode as SignageMediaRow["targetMode"],
      siteIds: m.targets.flatMap((t) => (t.siteId !== null ? [t.siteId] : [])),
      screenIds: m.targets.flatMap((t) => (t.screenId !== null ? [t.screenId] : [])),
      sortOrder: m.sortOrder,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  return {
    todayISO, nowISO: now.toISOString(), weekStarts, screens, media, branches,
    tvAssets: tvRows.map((a) => ({
      id: a.id, code: a.assetId, siteId: a.siteId,
      label: [a.assetId, [a.brand, a.series].filter(Boolean).join(" "), a.location].filter(Boolean).join(" · "),
    })),
    presets: presetRows.map((p) => ({
      id: p.id, name: p.name, defaultMinutes: p.defaultMinutes,
      items: Array.isArray(p.items) ? (p.items as { screenId: number; url: string }[]) : [],
    })),
    override: override && {
      id: override.id, presetId: override.presetId, presetName: override.preset.name,
      startedAt: override.startedAt.toISOString(), endsAt: override.endsAt ? override.endsAt.toISOString() : null,
      startedByEmail: override.startedByEmail,
    },
    broadcasts: bcLite.map((b) => {
      const doc = parseSlideDoc(b.doc);
      return {
        id: b.id, title: b.title, doc, docUrls: Object.fromEntries(docPaths(doc).flatMap((p) => (signed[p] ? [[p, signed[p]]] : []))),
        mediaId: b.mediaId, mediaName: b.media?.name ?? null, mediaGone: b.mediaId !== null && !b.media || !!b.media?.deletedAt,
        targetMode: b.targetMode as SignageBroadcastRow["targetMode"], siteIds: b.siteIds, screenIds: b.screenIds,
        startsAt: b.startsAt, endsAt: b.endsAt, createdByEmail: b.createdByEmail,
        active: activeBroadcast([b], now.getTime()) !== null,
        screenCount: screens.filter((s) => broadcastTargetsScreen(b, s)).length,
      };
    }),
    history: historyRows.map((h) => ({
      id: h.id, name: h.name, kind: h.kind, startsOn: dateOnly(h.startsOn), endsOn: h.endsOn ? dateOnly(h.endsOn) : null,
      targetsLabel: h.targetsLabel, screenCount: h.screenCount, createdAt: h.createdAt.toISOString(),
    })),
    counts,
    holidays: [...holidays].filter((d) => d >= todayISO && d <= addDaysISO(todayISO, 14)).sort(),
  };
}
