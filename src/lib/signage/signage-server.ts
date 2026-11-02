import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { todayISOInThailand } from "@/lib/utils";
import { type Hours, type Orientation, mediaForScreen } from "./signage.pure";
import type { Schedule } from "./schedule.pure";
import { type SlideDoc, docPaths, parseSlideDoc, validateSlideDoc } from "./slide-doc.pure";
import { BROADCAST_LOOKAHEAD_MS, broadcastsForManifest } from "./broadcast.pure";
import {
  type ManifestItemBase, SIGNAGE_SIGN_TTL_SEC, computeManifestEtag, etagBucket, generateScreenToken, hashScreenToken,
  interpretSignResult, missingSignedPaths, resolveHours, signDocAssets, toManifestItemBase, toMediaLite,
} from "./signage-server.pure";

export { generateScreenToken, hashScreenToken };
export const SIGNAGE_TAG = PAGE_CACHE_TAGS.signage;
export const SIGNAGE_FALLBACK_LOGO = "/semed-logo.png";

/** จอที่ยืนยันตัวด้วย `Authorization: Bearer tv_…` — จอที่ถูกลบ/ไม่พบ = null */
export async function screenFromBearer(req: Request): Promise<{ id: number; siteId: number; orientation: Orientation } | null> {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1]?.trim();
  if (!token) return null;
  const s = await prisma.signageScreen.findUnique({
    where: { tokenHash: hashScreenToken(token) },
    select: { id: true, siteId: true, orientation: true, deletedAt: true },
  });
  if (!s || s.deletedAt) return null;
  return { id: s.id, siteId: s.siteId, orientation: s.orientation as Orientation };
}

export type ManifestItem = {
  id: number; kind: "video" | "image" | "web" | "text"; path: string | null; url: string; durationSec: number | null; name: string;
  repeat: number; schedule: Schedule | null;
  /** ไฟล์อีกแนววาดแบบหมุน/เต็มจอ (ไม่มี = ขอบดำ/ตรงแนว) — ManifestItemBase.fit */
  fit?: ManifestItemBase["fit"];
  /** สไลด์ข้อความ: เอกสาร (ตัดชั้นรูปที่ไฟล์หายแล้ว) + URL เซ็นของรูปในเอกสาร (key = path ใช้เป็น key แคชด้วย) */
  doc?: SlideDoc; assets?: Record<string, string>;
};
/** ประกาศด่วนของจอนี้ (มีผลอยู่ หรือจะเริ่มภายใน 26 ชม.) — หน้าเล่นตัดสินเวลาเอง ลำดับ: ประกาศ > โหมดแขก > รายการ */
export type ManifestBroadcast = { id: number; startsAt: string; endsAt: string | null; content: ManifestItem };
export type Manifest = {
  screen: { id: number; name: string; orientation: Orientation };
  items: ManifestItem[];
  /** manifest เก่าในเครื่องทีวีไม่มีฟิลด์นี้ = ไม่มีประกาศ */
  broadcasts?: ManifestBroadcast[];
  override: { url: string; endsAt: string | null } | null;
  idleLogoUrl: string; hours: Hours; etag: string;
  /** เวลาที่ผู้ดูแลกด "สั่งรีโหลดจอ" ล่าสุด (ISO) — จอเทียบกับค่าที่จำไว้ */
  reloadAt: string | null;
  /** เวลาที่ผู้ดูแลกด "ถ่ายใหม่ตอนนี้" ล่าสุด (ISO) */
  shotAt?: string | null;
};

/** override ที่ยังมีผล (ยังไม่จบ และยังไม่ถึงเวลาสิ้นสุด) — ใช้ร่วมกับ loader (inGuest) */
export function activeOverrideFilter(now: Date) {
  return { endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] };
}
export function overrideUrlForScreen(items: unknown, screenId: number): string | null {
  if (!Array.isArray(items)) return null;
  for (const i of items as { screenId?: unknown; url?: unknown }[]) {
    if (i && Number(i.screenId) === screenId && typeof i.url === "string") return i.url;
  }
  return null;
}

// ส่วนที่ผูกกับ DB แต่ไม่มี URL เซ็น — JSON-safe (ISO string) เพื่อเข้า unstable_cache ได้
// todayISO อยู่ใน key เพราะสื่อมีช่วงวันที่
type CachedManifest = {
  screen: { id: number; name: string; orientation: Orientation };
  siteId: number;
  items: ManifestItemBase[];
  override: { url: string; endsAt: string | null } | null;
  idleLogoPath: string | null;
  hours: Hours;
  reloadAt: string | null;
  shotAt: string | null;
};

const loadCachedManifest = unstable_cache(
  async (screenId: number, todayISO: string): Promise<CachedManifest | null> => {
    const now = new Date();
    const screen = await prisma.signageScreen.findFirst({
      where: { id: screenId, deletedAt: null },
      select: { id: true, name: true, siteId: true, orientation: true, hoursOverride: true, reloadRequestedAt: true, shotRequestedAt: true },
    });
    if (!screen) return null;
    const orientation = screen.orientation as Orientation;
    const [cfg, mediaRows, overrides] = await Promise.all([
      prisma.signageSiteConfig.findUnique({ where: { siteId: screen.siteId } }),
      prisma.signageMedia.findMany({ where: { deletedAt: null }, include: { targets: true } }),
      prisma.signageOverride.findMany({ where: activeOverrideFilter(now), include: { preset: true }, orderBy: { startedAt: "desc" } }),
    ]);
    const chosen = mediaForScreen(mediaRows.map(toMediaLite), { id: screen.id, siteId: screen.siteId, orientation }, todayISO);
    const byId = new Map(mediaRows.map((m) => [m.id, m]));
    const items = chosen.flatMap((c) => {
      const m = byId.get(c.id);
      return m ? [toManifestItemBase(m, orientation)] : [];
    });
    let override: CachedManifest["override"] = null;
    for (const o of overrides) {
      const url = overrideUrlForScreen(o.preset.items, screen.id);
      if (url) { override = { url, endsAt: o.endsAt ? o.endsAt.toISOString() : null }; break; }
    }
    return {
      screen: { id: screen.id, name: screen.name, orientation }, siteId: screen.siteId,
      items, override, idleLogoPath: cfg?.idleLogoPath ?? null,
      hours: resolveHours(screen.hoursOverride, cfg),
      reloadAt: screen.reloadRequestedAt ? screen.reloadRequestedAt.toISOString() : null,
      shotAt: screen.shotRequestedAt ? screen.shotRequestedAt.toISOString() : null,
    };
  },
  ["signage-manifest"],
  { tags: [SIGNAGE_TAG], revalidate: 300 },
);

/** เซ็น URL ของสื่อจอประชาสัมพันธ์ด้วย TTL ยาว (26 ชม.) — แยกจาก getSignedUrls (1 ชม.) ที่ใช้ทั้งแอป; ล้มเหลว = {} */
async function signSignagePaths(paths: string[]): Promise<{ batchOk: boolean; urls: Record<string, string> }> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return { batchOk: true, urls: {} };
  try {
    const res = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrls(unique, SIGNAGE_SIGN_TTL_SEC);
    return interpretSignResult(unique, res);
  } catch (e) {
    console.error("signSignagePaths failed:", (e as Error).message);
    return { batchOk: false, urls: {} };
  }
}

/** เอกสารสไลด์ที่ยังผ่านการตรวจ (ข้อมูลเก่าที่ไม่ผ่านแล้ว = null ข้ามไป ไม่ส่งให้หน้าเล่นพัง) */
function validDoc(raw: unknown): SlideDoc | null {
  const d = parseSlideDoc(raw);
  return d && !validateSlideDoc(d) ? d : null;
}

/** เซ็นไฟล์ของ manifest ไม่ครบ (Storage สะดุด) — route ต้องตอบ 503 ไม่มี ETag ห้ามส่ง items ที่ขาดไปให้จอ */
export class ManifestSigningError extends Error {
  constructor(public missing: string[]) { super(`signage manifest: sign failed for ${missing.length} file(s)`); }
}

export async function buildManifest(screenId: number): Promise<Manifest> {
  const now = new Date();
  const base = await loadCachedManifest(screenId, todayISOInThailand(now));
  if (!base) throw new Error("signage screen not found");
  // override ที่หมดเวลาระหว่างอยู่ในแคชต้องไม่ถูกส่งต่อ
  const override = base.override && (base.override.endsAt === null || new Date(base.override.endsAt) > now) ? base.override : null;

  // ประกาศด่วน: query สดทุกครั้ง (ไม่ผ่านแคชรายวัน — ต้องขึ้นจอในรอบถัดไปทันที) · เนื้อหาเป็นสไลด์หรือสื่อเดิม
  const bcRows = broadcastsForManifest(await prisma.signageBroadcast.findMany({
    where: { endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }], startsAt: { lt: new Date(now.getTime() + BROADCAST_LOOKAHEAD_MS) } },
    include: { media: true },
  }), { id: base.screen.id, siteId: base.siteId }, now.getTime());
  const bcBase = bcRows.flatMap((b) => {
    const content = b.media && !b.media.deletedAt
      ? toManifestItemBase(b.media, base.screen.orientation)
      : b.doc ? { id: -b.id, kind: "text" as const, path: null, webUrl: null, durationSec: null, name: b.title, repeat: 1, schedule: null, doc: validDoc(b.doc) } : null;
    return content ? [{ id: b.id, startsAt: b.startsAt.toISOString(), endsAt: b.endsAt ? b.endsAt.toISOString() : null, content }] : [];
  });

  const paths = [
    ...bcBase.flatMap((b) => (b.content.path ? [b.content.path] : b.content.kind === "text" ? docPaths(b.content.doc ?? null) : [])),
    ...base.items.flatMap((i) => (i.path ? [i.path] : [])),
    ...base.items.flatMap((i) => (i.kind === "text" ? docPaths(i.doc ?? null) : [])),
    ...(base.idleLogoPath ? [base.idleLogoPath] : []),
  ];
  const { batchOk, urls: signed } = await signSignagePaths(paths);
  // เฉพาะ "batch ล้ม" เท่านั้นที่ 503 · ไฟล์เดียวหาย (object not found) → ตัดรายการนั้นทิ้ง ส่ง 200 ต่อ (ETag เปลี่ยนตาม id ที่เหลือ)
  if (!batchOk) throw new ManifestSigningError(paths);
  for (const i of base.items) {
    if (i.kind !== "web" && i.kind !== "text" && !(i.path && signed[i.path])) console.error(`signage manifest: media ${i.id} file missing in storage: ${i.path ?? "(no path)"}`);
  }
  const toItem = (i: ManifestItemBase): ManifestItem[] => {
    if (i.kind === "text") {
      if (!i.doc) return []; // เอกสารเสีย (ไม่น่าเกิด — ตรวจตอนบันทึกแล้ว) = ข้าม
      const { doc, assets } = signDocAssets(i.doc, signed);
      return [{ id: i.id, kind: "text", path: null, url: "", durationSec: i.durationSec, name: i.name, repeat: 1, schedule: i.schedule, doc, assets }];
    }
    const url = i.kind === "web" ? i.webUrl : i.path ? signed[i.path] : null;
    return url ? [{ id: i.id, kind: i.kind, path: i.path, url, durationSec: i.durationSec, name: i.name, repeat: i.repeat, schedule: i.schedule, ...(i.fit ? { fit: i.fit } : {}) }] : [];
  };
  const items = base.items.flatMap(toItem);
  const broadcasts: ManifestBroadcast[] = bcBase.flatMap((b) => toItem(b.content).map((content) => ({ id: b.id, startsAt: b.startsAt, endsAt: b.endsAt, content })));
  // etag จากส่วนไม่มี URL เซ็น + id สุดท้าย + bucket 30 นาที → นิ่งในช่วงเดียวกัน แต่จอได้ URL เซ็นสดทุก bucket
  const etag = computeManifestEtag({ ...base, override, broadcasts: bcBase }, items.map((i) => i.id), etagBucket(now.getTime()));
  return {
    screen: base.screen, items, broadcasts, override,
    idleLogoUrl: (base.idleLogoPath && signed[base.idleLogoPath]) || SIGNAGE_FALLBACK_LOGO,
    hours: base.hours, etag, reloadAt: base.reloadAt, shotAt: base.shotAt,
  };
}
