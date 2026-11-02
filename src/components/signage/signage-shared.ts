// ของที่หน้า /signage และหน้าต่างทุกตัวใช้ร่วมกัน — สีแถบสื่อ, ป้ายปลายทาง/ชนิดสื่อ, "เห็นล่าสุด", เหตุผลของสถานะจอ
import type { CSSProperties } from "react";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { ScreenStatus } from "@/lib/signage/signage.pure";
import { type ShotView, shotView } from "@/lib/signage/shot.pure";
import type { SignageBranch, SignageMediaRow, SignagePageData, SignageScreenRow } from "@/lib/signage/signage-load";
import { STATUS_TONE, durationLabel, hoursLabel, mbLabel, parseMeta, shortBranch } from "@/lib/signage/signage-view.pure";

/** สถานะภาพหน้าจอของจอ ณ เวลาที่โหลดหน้า + ชั่วโมงของรอบล่าสุด */
export function screenShot(s: SignageScreenRow, data: SignagePageData): { view: ShotView; round: string } {
  const view = shotView({ capable: s.shotCapable, shotAt: s.shotAt, shotStatus: s.shotStatus, hours: s.hours, holidays: new Set(data.holidays), now: new Date(data.nowISO) });
  return { view, round: `${hm(data.nowISO).slice(0, 2)}:00` };
}

export type SignageCan = { create: boolean; update: boolean; remove: boolean };

/** คู่สีไล่เฉดของแถบสื่อ (ช่องสีกราฟของธีม) — เลือกตาม id ให้สื่อเดิมสีเดิมทุกครั้ง */
const PAIRS: [string, string][] = [
  ["var(--nx-c1)", "var(--nx-c3)"], ["var(--nx-c5)", "var(--nx-c2)"], ["var(--nx-c4)", "var(--nx-c6)"],
  ["var(--nx-c2)", "var(--nx-c7)"], ["var(--nx-c6)", "var(--nx-c8)"], ["var(--nx-c3)", "var(--nx-c4)"], ["var(--nx-c7)", "var(--nx-c1)"],
];
export const NEW_PAIR: [string, string] = ["var(--nx-c7)", "var(--nx-c1)"];
export function mediaColors(id: number): React.CSSProperties {
  const [c1, c2] = PAIRS[Math.abs(id) % PAIRS.length];
  return { "--c1": c1, "--c2": c2 } as React.CSSProperties;
}

/** ป้ายปลายทาง: "ทุกจอ" · "โรจนะ · ลาดกระบัง" · "ล็อบบี้ · หน้าห้องยา" */
export function targetText(
  m: Pick<SignageMediaRow, "targetMode" | "siteIds" | "screenIds">, data: Pick<SignagePageData, "branches" | "screens">,
): string {
  if (m.targetMode === "all") return "ทุกจอ";
  if (m.targetMode === "sites") {
    if (data.branches.length > 0 && data.branches.every((b) => m.siteIds.includes(b.id))) return "ทุกสาขา";
    const names = data.branches.filter((b) => m.siteIds.includes(b.id)).map((b) => shortBranch(b.name));
    return names.length ? names.join(" · ") : "ไม่ระบุสาขา";
  }
  const names = data.screens.filter((s) => m.screenIds.includes(s.id)).map((s) => s.name);
  if (names.length === 0) return "ไม่มีจอ";
  return names.length <= 2 ? names.join(" · ") : `${names.slice(0, 2).join(" · ")} +${names.length - 2} จอ`;
}

/** "คลิป 10 วิ · 6.2 MB" · "รูปนิ่ง · 10 วิ" · "รูปนิ่ง · ค้างไว้" · "หน้าเว็บ · 1 นาที" */
/** ภาพย่อจริงเป็นตัวแปร CSS (ใช้คู่คลาส .img) — สื่อเก่าที่ไม่มีภาพย่อคืน null ให้ใช้สีเดิม */
export function thumbVar(m: Pick<SignageMediaRow, "thumbUrl">): CSSProperties | null {
  return m.thumbUrl ? ({ "--thumb": `url("${m.thumbUrl.replace(/"/g, "%22")}")` } as CSSProperties) : null;
}

export function kindLabel(m: SignageMediaRow): string {
  const dur = m.durationSec ? durationLabel(m.durationSec) : "ค้างไว้";
  if (m.kind === "web") return `หน้าเว็บ · ${dur}`;
  if (m.kind === "text") return `สไลด์ข้อความ · ${dur}`;
  const metas = [parseMeta(m.landMeta), parseMeta(m.portMeta)].filter((x) => x !== null);
  const bytes = metas.reduce((s, x) => s + x.bytes, 0);
  const video = metas.some((x) => x.mime.startsWith("video/"));
  if (video) return `คลิป ${dur}${m.repeatCount > 1 ? ` · เล่นซ้ำ ${m.repeatCount} รอบ` : ""}${bytes ? ` · ${mbLabel(bytes)}` : ""}`;
  return `รูปนิ่ง · ${dur}`;
}

const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TH_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const HM = new Intl.DateTimeFormat("en-GB", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DM = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short" });

export function hm(iso: string): string {
  return HM.format(new Date(iso));
}

/** "เห็นล่าสุด" เทียบกับเวลาเซิร์ฟเวอร์ตอนโหลดหน้า (ไม่ใช้นาฬิกาเครื่อง — ให้ server/client ตรงกัน) */
export function seenLabel(lastSeenISO: string | null, nowISO: string): string {
  if (!lastSeenISO) return "ยังไม่เคยส่งสัญญาณ";
  const t = new Date(lastSeenISO), now = new Date(nowISO);
  const min = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (min < 1) return "เมื่อสักครู่";
  if (min < 60) return `${min} นาทีก่อน`;
  const day = DAY_KEY.format(t), today = DAY_KEY.format(now), yest = DAY_KEY.format(new Date(now.getTime() - 86_400_000));
  if (day === today) return `วันนี้ ${HM.format(t)}`;
  if (day === yest) return `เมื่อวาน ${HM.format(t)}`;
  return `${DM.format(t)} ${HM.format(t)}`;
}

/** ข้อความอธิบายสถานะของจอ (บรรทัดรองในรายการ "จอที่ต้องดูแล" และหน้าต่างจอ) */
export function statusWhy(s: SignageScreenRow, nowISO: string): string {
  switch (s.status) {
    case "down": return s.lastSeenAt ? `ขาดสัญญาณตั้งแต่ ${seenLabel(s.lastSeenAt, nowISO)} ในเวลาเปิด` : "ยังไม่เคยส่งสัญญาณในเวลาเปิด";
    case "box": return "เปิดทีวีแล้วหน้าเล่นไม่ขึ้นเอง — ควรต่อกล่อง Android";
    case "empty": return "ไม่มีสื่อที่ตรงกับจอนี้ — จอขึ้นโลโก้แทน";
    case "off": return `นอกเวลาเปิดของจอ (${hoursLabel(s.hours)})`;
    case "alert": return "กำลังแสดงประกาศด่วน (ทับรายการปกติและโหมดแขก)";
    case "guest": return "กำลังแสดงหน้าเว็บของโหมดแขก";
    default: return "";
  }
}

export function statusTone(s: ScreenStatus): React.CSSProperties {
  return { "--t": STATUS_TONE[s] } as React.CSSProperties;
}

export function branchOf(branches: SignageBranch[], id: number): SignageBranch | undefined {
  return branches.find((b) => b.id === id);
}

/** host ของลิงก์ (ป้ายสั้นบนจอโหมดแขก) */
export function urlLabel(u: string): string {
  try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; }
}
