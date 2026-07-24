import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีรูป */
const rule: Rule = {
  id: "no-image",
  title: "ไม่มีรูปอุปกรณ์",
  description: "อุปกรณ์ที่ยังไม่มีรูป (image_url)",
  severity: "info",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, OR: [{ imageUrl: null }, { imageUrl: "" }] },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ยังไม่มีรูป",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
