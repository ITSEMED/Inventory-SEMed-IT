import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

const SERIAL_CATEGORIES = ["01", "02", "05", "14", "13"]; // computer, monitor, ups, printer, network

/** ไม่มี serial ในหมวดที่ควรมี */
const rule: Rule = {
  id: "missing-serial",
  title: "ไม่มี Serial",
  description: "อุปกรณ์ในหมวดที่ควรมีซีเรียล (คอม/จอ/UPS/ปรินเตอร์/เครือข่าย) แต่เว้นว่าง",
  severity: "warning",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: {
        status: { in: ["active", "spare"] },
        category: { code: { in: SERIAL_CATEGORIES } },
        OR: [{ serialNo: null }, { serialNo: "" }],
      },
      select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
      detail: "ไม่มีหมายเลขซีเรียล",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
