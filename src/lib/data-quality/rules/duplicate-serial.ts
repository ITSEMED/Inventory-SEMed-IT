import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";
import { findDuplicateSerials } from "../predicates";

/** serial ซ้ำข้าม asset (ไม่นับ null/ว่าง) */
const rule: Rule = {
  id: "duplicate-serial",
  title: "Serial ซ้ำ",
  description: "หมายเลขซีเรียลเดียวกันถูกใช้กับอุปกรณ์มากกว่า 1 ตัว",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["active", "spare"] }, serialNo: { not: null } },
      select: { assetId: true, serialNo: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    const dups = findDuplicateSerials(rows);
    const nameOf = new Map(rows.map((r) => [r.assetId, r.deviceName ?? r.brand ?? "-"]));
    return dups.map((d) => ({
      assetId: d.assetId,
      label: `${d.assetId} · ${nameOf.get(d.assetId) ?? "-"}`,
      detail: `Serial "${d.serialNo}" ซ้ำกับ ${d.others.join(", ")}`,
      href: `/assets/item/${d.assetId}`,
    }));
  },
};
export default rule;
