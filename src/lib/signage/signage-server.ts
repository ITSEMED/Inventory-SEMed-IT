import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { todayISOInThailand } from "@/lib/utils";
import { type Hours, type Orientation, mediaForScreen } from "./signage.pure";
import {
  type ManifestItemBase, generateScreenToken, hashScreenToken, resolveHours, toManifestItemBase, toMediaLite,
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
  id: number; kind: "video" | "image" | "web"; path: string | null; url: string; durationSec: number | null; name: string;
};
export type Manifest = {
  screen: { id: number; name: string; orientation: Orientation };
  items: ManifestItem[];
  override: { url: string; endsAt: string | null } | null;
  idleLogoUrl: string; hours: Hours; etag: string;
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
  items: ManifestItemBase[];
  override: { url: string; endsAt: string | null } | null;
  idleLogoPath: string | null;
  hours: Hours;
};

const loadCachedManifest = unstable_cache(
  async (screenId: number, todayISO: string): Promise<CachedManifest | null> => {
    const now = new Date();
    const screen = await prisma.signageScreen.findFirst({
      where: { id: screenId, deletedAt: null },
      select: { id: true, name: true, siteId: true, orientation: true, hoursOverride: true },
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
      screen: { id: screen.id, name: screen.name, orientation },
      items, override, idleLogoPath: cfg?.idleLogoPath ?? null,
      hours: resolveHours(screen.hoursOverride, cfg),
    };
  },
  ["signage-manifest"],
  { tags: [SIGNAGE_TAG], revalidate: 300 },
);

export async function buildManifest(screenId: number): Promise<Manifest> {
  const now = new Date();
  const base = await loadCachedManifest(screenId, todayISOInThailand(now));
  if (!base) throw new Error("signage screen not found");
  // override ที่หมดเวลาระหว่างอยู่ในแคชต้องไม่ถูกส่งต่อ
  const override = base.override && (base.override.endsAt === null || new Date(base.override.endsAt) > now) ? base.override : null;
  // etag จากส่วนไม่มี URL เซ็น → เปลี่ยนเฉพาะเมื่อเนื้อหาเปลี่ยน ไม่ใช่ทุกครั้งที่เซ็นใหม่
  const etag = createHash("sha256").update(JSON.stringify({ ...base, override })).digest("hex").slice(0, 32);

  const paths = [...base.items.flatMap((i) => (i.path ? [i.path] : [])), ...(base.idleLogoPath ? [base.idleLogoPath] : [])];
  const signed = await getSignedUrls(paths);
  const items = base.items.flatMap((i): ManifestItem[] => {
    const url = i.kind === "web" ? i.webUrl : i.path ? signed[i.path] : null;
    return url ? [{ id: i.id, kind: i.kind, path: i.path, url, durationSec: i.durationSec, name: i.name }] : [];
  });
  return {
    screen: base.screen, items, override,
    idleLogoUrl: (base.idleLogoPath && signed[base.idleLogoPath]) || SIGNAGE_FALLBACK_LOGO,
    hours: base.hours, etag,
  };
}
