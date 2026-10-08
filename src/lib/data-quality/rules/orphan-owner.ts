import "server-only";
import { prisma } from "@/lib/prisma";
import type { Rule } from "../types";

/**
 * spare/retired/lost แต่ยังมี assignedTo — ควรถูกคืนไปแล้ว
 * หมายเหตุ: กฎนี้ "ตั้งใจ" รวม retired/lost เข้าคะแนนด้วย ต่างจากกฎ "ข้อมูลไม่ครบ" (warning/info)
 * ที่เว้น retired/lost ไว้ — เพราะของที่ปลดแล้วแต่ยังค้างเจ้าของคือความผิดพลาด integrity ที่ควรบีบให้แก้
 */
const rule: Rule = {
  id: "orphan-owner",
  title: "ครอบครองค้างในของที่เลิกใช้",
  description: "อุปกรณ์สถานะสำรอง/ชำรุด/สูญหาย แต่ยังผูกผู้ถือครองอยู่ (ควรคืนแล้ว)",
  severity: "critical",
  scope: "asset",
  async run() {
    const rows = await prisma.asset.findMany({
      where: { status: { in: ["spare", "retired", "lost", "transferred"] }, assignedTo: { not: null } },
      select: { assetId: true, deviceName: true, brand: true, status: true, assignedEmployee: { select: { fullName: true } } },
      orderBy: { assetId: "asc" },
    });
    return rows.map((a) => ({
      assetId: a.assetId,
      label: `${a.assetId} · ${a.deviceName ?? a.brand ?? "-"}`,
      detail: `สถานะ ${a.status} แต่ยังถือครองโดย ${a.assignedEmployee?.fullName ?? "-"}`,
      href: `/assets/item/${a.assetId}`,
    }));
  },
};
export default rule;
