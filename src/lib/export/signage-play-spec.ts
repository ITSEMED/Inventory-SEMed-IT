// ส่งออกรายงานการออกอากาศ (ชุด C) — PDF ทั้งรายงาน · ใบยืนยันการออกอากาศของสื่อชิ้นเดียว · Excel 3 ชีต
// pure (ไม่มี "use client") ข้อมูลมาจากสูตรเดียวกับหน้าเว็บ (lib/signage/play-report.pure.ts)
// ห้ามใช้อักขระ checkbox/checkmark — ฟอนต์ PDF ไม่มีกลีฟ (CLAUDE.md โมดูลคำขอสิทธิ์)
import type { ReportSpec } from "./report-document";
import type { XlsxAoaSheet } from "./xlsx";
import type { MediaRow, ReportScreen, ScreenRow, StatRow } from "../signage/play-report.pure";
import {
  MEDIA_STATUS, SCREEN_STATUS, dayLabel, durLabel, fullDayLabel, gapText, hours1, nf,
} from "../signage/play-report-format.pure";

type View = "media" | "screen";
export type SignagePlayExportArgs = {
  view: View; rangeLabel: string; siteLabel: string; firstDay: string | null;
  media: MediaRow[]; screens: ScreenRow[]; screenList: ReportScreen[]; stats: StatRow[]; generatedAt: string;
};

const pct = (p: number | null) => (p === null ? "—" : `${Math.round(p * 100)}%`);
const hrs = (min: number | null) => (min === null ? "—" : (min / 60).toFixed(1));
const gapLine = (r: ScreenRow) => r.gaps.map((g) => gapText(g).join(" ")).join(" · ");
const note = (firstDay: string | null) => `นับจากทีวีจริง (ครั้ง = เล่นจนจบ)${firstDay ? ` · เริ่มนับ ${fullDayLabel(firstDay)}` : ""}`;
const got = (r: MediaRow) => r.targetIds.filter((id) => r.playedIds.includes(id)).length;

function mediaCells(r: MediaRow): string[] {
  return [r.name, r.typeLabel, r.owner ?? "—", nf.format(r.plays), durLabel(r.seconds), `${r.daysAired}/${r.daysPlanned}`, `${got(r)}/${r.targetIds.length}`, MEDIA_STATUS[r.status]];
}
function screenCells(r: ScreenRow): string[] {
  return [r.name, r.siteName, hours1(r.onlineSecPerDay), hrs(r.expectedMinPerDay), pct(r.pct), nf.format(r.plays), SCREEN_STATUS[r.status], gapLine(r) || "—"];
}

export function buildSignagePlaySpec(a: SignagePlayExportArgs): ReportSpec {
  const isMedia = a.view === "media";
  const plays = a.media.reduce((s, r) => s + r.plays, 0), secs = a.media.reduce((s, r) => s + r.seconds, 0);
  return {
    title: isMedia ? "รายงานการออกอากาศ — ต่อสื่อ" : "รายงานการออกอากาศ — ต่อจอ",
    generatedAt: a.generatedAt,
    filterSummary: `${a.rangeLabel} · ${a.siteLabel} · ${note(a.firstDay)}`,
    docSlug: "signage-play",
    logo: true,
    page: { orientation: "landscape" },
    kpis: isMedia
      ? [
          { label: "ครั้งที่เล่นจบ", value: nf.format(plays) },
          { label: "เวลาบนจอ", value: durLabel(secs) },
          { label: "สื่อ", value: nf.format(a.media.length) },
          { label: "ขาดบางจอ / ไม่ได้เล่น", value: `${a.media.filter((r) => r.status === "part").length} / ${a.media.filter((r) => r.status === "none").length}` },
        ]
      : [
          { label: "จอที่ส่งยอด", value: `${a.screens.filter((r) => r.status !== "none").length} / ${a.screens.length}` },
          { label: "มีช่วงดับ/ว่าง", value: nf.format(a.screens.filter((r) => r.status === "part").length) },
          { label: "ไม่ส่งยอดเลย", value: nf.format(a.screens.filter((r) => r.status === "none").length) },
        ],
    table: isMedia
      ? { columns: ["สื่อ", "ชนิด", "ผู้ลง", "ครั้ง", "เวลาบนจอ", "วันที่ขึ้นจอ", "จอที่เล่นจริง", "สถานะ"], rows: a.media.map(mediaCells), colFlex: [3, 1.2, 1.8, 0.8, 1.1, 0.9, 1, 1.1] }
      : { columns: ["จอ", "สาขา", "ออนไลน์/วัน (ชม.)", "ควรเปิด/วัน (ชม.)", "% ของเวลาเปิด", "ครั้ง", "สถานะ", "ช่วงผิดปกติ"], rows: a.screens.map(screenCells), colFlex: [1.8, 1.4, 1, 1, 0.9, 0.8, 1.1, 3] },
  };
}

/** ใบยืนยันการออกอากาศของสื่อชิ้นเดียว — ส่งให้ฝ่ายเจ้าของสื่อ (ไม่มีช่องเซ็น ตามสเปก) */
export function buildSignageProofSpec(a: { row: MediaRow; screens: ReportScreen[]; rangeLabel: string; preparedBy: string; generatedAt: string }): ReportSpec {
  const { row } = a;
  const byId = new Map(a.screens.map((s) => [s.id, s]));
  return {
    title: "ใบยืนยันการออกอากาศ",
    generatedAt: a.generatedAt,
    filterSummary: `${row.name} · ${row.typeLabel} · ${a.rangeLabel}${row.owner ? ` · ผู้ลงสื่อ ${row.owner}` : ""} · นับจากทีวีจริง (ครั้ง = เล่นจนจบ)`,
    docSlug: "signage-proof",
    logo: true,
    preparedBy: a.preparedBy ? { name: a.preparedBy } : undefined,
    kpis: [
      { label: "ครั้งที่เล่นจบ", value: nf.format(row.plays) },
      { label: "เวลาบนจอ", value: durLabel(row.seconds) },
      { label: "จอที่เล่นจริง / เป้าหมาย", value: `${got(row)} / ${row.targetIds.length}` },
    ],
    tables: [
      {
        heading: "รายจอ",
        columns: ["สาขา", "จอ", "ครั้ง", "เวลาบนจอ", "หมายเหตุ"],
        rows: row.perScreen.map((p) => {
          const s = byId.get(p.screenId);
          const miss = p.plays === 0 && p.seconds === 0;
          return [s?.siteName ?? "—", s?.name ?? `จอ #${p.screenId}`, nf.format(p.plays), durLabel(p.seconds), p.inTarget ? (miss ? "เป้าหมาย — ไม่ได้เล่น" : "เป้าหมาย") : "นอกเป้าหมาย"];
        }),
        colFlex: [1.4, 2, 0.8, 1.1, 1.6],
      },
      { heading: "รายวัน", columns: ["วัน", "ครั้ง"], rows: row.perDay.map((p) => [dayLabel(p.day), nf.format(p.plays)]), colFlex: [1, 1] },
    ],
  };
}

/** Excel 3 ชีต: ต่อสื่อ · สื่อ × จอ × วัน (จากยอดดิบ) · ต่อจอ */
export function buildSignagePlayXlsx(a: SignagePlayExportArgs): XlsxAoaSheet[] {
  const byScreen = new Map(a.screenList.map((s) => [s.id, s]));
  const nameOf = new Map(a.media.map((m) => [m.key, m.name]));
  const s1: XlsxAoaSheet = {
    name: "ต่อสื่อ",
    rows: [
      ["สื่อ", "ชนิด", "ผู้ลง", "ครั้ง", "นาทีบนจอ", "วันที่ขึ้นจอ", "วันที่ตั้งไว้", "จอที่เล่นจริง", "จอเป้าหมาย", "สถานะ"],
      ...a.media.map((r) => [r.name, r.typeLabel, r.owner ?? "", r.plays, Math.round(r.seconds / 60), r.daysAired, r.daysPlanned, got(r), r.targetIds.length, MEDIA_STATUS[r.status]]),
    ],
    widths: [40, 14, 26, 10, 10, 12, 12, 12, 12, 14],
    headerFillRows: [0],
  };
  // ยอดดิบรวมรายวันต่อ (สื่อ, จอ) — เฉพาะสื่อ/ประกาศที่อยู่ในรายการที่ส่งออก
  const agg = new Map<string, { key: string; screenId: number; day: string; plays: number; seconds: number }>();
  for (const st of a.stats) {
    if (st.kind !== "media" && st.kind !== "bcast") continue;
    const key = `${st.kind}:${st.refId}`;
    if (!nameOf.has(key)) continue;
    const k = `${key}|${st.screenId}|${st.day}`;
    const v = agg.get(k) ?? { key, screenId: st.screenId, day: st.day, plays: 0, seconds: 0 };
    v.plays += st.plays; v.seconds += st.seconds;
    agg.set(k, v);
  }
  const order = new Map(a.media.map((m, i) => [m.key, i]));
  const detail = [...agg.values()].sort((x, y) => order.get(x.key)! - order.get(y.key)! || x.screenId - y.screenId || x.day.localeCompare(y.day));
  const s2: XlsxAoaSheet = {
    name: "สื่อ x จอ x วัน",
    rows: [
      ["สื่อ", "สาขา", "จอ", "วันที่", "ครั้ง", "นาทีบนจอ"],
      ...detail.map((d) => [nameOf.get(d.key)!, byScreen.get(d.screenId)?.siteName ?? "", byScreen.get(d.screenId)?.name ?? `จอ #${d.screenId}`, d.day, d.plays, Math.round(d.seconds / 60)]),
    ],
    widths: [40, 22, 26, 12, 10, 10],
    headerFillRows: [0],
  };
  const s3: XlsxAoaSheet = {
    name: "ต่อจอ",
    rows: [
      ["จอ", "สาขา", "ออนไลน์/วัน (ชม.)", "ควรเปิด/วัน (ชม.)", "% ของเวลาเปิด", "ครั้ง", "สถานะ", "ช่วงผิดปกติ"],
      ...a.screens.map((r) => [r.name, r.siteName, r.onlineSecPerDay === null ? "" : Number((r.onlineSecPerDay / 3600).toFixed(1)), r.expectedMinPerDay === null ? "" : Number((r.expectedMinPerDay / 60).toFixed(1)), r.pct === null ? "" : Math.round(r.pct * 100), r.plays, SCREEN_STATUS[r.status], gapLine(r)]),
    ],
    widths: [26, 22, 16, 16, 14, 10, 16, 60],
    headerFillRows: [0],
  };
  return [s1, s2, s3];
}
