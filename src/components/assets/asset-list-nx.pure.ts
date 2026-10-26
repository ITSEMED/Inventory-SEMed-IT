import type { AssetRow } from "./asset-list-table";
import { AGENT_STALE_DAYS, ROW_CONFIG, agentMissing, isExpired, type CareRule, type RowVariant } from "./asset-row-config";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { TH_TIME_ZONE, employeeDisplayName, formatCurrency, formatDate } from "@/lib/utils";

/**
 * ตรรกะของหน้ารายการทะเบียนอุปกรณ์ในธีม nx (asset-list-nx.tsx) — แยกเป็นไฟล์ธรรมดาเพื่อให้เทสต์ได้
 *
 * ทุกฟังก์ชันที่เกี่ยวกับ "ตอนนี้" รับ `nowMs` เข้ามา ห้ามอ่านนาฬิกาเอง (หน้านี้ SSR แล้ว hydrate —
 * อ่านสองรอบได้คนละค่า = React #418 เหตุผลเดียวกับ asset-row-config.ts)
 */

const DAY = 86_400_000;
export type Tone = "ok" | "warn" | "crit" | "info" | "";

/** ป้ายของชนิดลิขสิทธิ์ Windows — คำเดียวกับหน้าสแกนสติ๊กเกอร์ (app/pm/[token]/page.tsx) */
const OS_LABEL: Record<string, string> = {
  OEM: "Windows OEM", FPP: "Windows FPP", HOME: "Windows Home", HOME_OEM: "Windows Home (OEM)",
  PRO: "Windows Pro", VOLUME: "Windows Volume", LINUX: "Linux", NONE: "ไม่มีลิขสิทธิ์",
};
export const osLabel = (v: string | null | undefined): string | null => (v ? OS_LABEL[v] ?? v : null);

export const STATUS_TONE: Record<string, Tone> = { active: "ok", spare: "info", repair: "warn", retired: "", lost: "crit", transferred: "info" };
export const statusLabel = (s: string): string => (ASSET_STATUS_LABEL as Record<string, string>)[s] ?? s;

/** คนที่ถือเครื่องอยู่ — พนักงานที่ผูกไว้ หรือชื่อผู้เบิกที่พิมพ์เองตอนเบิก (ไม่ได้ผูกกับพนักงานในระบบ) */
export const holderOf = (r: AssetRow): string | null =>
  r.assignedEmployee ? employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname) : r.recipientName?.trim() || null;

/** ชื่อที่คนใช้เรียกเครื่อง — ไม่มีชื่อใช้รหัสแทน */
/** ข้อมูลเก่าหลายแถวกรอก "-" แทนการเว้นว่าง — ไม่นับเป็นค่า */
const isBlank = (v: string | null | undefined): boolean => !v || /^[-–—\s]*$/.test(v);
export const isBlankValue = isBlank;
export const hasName = (r: AssetRow): boolean => !isBlank(r.deviceName);
export const nameOf = (r: AssetRow): string => (hasName(r) ? r.deviceName!.trim() : r.assetId);
export const modelOf = (r: AssetRow): string => [r.brand, r.series].filter(Boolean).join(" ");

/**
 * หมวดนี้เรียกอุปกรณ์ด้วยอะไร — "name" เมื่ออย่างน้อยครึ่งหนึ่งตั้งชื่อไว้ (คอมพิวเตอร์: PC-50-30)
 * ไม่ถึงครึ่งใช้ "id": รหัสเป็นตัวหลักของแถว ชื่อ (ถ้ามี) เป็นบรรทัดรอง — ไม่ขึ้น "ยังไม่ตั้งชื่อ" ซ้ำทุกแถว
 * ในหมวดที่ไม่ได้ใช้ชื่ออยู่แล้ว (จอ เมาส์ อุปกรณ์เสริม)
 */
export type NameMode = "name" | "id";
export const nameModeOf = (rows: AssetRow[]): NameMode => (rows.length > 0 && rows.filter(hasName).length * 2 >= rows.length ? "name" : "id");

/** คอลัมน์รายละเอียดคุ้มที่จะมีไหม — ต่ำกว่า 1 ใน 5 ของหมวดที่มีค่า ให้ย้ายไปบรรทัดรองแทนคอลัมน์ที่ว่างเกือบทั้งแถว */
export const detailWorthColumn = (rows: AssetRow[], variant: RowVariant, nowMs: number): boolean =>
  rows.filter((r) => detailLines(variant, r, nowMs).length > 0).length * 5 >= rows.length;

export function fmtShort(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}

/**
 * เครื่องอยู่กับใคร หรืออยู่ที่ไหน — คอลัมน์เดียว
 *
 * อุปกรณ์จำนวนมากไม่มีผู้ถือครองเพราะเป็นเครื่องประจำจุด (กฎข้อ 2 ใน CLAUDE.md: ใช้งานอยู่ต้อง "ตามหาตัวได้"
 * = มีผู้ถือ หรือมีที่ตั้ง/แผนก) จึงขึ้นชื่อคนเมื่อมีคนถือ ไม่มีก็ขึ้นที่ตั้ง
 * `commonSite` = สาขาที่อุปกรณ์ส่วนใหญ่ของหมวดอยู่ — ไม่ขึ้นซ้ำทุกแถว ขึ้นเฉพาะแถวที่อยู่สาขาอื่น
 */
export function whoWhere(r: AssetRow, commonSite: string | null): { main: string; kind: "user" | "place" | "none"; sub: string } {
  const user = holderOf(r);
  const site = r.siteName && r.siteName !== commonSite ? r.siteName : null;
  const loc = r.location?.trim() || null;
  if (user) return { main: user, kind: "user", sub: [loc, r.department?.name, site].filter(Boolean).join(" · ") };
  if (loc) return { main: loc, kind: "place", sub: [r.department?.name, site].filter(Boolean).join(" · ") };
  return { main: r.department?.name ?? "ยังไม่ระบุที่อยู่", kind: r.department ? "place" : "none", sub: site ?? "" };
}

/** สาขาที่พบมากที่สุดในหมวด (null เมื่อไม่มีข้อมูลสาขาเลย) */
export function commonSiteOf(rows: AssetRow[]): string | null {
  const n = new Map<string, number>();
  for (const r of rows) if (r.siteName) n.set(r.siteName, (n.get(r.siteName) ?? 0) + 1);
  let best: string | null = null, max = 0;
  for (const [k, v] of n) if (v > max) { best = k; max = v; }
  return best;
}

export function warrantyInfo(r: AssetRow, nowMs: number): { text: string; late: boolean; known: boolean } {
  if (!r.warrantyEnd) return { text: "ไม่ระบุ", late: false, known: false };
  if (isExpired(r.warrantyEnd, nowMs)) return { text: `หมด ${fmtShort(r.warrantyEnd)}`, late: true, known: true };
  const left = Math.ceil((new Date(r.warrantyEnd).getTime() - nowMs) / DAY);
  if (left <= 30) return { text: `เหลือ ${left} วัน`, late: true, known: true };
  return { text: fmtShort(r.warrantyEnd), late: false, known: true };
}

/** ป้ายชนิดใต้ยี่ห้อ/รุ่น — ใช้กติกาเดิมของหมวด (ROW_CONFIG.typeBadge) */
export const typeBadgeOf = (variant: RowVariant, r: AssetRow): string | null => ROW_CONFIG[variant]?.typeBadge?.(r) ?? null;

/**
 * บรรทัดของคอลัมน์รายละเอียด — คอมพิวเตอร์: ระบบปฏิบัติการ + EDR · หมวดอื่น: ชิปเดิมของหมวด (ROW_CONFIG.chips)
 * ตัดชื่ออุปกรณ์ออก เพราะเป็นตัวหลักของแถวอยู่แล้ว
 */
export function detailLines(variant: RowVariant, r: AssetRow, nowMs: number): { text: string; tone: Tone }[] {
  if (variant === "computer") {
    const out: { text: string; tone: Tone }[] = [{ text: osLabel(r.osLicenseType) ?? "ไม่ระบุ OS", tone: "" }];
    if (r.edrInstalled === true) out.push({ text: "EDR", tone: "ok" });
    else if (r.edrInstalled === false) out.push({ text: "ไม่มี EDR", tone: "warn" });
    const agent = agentLine(r, nowMs);
    if (agent) out.push(agent);
    return out;
  }
  const chips = ROW_CONFIG[variant]?.chips(r, nowMs) ?? [];
  return chips.filter((c) => c.label !== r.deviceName && !isBlank(c.label)).map((c) => ({ text: c.label, tone: c.tone === "bad" ? "crit" : "" }));
}

/**
 * บรรทัดสถานะ Agent ในคอลัมน์ "ระบบ" — เกณฑ์วันเดียวกับช่อง "Agent ไม่รายงานตัว" (CARE.agentStale)
 * ไม่มี Agent แต่ไม่จำเป็นต้องมี (Server/Linux/เครื่องยกเลิก) ไม่ขึ้นบรรทัด
 */
function agentLine(r: AssetRow, nowMs: number): { text: string; tone: Tone } | null {
  if (r.hasAgent === true) {
    if (!r.agentLastSeen) return { text: "Agent ยังไม่รายงาน", tone: "warn" };
    const days = Math.floor((nowMs - new Date(r.agentLastSeen).getTime()) / 86_400_000);
    return days > AGENT_STALE_DAYS ? { text: `Agent เงียบ ${days} วัน`, tone: "warn" } : { text: "Agent", tone: "ok" };
  }
  return agentMissing(r) ? { text: "ไม่มี Agent", tone: "warn" } : null;
}

/** เรื่องที่ต้องดูแลของหมวด — กฎเดิม (ROW_CONFIG.care) เปลี่ยนเฉพาะป้ายและโทนให้เข้ากับหน้านี้ */
export type CareItem = { key: string; label: string; tone: Tone; match: CareRule["match"] };
const CARE_TONE: Record<CareRule["tone"], Tone> = { red: "crit", orange: "warn", amber: "info", slate: "" };
/** หมวดที่ไม่มีทางมีผู้ถือครองเป็นคน (ติดผนัง/เพดาน) — กฎข้อ 2 ใน CLAUDE.md · ไม่นับ "ไม่มีผู้ถือครอง" เป็นเรื่องต้องดูแล */
const NO_HOLDER_CODES = new Set(["08", "12"]);
export function careItems(variant: RowVariant, categoryCode?: string): CareItem[] {
  const rules = (ROW_CONFIG[variant]?.care ?? []).filter((c) => !(c.key === "unassigned" && categoryCode != null && NO_HOLDER_CODES.has(categoryCode)));
  return rules.map((c) => ({
    key: c.key,
    // ไม่มีผู้ถือครองเป็นเรื่องปกติของเครื่องประจำจุด ไม่ใช่ข้อมูลหาย จึงไม่ใช้คำว่า "ยังไม่ผูก"
    label: c.key === "unassigned" ? "ไม่มีผู้ถือครอง" : c.label,
    tone: CARE_TONE[c.tone],
    // เครื่องที่เบิกให้คนที่พิมพ์ชื่อเองก็มีผู้ถือครองแล้ว (กฎเดิมดูแค่พนักงานที่ผูกไว้)
    match: c.key === "unassigned" ? (r) => holderOf(r) == null : c.match,
  }));
}

/**
 * แกนที่ใช้แบ่งสัดส่วนของหมวด (แถบบนสุดของหน้า) — "type" = ช่องประเภทของหมวดนั้น · "brand" = ยี่ห้อ
 * หมวดที่ช่องประเภทว่างเกินครึ่ง (เช่น UPS) แบ่งตามยี่ห้อแทน ไม่งั้นแถบเหลือกลุ่มเดียวชื่อ "ไม่ระบุ"
 */
export type MixAxis = "type" | "brand";
export function mixAxisOf(rows: AssetRow[], variant: RowVariant): MixAxis {
  if (variant === "mobile" || variant === "tablet") return "brand";
  const blank = rows.filter((r) => mixKeyOf(variant, r, "type") === "ไม่ระบุ").length;
  return blank * 2 > rows.length ? "brand" : "type";
}
export function mixKeyOf(variant: RowVariant, r: AssetRow, axis: MixAxis): string {
  const v = axis === "brand" ? r.brand
    : variant === "computer" ? r.deviceType
    : variant === "monitor" ? r.screenSize
    : r.itemType;
  const t = v?.trim();
  if (!t) return "ไม่ระบุ";
  return t === "SERVER" ? "Server" : t;
}
export const MIX_OTHER = "อื่น ๆ";
/** 5 กลุ่มที่มากที่สุด ที่เหลือรวมเป็น "อื่น ๆ" */
export function buildMix(rows: AssetRow[], variant: RowVariant, top = 5): { key: string; count: number }[] {
  const n = new Map<string, number>(), axis = mixAxisOf(rows, variant);
  for (const r of rows) { const k = mixKeyOf(variant, r, axis); n.set(k, (n.get(k) ?? 0) + 1); }
  const all = [...n].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "th"));
  if (all.length <= top + 1) return all;
  return [...all.slice(0, top), { key: MIX_OTHER, count: all.slice(top).reduce((s, x) => s + x.count, 0) }];
}
export function matchMix(variant: RowVariant, r: AssetRow, key: string, mix: { key: string }[], axis: MixAxis): boolean {
  const k = mixKeyOf(variant, r, axis);
  return key === MIX_OTHER ? !mix.some((m) => m.key === k) : k === key;
}

export type BaseSortKey = "name" | "dev" | "who" | "war" | "st";
/** `x:<key>` = คอลัมน์เพิ่มเติมจากเมนู "คอลัมน์" (EXTRAS) — ผู้ใช้ขอ 2569-10-17 ให้กดเรียงวันที่เพิ่มได้ */
export type SortKey = BaseSortKey | `x:${string}`;
export const SORT_LABEL: Record<BaseSortKey, string> = { name: "ชื่อ / รหัส", dev: "ยี่ห้อ / รุ่น", who: "อยู่กับใคร / ที่ไหน", war: "ประกัน", st: "สถานะ" };
export const extraSortKey = (key: string): SortKey => `x:${key}`;
const extraOf = (k: string): Extra | undefined => (k.startsWith("x:") ? EXTRAS.find((e) => e.key === k.slice(2)) : undefined);
export const isSortKey = (v: string | null): v is SortKey => v != null && (v in SORT_LABEL || extraOf(v) != null);
/** เลขเวลาเติมศูนย์ให้ยาวเท่ากัน (เทียบเป็นข้อความได้) — ไม่ใช้ toISOString() ที่โยน error เมื่อวันที่อ่านไม่ออก */
const timeKey = (d: string | Date | null | undefined): string | null => {
  const t = d ? new Date(d).getTime() : NaN;
  return Number.isFinite(t) && t >= 0 ? String(t).padStart(15, "0") : null;
};

/** เรียงตามคอลัมน์ — แถวที่ไม่มีค่าอยู่ท้ายเสมอไม่ว่าเรียงทิศไหน (เครื่องที่ยังไม่ตั้งชื่อ ไม่ระบุประกัน) */
export function sortRows(rows: AssetRow[], key: SortKey, dir: 1 | -1, commonSite: string | null, mode: NameMode = "name"): AssetRow[] {
  const extra = extraOf(key);
  const val = (r: AssetRow): string | null => {
    // ช่องว่างคืน null = อยู่ท้ายเสมอทั้งสองทิศ (กติกาเดียวกับคอลัมน์หลัก)
    if (extra) return extra.sort ? extra.sort(r) : isBlank(extra.get(r, 0)) ? null : extra.get(r, 0);
    switch (key) {
      case "name": return mode === "id" ? r.assetId : hasName(r) ? nameOf(r) : null;
      case "dev": return modelOf(r) || null;
      case "who": { const w = whoWhere(r, commonSite); return w.kind === "none" ? null : w.main; }
      case "war": return timeKey(r.warrantyEnd);
      case "st": return statusLabel(r.status);
      default: return null;
    }
  };
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null || y == null) return x == null && y == null ? a.assetId.localeCompare(b.assetId) : x == null ? 1 : -1;
    return dir * x.localeCompare(y, "th", { numeric: true }) || a.assetId.localeCompare(b.assetId);
  });
}

export const searchTextOf = (r: AssetRow): string =>
  [r.assetId, ...(r.previousAssetIds ?? []), r.itemType, r.deviceName, r.brand, r.series, r.serialNo, r.assignedEmployee?.fullName, r.assignedEmployee?.nickname, r.recipientName,
    r.department?.name, r.location, r.siteName, r.phoneNumber, r.deskPhoneNumber, r.imei, r.ipAddress, r.label].filter(Boolean).join(" ").toLowerCase();

/**
 * ตัวกรองในแผง "ตัวกรอง" — หนึ่งรายการ = หนึ่งช่องเลือก ตัวเลือกมาจากค่าที่มีจริงในหมวด (filterOptions)
 * แถวที่ช่องนั้นว่างเลือกได้ด้วยตัวเลือก "ไม่ระบุ" (NONE_VALUE) — ใช้ตามหาข้อมูลที่ยังกรอกไม่ครบ
 * คีย์ของแต่ละตัวเป็นชื่อพารามิเตอร์ใน URL ด้วย ห้ามซ้ำกับ q/st/type/care/sort/dir/p/v
 */
export type MoreFilter = { key: string; label: string; get: (r: AssetRow) => string | null | undefined };
export const NONE_VALUE = "__none__";
export const NONE_LABEL = "ไม่ระบุ";
const kindOf = (variant: RowVariant, r: AssetRow): string | null => { const k = mixKeyOf(variant, r, "type"); return k === "ไม่ระบุ" ? null : k; };
export function moreFiltersFor(variant: RowVariant): MoreFilter[] {
  const list: MoreFilter[] = [
    { key: "dept", label: "แผนก", get: (r) => r.department?.name },
    { key: "site", label: "สาขา", get: (r) => r.siteName },
    { key: "loc", label: "ที่ตั้ง", get: (r) => r.location },
    { key: "brand", label: "ยี่ห้อ", get: (r) => r.brand },
    { key: "kind", label: variant === "computer" ? "ชนิดเครื่อง" : variant === "monitor" ? "ขนาดจอ" : "ประเภท", get: (r) => kindOf(variant, r) },
  ];
  if (variant === "computer") {
    list.push({ key: "os", label: "ระบบปฏิบัติการ", get: (r) => osLabel(r.osLicenseType) });
    list.push({ key: "edr", label: "EDR", get: (r) => (r.edrInstalled === true ? "มี EDR" : r.edrInstalled === false ? "ไม่มี EDR" : null) });
    list.push({ key: "agent", label: "Agent", get: (r) => (r.hasAgent === true ? "มี Agent" : r.hasAgent === false ? "ไม่มี Agent" : null) });
  }
  list.push({ key: "holder", label: "ผู้ถือครอง", get: (r) => (holderOf(r) ? "มีผู้ถือครอง" : "ไม่มีผู้ถือครอง") });
  return list;
}
/** ทุกคีย์ที่อาจมี (ทุกหมวดรวมกัน) — ใช้อ่านค่าจาก URL */
export const MORE_KEYS = ["dept", "site", "loc", "brand", "kind", "os", "edr", "agent", "holder"] as const;
const norm = (v: string | null | undefined): string => (isBlank(v) ? "" : v!.trim());
/** ค่าที่มีจริงเรียงตามตัวอักษร ต่อท้ายด้วย NONE_VALUE เมื่อมีแถวที่ช่องนี้ว่าง */
export function filterOptions(rows: AssetRow[], f: MoreFilter): string[] {
  const seen = new Set<string>();
  let blank = false;
  for (const r of rows) { const v = norm(f.get(r)); if (v) seen.add(v); else blank = true; }
  const list = [...seen].sort((a, b) => a.localeCompare(b, "th", { numeric: true }));
  return blank ? [...list, NONE_VALUE] : list;
}
export const matchMore = (r: AssetRow, f: MoreFilter, value: string): boolean => (value === NONE_VALUE ? norm(f.get(r)) === "" : norm(f.get(r)) === value);

export type ListFilter = { q: string; st: string; type: string; care: string; more: Record<string, string> };
export function filterRows(rows: AssetRow[], f: ListFilter, variant: RowVariant, nowMs: number, mix: { key: string }[], axis: MixAxis): AssetRow[] {
  const needle = f.q.trim().toLowerCase();
  const rule = f.care ? careItems(variant).find((c) => c.key === f.care) : undefined;
  const more = moreFiltersFor(variant).filter((m) => f.more[m.key]);
  return rows.filter((r) =>
    // ไม่เลือกสถานะ = ทรัพย์สินขององค์กร: เครื่องที่โอนออกแล้วไม่ขึ้น เว้นแต่กำลังค้นหา (ตามหาเครื่องที่ยกให้ไปแล้วได้)
    (f.st ? r.status === f.st : r.status !== "transferred" || f.q.trim() !== "") &&
    (!f.type || matchMix(variant, r, f.type, mix, axis)) &&
    (!rule || rule.match(r, nowMs)) &&
    more.every((m) => matchMore(r, m, f.more[m.key])) &&
    (!needle || searchTextOf(r).includes(needle)));
}

/**
 * ช่องเพิ่มเติมของอุปกรณ์ — ใช้ทั้งเมนู "คอลัมน์" (เปิดแล้วขึ้นเป็นบรรทัดใต้ยี่ห้อ/รุ่น) แผงเครื่อง และไฟล์ส่งออก
 * หมวดไหนไม่มีค่าเลยในช่องใด ช่องนั้นไม่ขึ้นในเมนู (ดู extrasFor)
 */
/** sort: ค่าที่ใช้เรียงเมื่อข้อความที่แสดงเรียงตามตัวอักษรไม่ถูก (วันที่ ราคา) · kind "date": กล่องเรียงใช้คำ "ล่าสุด/เก่าสุด" */
export type Extra = { key: string; label: string; get: (r: AssetRow, nowMs: number) => string; sort?: (r: AssetRow) => string | null; kind?: "date" };
export const EXTRAS: Extra[] = [
  { key: "serialNo", label: "Serial No.", get: (r) => r.serialNo ?? "" },
  { key: "cpu", label: "CPU", get: (r) => r.cpu ?? "" },
  { key: "ram", label: "RAM", get: (r) => r.ram ?? "" },
  { key: "screenSize", label: "ขนาดหน้าจอ", get: (r) => r.screenSize ?? "" },
  { key: "monitors", label: "จอที่ผูก", get: (r) => (r.linkedMonitors ?? []).map((m) => [m.assetId, m.brand, m.screenSize].filter(Boolean).join(" ")).join(", ") },
  { key: "parent", label: "ผูกกับ", get: (r) => (r.parentAsset ? [r.parentAsset.assetId, r.parentAsset.deviceName].filter(Boolean).join(" ") : "") },
  { key: "phone", label: "เบอร์โทร", get: (r) => r.phoneNumber ?? "" },
  { key: "imei", label: "IMEI", get: (r) => r.imei ?? "" },
  { key: "sim", label: "แพ็คเกจซิม", get: (r) => [r.simPackage, r.simPackagePrice != null ? formatCurrency(r.simPackagePrice) + (r.simBillingCycle === "monthly" ? "/เดือน" : r.simBillingCycle === "yearly" ? "/ปี" : "") : null].filter(Boolean).join(" · ") },
  { key: "deskPhone", label: "เบอร์โต๊ะ", get: (r) => r.deskPhoneNumber ?? "" },
  { key: "ip", label: "IP / Port", get: (r) => [r.ipAddress, r.port != null ? `port ${r.port}` : null, r.deviceNumber != null ? `#${r.deviceNumber}` : null].filter(Boolean).join(" · ") },
  { key: "label", label: "Label", get: (r) => r.label ?? "" },
  { key: "battery", label: "เปลี่ยนแบตถัดไป", get: (r) => (r.upsNextBattery ? formatDate(r.upsNextBattery) : ""), sort: (r) => timeKey(r.upsNextBattery), kind: "date" },
  { key: "numberLabel", label: "NO", get: (r) => r.numberLabel ?? "" },
  { key: "site", label: "สาขา", get: (r) => r.siteName ?? "" },
  { key: "assignedDate", label: "วันที่เบิก", get: (r) => (r.assignedDate ? formatDate(r.assignedDate) : ""), sort: (r) => timeKey(r.assignedDate), kind: "date" },
  { key: "dateAdded", label: "วันที่เพิ่ม", get: (r) => (r.dateAdded ? formatDate(r.dateAdded) : ""), sort: (r) => timeKey(r.dateAdded), kind: "date" },
  { key: "price", label: "ราคา", get: (r) => (r.purchasePrice != null ? formatCurrency(r.purchasePrice) : ""), sort: (r) => (r.purchasePrice != null ? String(Math.round(Number(r.purchasePrice) * 100)).padStart(15, "0") : null) },
  { key: "vendor", label: "ผู้ขาย", get: (r) => r.vendorName ?? "" },
  { key: "agent", label: "Agent รายงานล่าสุด", get: (r) => (r.agentLastSeen ? formatDate(r.agentLastSeen) : r.hasAgent === true ? "ยังไม่เคยรายงาน" : r.hasAgent === false ? "ไม่มี Agent" : ""), sort: (r) => timeKey(r.agentLastSeen), kind: "date" },
  { key: "remark", label: "หมายเหตุ", get: (r) => r.remark ?? "" },
];
export const extrasFor = (rows: AssetRow[], nowMs: number): Extra[] => EXTRAS.filter((e) => rows.some((r) => !isBlank(e.get(r, nowMs))));

/**
 * หัวเรื่องของแผงเครื่อง — ชื่อที่ตั้งไว้ ถ้าไม่มีใช้ยี่ห้อ/รุ่น แล้วจึงเป็นรหัส
 * (หมวดที่ไม่ได้ตั้งชื่อ รหัสอยู่บรรทัดรองของแผงอยู่แล้ว ไม่ขึ้นรหัสซ้ำสองบรรทัด)
 */
export function panelTitle(r: AssetRow): { title: string; line: string } {
  const model = modelOf(r);
  if (hasName(r)) return { title: nameOf(r), line: model };
  return model ? { title: model, line: "" } : { title: r.assetId, line: "" };
}

/** รายการ "ชื่อช่อง → ค่า" ของแผงเครื่อง — ช่องที่ไม่มีค่าไม่ขึ้น */
export function panelFacts(variant: RowVariant, r: AssetRow, nowMs: number): { label: string; value: string; late?: boolean }[] {
  const war = warrantyInfo(r, nowMs);
  const out: { label: string; value: string; late?: boolean }[] = [];
  const type = typeBadgeOf(variant, r);
  if (type) out.push({ label: "ชนิด", value: type === "SERVER" ? "Server" : type });
  if (variant === "computer") {
    out.push({ label: "ระบบปฏิบัติการ", value: osLabel(r.osLicenseType) ?? "ไม่ระบุ" });
    out.push({ label: "EDR", value: r.edrInstalled === true ? "ติดตั้งแล้ว" : r.edrInstalled === false ? "ยังไม่ติดตั้ง" : "ไม่ระบุ" });
  }
  for (const e of EXTRAS) {
    if (e.key === "agent" || e.key === "remark" || e.key === "site") continue;
    const v = e.get(r, nowMs);
    // ค่าที่กรอกเป็น "-" ไม่ขึ้น · ค่าที่ซ้ำกับบรรทัด "ชนิด" ไม่ขึ้นซ้ำ (จอ: ชนิดคือขนาดหน้าจอ)
    if (!isBlank(v) && v !== type) out.push({ label: e.label, value: v });
  }
  out.push({ label: "ประกัน", value: war.text, late: war.late });
  if (variant === "computer") out.push({ label: "Agent รายงานล่าสุด", value: r.agentLastSeen ? formatDate(r.agentLastSeen) : r.hasAgent ? "ยังไม่เคยรายงาน" : "ไม่ได้ผูก Agent" });
  const n = r.repairCount ?? 0;
  out.push({ label: "ประวัติซ่อม", value: n > 0 ? `${n} ครั้ง${r.repairCost ? ` · ${formatCurrency(r.repairCost)}` : ""}` : "ยังไม่เคยซ่อม" });
  if (!isBlank(r.remark)) out.push({ label: "หมายเหตุ", value: r.remark! });
  return out;
}

/** แถวของไฟล์ส่งออก — ทุกช่องเสมอ ไม่ขึ้นกับคอลัมน์ที่เปิดอยู่บนจอ */
export function exportRow(variant: RowVariant, r: AssetRow, nowMs: number): Record<string, string | number> {
  const row: Record<string, string | number> = {
    "รหัสอุปกรณ์": r.assetId,
    "ชื่ออุปกรณ์": r.deviceName ?? "",
    "ประเภท": r.itemType ?? r.deviceType ?? "",
    "ยี่ห้อ": r.brand ?? "",
    "รุ่น": r.series ?? "",
    "ผู้ถือครอง": holderOf(r) ?? "",
    "แผนก": r.department?.name ?? "",
    "สถานที่": r.location ?? "",
    "สาขา": r.siteName ?? "",
    "สถานะ": statusLabel(r.status),
    "ประกันหมด": r.warrantyEnd ? formatDate(r.warrantyEnd) : "",
  };
  if (variant === "computer") {
    row["ระบบปฏิบัติการ"] = osLabel(r.osLicenseType) ?? "";
    row["EDR"] = r.edrInstalled === true ? "มี" : r.edrInstalled === false ? "ไม่มี" : "";
  }
  for (const e of EXTRAS) if (e.key !== "site") row[e.label] = e.get(r, nowMs);
  row["ซ่อม (ครั้ง)"] = r.repairCount ?? 0;
  row["ใบซ่อมที่เปิดอยู่"] = r.openRepair?.ticketNo ?? "";
  return row;
}
