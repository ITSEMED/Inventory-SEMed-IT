import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีราคาซื้อ หรือ วิธีได้มา — กระทบ Lifecycle/งบประมาณเฟสถัดไป */
const rule: Rule = {
  id: "missing-price-source",
  title: "ไม่มีราคา/แหล่งที่มา",
  description: "ไม่มีราคาซื้อ (purchase_price) หรือวิธีได้มา (acquisition_source) — จำเป็นต่อการคิดค่าเสื่อม/งบ",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        OR: [{ purchasePrice: null }, { acquisitionSource: null }],
      },
      select: { assetId: true, deviceName: true, brand: true, purchasePrice: true, acquisitionSource: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => {
      const missing = [
        a.purchasePrice == null ? "ราคาซื้อ" : null,
        a.acquisitionSource == null ? "วิธีได้มา" : null,
      ].filter(Boolean);
      return {
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: `ไม่มี: ${missing.join(", ")}`,
        href: `/assets/item/${a.assetId}`,
      };
    });
  },
};
export default rule;
