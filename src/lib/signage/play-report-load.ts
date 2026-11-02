import "server-only";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { todayISOInThailand } from "@/lib/utils";
import type { Orientation } from "./signage.pure";
import { resolveHours, toMediaLite } from "./signage-server.pure";
import type { PlayKind } from "./play-tally.pure";
import { type Range, type ReportMedia, type ReportScreen, type StatRow, resolveRange } from "./play-report.pure";

/** ข้อมูลหน้า /signage/report — JSON ล้วน (ไม่มี Date) · สูตรทั้งหมดคิดฝั่ง client ด้วย play-report.pure.ts */
export type PlayReportData = {
  todayISO: string;
  nowISO: string;
  range: Range;
  rangeKey: string;
  firstByScreen: Record<number, string>; // วันแรกที่จอแต่ละจอมียอด
  firstDay: string | null; // วันแรกที่มียอดในระบบ (ก่อนหน้านั้น = ยังไม่มีข้อมูล ไม่ใช่ 0)
  sites: { id: number; name: string }[]; // สาขาที่มีจอ
  siteId: number | null;
  screens: ReportScreen[];
  media: ReportMedia[];
  stats: StatRow[];
  holidays: string[];
};

const TH_OFFSET_MS = 7 * 3600_000;
const dayOf = (d: Date) => d.toISOString().slice(0, 10); // คอลัมน์ @db.Date → เที่ยงคืน UTC ของวันนั้น
const thDayOf = (d: Date) => new Date(d.getTime() + TH_OFFSET_MS).toISOString().slice(0, 10);
const dateOnly = (iso: string) => new Date(`${iso}T00:00:00Z`);

function fileTypeLabel(kind: string, land: unknown, port: unknown): string {
  if (kind === "web") return "หน้าเว็บ";
  if (kind === "text") return "สไลด์ข้อความ";
  const mime = (m: unknown) => (m && typeof m === "object" && typeof (m as { mime?: unknown }).mime === "string" ? (m as { mime: string }).mime : "");
  return mime(land).startsWith("video/") || mime(port).startsWith("video/") ? "คลิป" : "รูปนิ่ง";
}

export async function loadPlayReport(rangeKey: string, siteId: number | null): Promise<PlayReportData> {
  const now = new Date();
  const todayISO = todayISOInThailand(now);
  const range = resolveRange(rangeKey, todayISO);
  const from = dateOnly(range.from), to = dateOnly(range.to);

  const [bh, screenRows, configs, firsts] = await Promise.all([
    loadBusinessHours(),
    prisma.signageScreen.findMany({
      where: { deletedAt: null },
      include: { site: { select: { name: true } } },
      orderBy: [{ siteId: "asc" }, { id: "asc" }],
    }),
    prisma.signageSiteConfig.findMany(),
    prisma.signagePlayStat.groupBy({ by: ["screenId"], _min: { day: true } }),
  ]);
  const cfgBySite = new Map(configs.map((c) => [c.siteId, c]));
  const sites = [...new Map(screenRows.map((s) => [s.siteId, { id: s.siteId, name: s.site.name }])).values()];
  const shown = screenRows.filter((s) => siteId === null || s.siteId === siteId);
  const screens: ReportScreen[] = shown.map((s) => ({
    id: s.id, name: s.name, siteId: s.siteId, siteName: s.site.name, orientation: s.orientation as Orientation,
    hours: resolveHours(s.hoursOverride, cfgBySite.get(s.siteId)),
  }));
  const screenIds = screens.map((s) => s.id);

  const statRows = screenIds.length === 0 ? [] : await prisma.signagePlayStat.findMany({
    where: { screenId: { in: screenIds }, day: { gte: from, lte: to } },
    select: { day: true, hour: true, screenId: true, kind: true, refId: true, plays: true, seconds: true },
  });
  const stats: StatRow[] = statRows.map((r) => ({ day: dayOf(r.day), hour: r.hour, screenId: r.screenId, kind: r.kind as PlayKind, refId: r.refId, plays: r.plays, seconds: r.seconds }));
  const mediaIds = [...new Set(stats.filter((s) => s.kind === "media").map((s) => s.refId))];
  const bcIds = [...new Set(stats.filter((s) => s.kind === "bcast").map((s) => s.refId))];

  // สื่อ: มียอดในช่วง (รวมที่ลบ/หมดอายุแล้ว) หรือยังไม่ลบและวันฉายคาบเกี่ยวช่วง · ประกาศ: มียอด หรือช่วงประกาศคาบเกี่ยว
  const [mediaRows, bcRows] = await Promise.all([
    prisma.signageMedia.findMany({
      where: { OR: [{ id: { in: mediaIds } }, { deletedAt: null, startsOn: { lte: to }, OR: [{ endsOn: null }, { endsOn: { gte: from } }] }] },
      include: { targets: true },
    }),
    prisma.signageBroadcast.findMany({
      where: {
        OR: [
          { id: { in: bcIds } },
          { startsAt: { lte: new Date(to.getTime() + 86_400_000 - TH_OFFSET_MS) }, OR: [{ endsAt: null }, { endsAt: { gte: new Date(from.getTime() - TH_OFFSET_MS) } }] },
        ],
      },
      select: { id: true, title: true, targetMode: true, siteIds: true, screenIds: true, startsAt: true, endsAt: true, endedAt: true, createdByEmail: true },
    }),
  ]);
  const thumbs = await getSignedUrls(mediaRows.map((m) => m.thumbPath).filter((p): p is string => !!p));

  const media: ReportMedia[] = [
    ...mediaRows.map((m): ReportMedia => {
      const lite = toMediaLite(m);
      return {
        key: `media:${m.id}`, kind: "media", refId: m.id, name: m.name, typeLabel: fileTypeLabel(m.kind, m.landMeta, m.portMeta),
        owner: m.createdByEmail, thumbUrl: m.thumbPath ? thumbs[m.thumbPath] ?? null : null,
        startsOn: lite.startsOn, endsOn: lite.endsOn, lite, bcTargets: null,
      };
    }),
    ...bcRows.map((b): ReportMedia => {
      const end = b.endedAt ?? b.endsAt;
      return {
        key: `bcast:${b.id}`, kind: "bcast", refId: b.id, name: b.title, typeLabel: "ประกาศด่วน", owner: b.createdByEmail, thumbUrl: null,
        startsOn: thDayOf(b.startsAt), endsOn: end ? thDayOf(end) : null, lite: null,
        bcTargets: { mode: b.targetMode as "all" | "sites" | "screens", siteIds: b.siteIds, screenIds: b.screenIds },
      };
    }),
  ];

  const firstByScreen = Object.fromEntries(firsts.flatMap((f) => (f._min.day ? [[f.screenId, dayOf(f._min.day)]] : []))) as Record<number, string>;
  const firstDays = Object.values(firstByScreen);
  return {
    todayISO, nowISO: now.toISOString(), range, rangeKey, firstDay: firstDays.length ? firstDays.reduce((a, b) => (a < b ? a : b)) : null, firstByScreen,
    sites, siteId, screens, media, stats,
    holidays: [...bh.config.holidays].filter((d) => d >= range.from && d <= range.to),
  };
}
