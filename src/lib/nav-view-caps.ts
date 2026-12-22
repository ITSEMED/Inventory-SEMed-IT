import type { Capability } from "@/lib/permissions";

/**
 * เส้นทางหลักของแต่ละโมดูล → สิทธิ์ "ดู" ที่ต้องมีถึงจะเปิดหน้า/เห็นเมนู (ADR 0021 เฟส 2b)
 * แหล่งเดียวของทั้ง layout ของโมดูล (<RequireView>) และการซ่อมเมนูใน sidebar — เพิ่มโมดูลใหม่ที่นี่ที่เดียว
 * prefix ที่ยาวกว่าชนะ (เช่น /repairs/requests ใช้ repair:view เหมือน /repairs จึงไม่ต้องแยก)
 *
 * ⚠️ หน้าที่ไม่อยู่ในตารางนี้ (dashboard, today, alerts, profile, reports ฯลฯ) เปิดได้ทุกคนที่ล็อกอิน เหมือนเดิม
 */
export const VIEW_CAP_BY_PREFIX: { prefix: string; cap: Capability }[] = [
  { prefix: "/assets", cap: "asset:view" },
  { prefix: "/defects", cap: "asset:view" },
  { prefix: "/rooms", cap: "asset:view" },
  { prefix: "/stocktake", cap: "asset:view" },
  { prefix: "/loans", cap: "asset:view" },
  { prefix: "/tablets", cap: "asset:view" },
  { prefix: "/stock", cap: "stock:view" },
  { prefix: "/movements", cap: "stock:view" },
  { prefix: "/repairs", cap: "repair:view" },
  { prefix: "/his", cap: "repair:view" },
  { prefix: "/crm", cap: "repair:view" },
  { prefix: "/facility", cap: "repair:view" },
  { prefix: "/maintenance", cap: "repair:view" },
  { prefix: "/pm", cap: "pm:view" },
  { prefix: "/procurement", cap: "procurement:view" },
  { prefix: "/budget", cap: "budget:view" },
  { prefix: "/contracts", cap: "contract:view" },
  { prefix: "/vendors", cap: "masterdata:view" },
  { prefix: "/software", cap: "software:view" },
  { prefix: "/network", cap: "network:view" },
  { prefix: "/signage", cap: "signage:view" },
  { prefix: "/agent-computers", cap: "agent:view" },
  { prefix: "/kb", cap: "kb:view" },
  { prefix: "/performance", cap: "performance:view" },
  { prefix: "/kpi", cap: "kpi:view" },
  { prefix: "/incidents", cap: "kpi:view" },
  { prefix: "/design", cap: "design:view" },
  { prefix: "/ideas", cap: "idea:view" },
  { prefix: "/reports/ideas", cap: "idea:view" },
  { prefix: "/reports/satisfaction", cap: "repair:view" },
  { prefix: "/rca", cap: "rca:view" },
  { prefix: "/pdpa", cap: "pdpa:view" },
  { prefix: "/changes", cap: "change:view" },
  { prefix: "/tools/price-compare", cap: "pricecompare:view" },
  { prefix: "/tools/ip-scanner", cap: "network:view" },
  { prefix: "/access-requests", cap: "access:view" },
];

export function viewCapForPath(path: string): Capability | null {
  let best: { prefix: string; cap: Capability } | null = null;
  for (const e of VIEW_CAP_BY_PREFIX) {
    if ((path === e.prefix || path.startsWith(e.prefix + "/")) && (!best || e.prefix.length > best.prefix.length)) best = e;
  }
  return best?.cap ?? null;
}

/** prefix ที่ผู้ใช้ "ไม่มี" สิทธิ์ดู — ส่งให้ sidebar ซ่อมเมนู */
export function deniedPrefixes(has: (cap: Capability) => boolean): string[] {
  return VIEW_CAP_BY_PREFIX.filter((e) => !has(e.cap)).map((e) => e.prefix);
}
