import "server-only";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import type { Rule } from "../types";

const STALE_DAYS = 30;

/**
 * รายการในคำขอเบิกที่ค้าง "รอของเข้า" นานเกิน 30 วัน — ผู้ขอรออยู่โดยไม่มีใครตาม
 * การสั่งซื้ออยู่นอกระบบ (IT เขียน PR → ฝ่ายจัดซื้อ) ระบบจึงไม่รู้ว่า PR เดินไปถึงไหน กฎนี้คือตัวเตือนให้ไปทวง
 * หรือถ้าไม่ได้ของแล้วจริง ๆ ให้ "ไม่อนุมัติ" พร้อมเหตุผล ผู้ขอจะได้ไม่รอค้างตลอดไป
 * นับจาก updatedAt ของรายการ (≈ เวลาที่ตั้งเป็นรอของเข้า) — ไม่มีคอลัมน์เวลาเฉพาะของสถานะนี้
 */
const rule: Rule = {
  id: "procurement-awaiting-stale",
  title: "คำขอเบิกรอของเข้านานเกิน 30 วัน",
  description: "รายการที่ตั้งเป็น \"รอของเข้า\" ไว้นานแล้วยังไม่ได้จ่าย — ทวงฝ่ายจัดซื้อ หรือไม่อนุมัติพร้อมเหตุผลถ้าไม่ได้ของแล้ว",
  severity: "warning",
  scope: "procurement",
  async run() {
    const cutoff = new Date(Date.now() - STALE_DAYS * 86400000);
    const rows = await prisma.procurementRequestItem.findMany({
      where: {
        status: "awaiting_stock",
        updatedAt: { lt: cutoff },
        request: { deletedAt: null, status: { notIn: ["issued", "rejected", "cancelled"] } },
      },
      select: {
        itemDescription: true, quantity: true, issuedQty: true, updatedAt: true,
        request: { select: { requestNo: true, reporterName: true } },
      },
      orderBy: { updatedAt: "asc" },
    });
    return rows.map((i) => ({
      label: `${i.request.requestNo} · ${i.itemDescription} ×${Math.max(0, i.quantity - i.issuedQty)}`,
      detail: `${i.request.reporterName} · รอของเข้าตั้งแต่ ${formatDate(i.updatedAt)}`,
      href: `/procurement/${i.request.requestNo}`,
    }));
  },
};
export default rule;
