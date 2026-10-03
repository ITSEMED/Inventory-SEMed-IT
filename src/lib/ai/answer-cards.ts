import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { formatDate } from "@/lib/utils";

/**
 * การ์ดข้อมูลใต้คำตอบของผู้ช่วย AI (/assistant) — สร้างจาก "ผลของ tool" ที่ AI เรียกจริงในรอบนั้น
 * ไม่ได้ให้ AI แต่งโครงสร้างเอง ตัวเลขในการ์ดจึงตรงกับฐานข้อมูลเสมอ แม้ข้อความที่ AI เรียบเรียงจะคลาดเคลื่อน
 * ไฟล์นี้เป็นฟังก์ชันล้วน (ไม่แตะฐานข้อมูล) — รูปร่างของ result ต้องตรงกับที่ src/lib/ai/tools.ts คืน
 * แก้ tools.ts เมื่อไรต้องแก้ไฟล์นี้คู่กัน (มีเทสต์คุมใน answer-cards.test.ts)
 */

export type CardTone = "ok" | "info" | "warn" | "crit" | "muted";

export type AnswerCard =
  | { kind: "number"; title: string; value: number; unit: string }
  | { kind: "status"; title: string; total: number; items: { label: string; count: number; tone: CardTone }[] }
  | { kind: "ranked"; title: string; total: number; items: { label: string; count: number }[]; more: number }
  | {
      kind: "assets"; title: string; note?: string; noteTone?: CardTone; more: number;
      href?: string; hrefLabel?: string;
      items: { assetId: string; name: string; sub: string; status?: string; tone?: CardTone; right?: string }[];
    }
  | { kind: "asset"; assetId: string; name: string; status?: string; tone?: CardTone; rows: { label: string; value: string }[] };

export type ToolCall = { name: string; args: Record<string, unknown>; result: unknown };

const MAX_CARDS = 3;
const MAX_ROWS = 10;
const MAX_RANKED = 8;

const STATUS_TONE: Record<string, CardTone> = { active: "ok", spare: "info", repair: "warn", retired: "muted", lost: "crit" };
const STATUS_ORDER = ["active", "spare", "retired", "repair", "lost"];
const GROUP_LABEL: Record<string, string> = { category: "หมวด", department: "แผนก", site: "สาขา" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function statusLabel(s: unknown): string | undefined {
  const k = str(s);
  return k ? (ASSET_STATUS_LABEL as Record<string, string>)[k] ?? k : undefined;
}
const statusTone = (s: unknown): CardTone | undefined => STATUS_TONE[str(s)];

/** "01 เครื่องคอมพิวเตอร์" → "เครื่องคอมพิวเตอร์" (ตัดรหัสนำหน้าที่ tool ใส่มาให้ AI อ่าน) */
const stripCode = (s: string) => s.replace(/^[A-Z0-9]{1,12}\s+(?=\S)/, "");

function assetName(a: Obj): string {
  const dev = str(a.deviceName);
  if (dev) return dev;
  const bs = [str(a.brand), str(a.series)].filter(Boolean).join(" ");
  return bs || stripCode(str(a.category)) || "ไม่ระบุชื่อ";
}

function assetSub(a: Obj): string {
  const parts = [str(a.department), str(a.assignedTo), str(a.location)].filter(Boolean);
  return parts.length ? parts.join(" · ") : "ไม่ระบุแผนก";
}

function countCard(result: Obj): AnswerCard | null {
  const total = num(result.total);
  if (total != null) return { kind: "number", title: "อุปกรณ์ทั้งหมดในทะเบียน", value: total, unit: "เครื่อง" };

  const groupBy = str(result.groupBy);
  const counts = (Array.isArray(result.counts) ? result.counts : [])
    .filter(isObj)
    .map((c) => ({ key: str(c.key), count: num(c.count) ?? 0 }))
    .filter((c) => c.key && c.count > 0);
  if (!counts.length) return null;
  const sum = counts.reduce((a, c) => a + c.count, 0);

  if (groupBy === "status") {
    const items = counts
      .sort((a, b) => STATUS_ORDER.indexOf(a.key) - STATUS_ORDER.indexOf(b.key))
      .map((c) => ({ label: statusLabel(c.key) ?? c.key, count: c.count, tone: statusTone(c.key) ?? "muted" }));
    return { kind: "status", title: "อุปกรณ์แยกตามสถานะ", total: sum, items };
  }

  const sorted = counts.sort((a, b) => b.count - a.count);
  return {
    kind: "ranked",
    title: `อุปกรณ์แยกตาม${GROUP_LABEL[groupBy] ?? "กลุ่ม"}`,
    total: sum,
    items: sorted.slice(0, MAX_RANKED).map((c) => ({ label: groupBy === "department" ? c.key : stripCode(c.key), count: c.count })),
    more: Math.max(0, sorted.length - MAX_RANKED),
  };
}

function listCard(call: ToolCall, result: Obj): AnswerCard | null {
  const assets = (Array.isArray(result.assets) ? result.assets : []).filter(isObj).filter((a) => str(a.assetId));
  if (!assets.length) return null;
  const isWarranty = call.name === "warranty_expiring";

  const items = assets.slice(0, MAX_ROWS).map((a) => {
    const days = num(a.daysLeft);
    return {
      assetId: str(a.assetId),
      name: assetName(a),
      sub: assetSub(a),
      status: statusLabel(a.status),
      tone: statusTone(a.status),
      right: isWarranty && str(a.warrantyEnd) ? `${formatDate(str(a.warrantyEnd))}${days != null ? ` · อีก ${days} วัน` : ""}` : undefined,
    };
  });

  let title = `พบ ${assets.length} เครื่อง`;
  let note: string | undefined;
  let noteTone: CardTone | undefined;
  let href: string | undefined;
  let hrefLabel: string | undefined;

  if (isWarranty) {
    title = `ประกันหมดภายใน ${num(result.days) ?? 90} วัน · ${assets.length} เครื่อง`;
    const first = num(assets[0].daysLeft);
    if (first != null) { note = `ใกล้สุดอีก ${first} วัน`; noteTone = first <= 7 ? "crit" : "warn"; }
    href = "/alerts"; hrefLabel = "เปิดในหน้าแจ้งเตือน";
  } else if (call.name === "find_by_user") {
    const who = str(call.args.userName);
    title = who ? `อุปกรณ์ของ “${who}” · ${assets.length} เครื่อง` : title;
  } else {
    const q = str(call.args.query);
    title = q ? `ผลค้นหา “${q}” · ${assets.length} เครื่อง` : `ผลค้นหา · ${assets.length} เครื่อง`;
  }

  return { kind: "assets", title, note, noteTone, items, more: Math.max(0, assets.length - MAX_ROWS), href, hrefLabel };
}

function detailCard(r: Obj): AnswerCard | null {
  const assetId = str(r.assetId);
  if (!assetId) return null;
  const spec = isObj(r.computerSpecs) ? r.computerSpecs : null;
  const pairs: [string, string][] = [
    ["หมวด", stripCode(str(r.category))],
    ["ยี่ห้อ / รุ่น", [str(r.brand), str(r.series)].filter(Boolean).join(" ")],
    ["Serial No.", str(r.serialNo)],
    ["แผนก", str(r.department)],
    ["ผู้ถือครอง", str(r.assignedTo)],
    ["สาขา", stripCode(str(r.site))],
    ["สถานที่", str(r.location)],
    ["CPU", spec ? str(spec.cpu) : ""],
    ["RAM", spec ? str(spec.ram) : ""],
    ["Storage", spec ? str(spec.storage) : ""],
    ["วันที่เพิ่ม", str(r.dateAdded) ? formatDate(str(r.dateAdded)) : ""],
    ["ประกันหมด", str(r.warrantyEnd) ? formatDate(str(r.warrantyEnd)) : ""],
    ["ผู้ขาย", str(r.vendor)],
  ];
  return {
    kind: "asset", assetId, name: assetName(r), status: statusLabel(r.status), tone: statusTone(r.status),
    rows: pairs.filter(([, v]) => v).map(([label, value]) => ({ label, value })),
  };
}

/** แปลงผลของ tool ที่ AI เรียกในคำถามนี้เป็นการ์ด — ผลที่ผิดพลาด/ว่าง/ซ้ำกันถูกข้าม สูงสุด 3 ใบ */
export function buildAnswerCards(calls: ToolCall[]): AnswerCard[] {
  const out: AnswerCard[] = [];
  const seen = new Set<string>();
  for (const call of calls) {
    if (!isObj(call.result) || call.result.error) continue;
    let card: AnswerCard | null = null;
    if (call.name === "count_assets") card = countCard(call.result);
    else if (call.name === "search_assets" || call.name === "find_by_user" || call.name === "warranty_expiring") card = listCard(call, call.result);
    else if (call.name === "get_asset_detail") card = detailCard(call.result);
    if (!card) continue;
    const key = card.kind === "asset" ? `asset:${card.assetId}` : `${card.kind}:${card.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(card);
  }
  // AI มักไล่เปิดรายละเอียดทีละเครื่องหลังได้รายการมาแล้ว — ถ้ามีการ์ดรายการอยู่ ไม่ต้องโชว์การ์ดรายเครื่องซ้ำ
  const hasList = out.some((c) => c.kind === "assets");
  return (hasList ? out.filter((c) => c.kind !== "asset") : out).slice(0, MAX_CARDS);
}
