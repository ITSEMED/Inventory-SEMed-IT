import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { limiterIp } from "@/lib/client-ip";
import type { AssetBrief } from "@/lib/logs-display.pure";
import { OFFICE_IPS_KEY, decodeClientInfo, parseOfficeIps, type ClientInfo, type ClientKind, type OfficeIp } from "@/lib/client-info.pure";

/**
 * ข้อมูลประกอบแถวของหน้า /logs (mockup docs/mockups/logs-device-nx-a.src.html)
 * - แถวของอุปกรณ์: ประเภท ชื่อเครื่อง สาขา ที่อยู่ แผนก ผู้ใช้ — สภาพ **ตอนนี้** ของเครื่อง ไม่ใช่ตอนเกิดเหตุการณ์
 * - แถวหน้าสาธารณะ/ล็อกอินไม่สำเร็จ: อุปกรณ์ผู้เข้าชม (audit_logs.client) + เครือข่ายบริษัทหรือไม่
 */

/** แถว log ของอุปกรณ์อ้างเครื่องได้ 2 แบบ: entityRef = เลขทรัพย์สิน หรือ entityId = asset.id */
export type { AssetBrief };
export const PUBLIC_LOG_ENTITIES = ["track_lookup", "login_fail"];

export async function loadAssetBriefs(rows: { id: number; entity: string; entityId: number | null; entityRef: string | null }[]): Promise<Map<number, AssetBrief | null>> {
  const assetRows = rows.filter((r) => r.entity === "asset");
  const out = new Map<number, AssetBrief | null>();
  if (!assetRows.length) return out;
  const refs = [...new Set(assetRows.map((r) => r.entityRef).filter((x): x is string => !!x))];
  const ids = [...new Set(assetRows.map((r) => r.entityId).filter((x): x is number => x != null))];
  const assets = await prisma.asset.findMany({
    where: { OR: [...(refs.length ? [{ assetId: { in: refs } }] : []), ...(ids.length ? [{ id: { in: ids } }] : [])] },
    select: {
      id: true, assetId: true, deviceName: true, brand: true, series: true, location: true,
      category: { select: { nameTh: true } }, site: { select: { name: true } }, department: { select: { name: true } },
      floorRoom: { select: { label: true } }, assignedEmployee: { select: { fullName: true } },
    },
  });
  const brief = (a: (typeof assets)[number]): AssetBrief => ({
    assetId: a.assetId, cat: a.category.nameTh, name: a.deviceName, model: [a.brand, a.series].filter(Boolean).join(" ") || null,
    site: a.site?.name ?? null, loc: a.location, dept: a.department?.name ?? null, user: a.assignedEmployee?.fullName ?? null, room: a.floorRoom?.label ?? null,
  });
  const byRef = new Map(assets.map((a) => [a.assetId, a])), byId = new Map(assets.map((a) => [a.id, a]));
  for (const r of assetRows) {
    const a = (r.entityRef && byRef.get(r.entityRef)) || (r.entityId != null ? byId.get(r.entityId) : undefined);
    out.set(r.id, a ? brief(a) : null);
  }
  return out;
}

/** ตัวกรอง "ประเภทอุปกรณ์" / "สาขา" — คืนเงื่อนไขของแถว asset ที่ผูกกับเครื่องที่ตรง (ไม่มีเครื่องเลย = เงื่อนไขที่ไม่มีแถวไหนผ่าน) */
export async function assetScope(cat: string, site: string): Promise<Prisma.AuditLogWhereInput | null> {
  if (cat === "all" && site === "all") return null;
  const assets = await prisma.asset.findMany({
    where: { ...(cat !== "all" ? { category: { code: cat } } : {}), ...(site !== "all" ? { site: { code: site } } : {}) },
    select: { id: true, assetId: true },
  });
  if (!assets.length) return { id: -1 };
  return { entity: "asset", OR: [{ entityRef: { in: assets.map((a) => a.assetId) } }, { entityId: { in: assets.map((a) => a.id) } }] };
}

export async function deviceFilterOptions() {
  const [cats, sites] = await Promise.all([
    prisma.assetCategory.findMany({ select: { code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.site.findMany({ where: { kind: "branch" }, select: { code: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { cats: cats.map((c) => ({ value: c.code, label: c.nameTh })), sites: sites.map((s) => ({ value: s.code, label: s.name })) };
}

/** ตัวกรองอุปกรณ์ผู้เข้าชม (?dev=) — "other" รวมแถวเก่าที่ยังไม่ได้เก็บด้วย */
export const VISITOR_KINDS: ClientKind[] = ["android", "ios", "ipad", "pc", "other"];
export function visitorScope(dev: string): Prisma.AuditLogWhereInput | null {
  if (!VISITOR_KINDS.includes(dev as ClientKind)) return null;
  const base = { entity: { in: PUBLIC_LOG_ENTITIES } };
  if (dev === "other") return { ...base, OR: [{ client: null }, { client: { startsWith: "other|" } }] };
  return { ...base, client: { startsWith: `${dev}|` } };
}

/** สัดส่วนอุปกรณ์ของผู้เข้าชมในช่วงที่เลือก · `unknownOld` = แถวก่อนเริ่มเก็บ (client ว่าง) */
export async function visitorSummary(where: Prisma.AuditLogWhereInput): Promise<{ counts: Record<ClientKind, number>; unknownOld: number; total: number }> {
  const rows = await prisma.auditLog.findMany({ where: { AND: [where, { entity: { in: PUBLIC_LOG_ENTITIES } }] }, select: { client: true }, take: 20_000 });
  const counts: Record<ClientKind, number> = { android: 0, ios: 0, ipad: 0, pc: 0, other: 0 };
  let unknownOld = 0;
  for (const r of rows) {
    const c = decodeClientInfo(r.client);
    if (!c) { unknownOld++; counts.other++; } else counts[c.kind]++;
  }
  return { counts, unknownOld, total: rows.length };
}

export async function loadOfficeIps(): Promise<OfficeIp[]> {
  return parseOfficeIps((await prisma.appSetting.findUnique({ where: { key: OFFICE_IPS_KEY } }))?.value);
}

/** ข้อมูลผู้เข้าชมของแถวหนึ่ง — เครือข่ายเป็น null ถ้ายังไม่ได้ตั้ง IP ของบริษัท (ไม่เดาว่า "ภายนอก") */
export function visitorOf(row: { entity: string; entityRef: string | null; client: string | null }, office: OfficeIp[]): { client: ClientInfo | null; net: string | null } | undefined {
  if (!PUBLIC_LOG_ENTITIES.includes(row.entity)) return undefined;
  const hit = row.entityRef ? office.find((o) => limiterIp(o.ip) === row.entityRef) : undefined;
  return { client: decodeClientInfo(row.client), net: office.length === 0 ? null : hit ? `เครือข่ายบริษัท${hit.label ? ` (${hit.label})` : ""}` : "ภายนอก" };
}
