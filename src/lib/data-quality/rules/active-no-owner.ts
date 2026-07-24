import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/** active แต่ไม่มีผู้ถือครอง (ผิด Business Rule 2). alerts.ts มี logic นี้อยู่แล้ว — ที่นี่ให้ลิงก์ไปจัดการต่อ */
const rule: Rule = {
  id: "active-no-owner",
  title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง",
  description: "อุปกรณ์สถานะ active แต่ไม่มี assigned_to (ผิดกฎ) — ดูรวมที่หน้าการแจ้งเตือน",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: "active", assignedTo: null },
      select: { assetId: true, deviceName: true, brand: true },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: "active แต่ไม่มีผู้ถือครอง",
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
