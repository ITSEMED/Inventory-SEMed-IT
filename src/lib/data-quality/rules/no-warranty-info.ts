import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** ไม่มีทั้งวันหมดประกันและหมายเหตุประกัน */
const rule: Rule = {
  id: "no-warranty-info",
  title: "ไม่มีข้อมูลประกัน",
  description: "ไม่มีทั้งวันหมดประกัน (warranty_end) และหมายเหตุประกัน (warranty_advice)",
  severity: "info",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        warrantyEnd: null,
        OR: [{ warrantyAdvice: null }, { warrantyAdvice: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "ไม่มีข้อมูลประกันเลย",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
