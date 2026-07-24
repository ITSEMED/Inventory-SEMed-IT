import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { dateProblems } from "../predicates";

/** วันที่ที่เป็นไปไม่ได้ เช่น ประกันหมดก่อนรับเข้า / จ่ายก่อนรับเข้า */
const rule: Rule = {
  id: "impossible-dates",
  title: "วันที่ขัดแย้งกันเอง",
  description: "วันหมดประกันหรือวันจ่ายอยู่ก่อนวันรับเข้า",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, dateAdded: { not: null } },
      select: { assetId: true, deviceName: true, brand: true, dateAdded: true, warrantyEnd: true, assignedDate: true },
      orderBy: { assetId: "asc" },
    });
    const out = [];
    for (const a of rows) {
      const probs = dateProblems({ dateAdded: a.dateAdded, warrantyEnd: a.warrantyEnd, assignedDate: a.assignedDate });
      if (probs.length === 0) continue;
      out.push({
        assetId: a.assetId,
        label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
        detail: probs.join(" · "),
        href: `/assets/item/${a.assetId}`,
      });
    }
    return out;
  },
};
export default rule;
