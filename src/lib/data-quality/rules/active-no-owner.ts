import "server-only";
import { prisma } from "@/lib/prisma";
import { UNTRACEABLE_ASSET_WHERE, UNTRACEABLE_ASSET_REASON } from "@/lib/untraceable-asset";
import type { Rule } from "../types";

/**
 * active แต่ตามหาตัวไม่เจอ (Business Rule 2) — alerts.ts มีหมวดนี้อยู่แล้ว ที่นี่ให้ลิงก์ไปจัดการต่อ
 * where ใช้ร่วมกันที่ src/lib/untraceable-asset.ts เพื่อไม่ให้สองที่นี้นิยามคนละอย่าง
 */
const rule: Rule = {
  id: "active-no-owner",
  title: "ใช้งานอยู่แต่ตามหาตัวไม่เจอ",
  description: "อุปกรณ์สถานะ active แต่ไม่มีทั้งผู้ถือครอง แผนก และสถานที่ — ไม่มีใครรู้ว่าของอยู่ไหน (ดูรวมที่หน้าการแจ้งเตือน)",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: UNTRACEABLE_ASSET_WHERE,
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: UNTRACEABLE_ASSET_REASON,
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
