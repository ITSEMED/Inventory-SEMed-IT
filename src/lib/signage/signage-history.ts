// ป้ายปลายทาง + จำนวนจอของสื่อที่หยุด/หมดอายุ — ใช้ร่วมกันระหว่าง stopMedia (actions/signage.ts) กับงานรายวัน (signage-daily.ts)
// ไฟล์ธรรมดา (ไม่ใช่ "use server") จึงไม่เป็น endpoint
import { prisma } from "@/lib/prisma";
import { type Orientation, mediaForScreen } from "./signage.pure";

type MediaForHistory = {
  id: number; kind: string; landPath: string | null; portPath: string | null; targetMode: string;
  targets: { siteId: number | null; screenId: number | null }[];
};
export type HistoryScreen = { id: number; siteId: number; orientation: string };

/** จอที่ยังไม่ถูกลบ — โหลดครั้งเดียวแล้วส่งให้ describeMediaForHistory หลายสื่อ */
export async function loadHistoryScreens(): Promise<HistoryScreen[]> {
  return prisma.signageScreen.findMany({ where: { deletedAt: null }, select: { id: true, siteId: true, orientation: true } });
}

/** ป้ายปลายทาง + จำนวนจอที่เคยรับสื่อนี้ (นับตามเป้าหมาย + แนวภาพ แบบเดียวกับที่เล่นจริง) */
export async function describeMediaForHistory(m: MediaForHistory, screens: HistoryScreen[]): Promise<{ targetsLabel: string; screenCount: number }> {
  const lite = {
    id: m.id, kind: m.kind === "web" ? "web" as const : "file" as const,
    hasLand: m.kind === "web" || m.landPath !== null, hasPort: m.kind === "web" || m.portPath !== null,
    startsOn: "0000-01-01", endsOn: null, targetMode: m.targetMode as "all" | "sites" | "screens",
    siteIds: m.targets.flatMap((t) => (t.siteId !== null ? [t.siteId] : [])),
    screenIds: m.targets.flatMap((t) => (t.screenId !== null ? [t.screenId] : [])), sortOrder: 0,
  };
  const screenCount = screens.filter((s) => mediaForScreen([lite], { ...s, orientation: s.orientation as Orientation }, "2000-01-01").length > 0).length;
  let targetsLabel = "ทุกสาขา";
  if (lite.targetMode === "sites") {
    const sites = await prisma.site.findMany({ where: { id: { in: lite.siteIds } }, select: { name: true }, orderBy: { id: "asc" } });
    targetsLabel = sites.map((s) => s.name).join(", ") || "ไม่ระบุสาขา";
  } else if (lite.targetMode === "screens") {
    targetsLabel = `${lite.screenIds.length} จอ`;
  }
  return { targetsLabel: targetsLabel.slice(0, 200), screenCount };
}
