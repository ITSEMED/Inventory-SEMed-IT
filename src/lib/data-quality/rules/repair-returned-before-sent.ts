import "server-only";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";
import type { Rule } from "../types";

/**
 * ใบซ่อมที่ "วันรับคืน" อยู่ก่อน "วันส่งซ่อม" — เป็นไปไม่ได้จริง มักมาจากกรอกวันที่สลับกัน/ปีผิด
 * ผลเสียที่เจอจริง (2569-09-23): ค่าเฉลี่ยเวลาซ่อม "ทุกร้าน" ในหน้าผู้ให้บริการติดลบ −30 วัน ทำให้ทุกร้าน
 * ขึ้นว่า "ช้ากว่าค่าเฉลี่ย" ทั้งที่ค่าจริงคือ ~9.5 วัน — สูตรคำนวณตัดใบพวกนี้ทิ้งแล้ว แต่ข้อมูลยังผิดอยู่
 * และใบซ่อมพวกนี้ก็ถูกตัดออกจาก "เวลาซ่อมเฉลี่ย" ของร้านนั้นเงียบ ๆ ด้วย จึงต้องให้คนไปแก้วันที่
 */
const rule: Rule = {
  id: "repair-returned-before-sent",
  title: "ใบซ่อมรับคืนก่อนวันส่งซ่อม",
  description: "วันรับคืนอยู่ก่อนวันส่งซ่อม — ใบนี้ถูกตัดออกจากเวลาซ่อมเฉลี่ยของร้าน ต้องแก้วันที่ให้ถูก",
  severity: "warning",
  scope: "repair",
  async run() {
    const rows = await prisma.repairTicket.findMany({
      where: { deletedAt: null, sentDate: { not: null }, returnedDate: { not: null } },
      select: {
        ticketNo: true, sentDate: true, returnedDate: true,
        asset: { select: { assetId: true, deviceName: true, brand: true } },
      },
      orderBy: { ticketNo: "asc" },
    });
    return rows
      .filter((t) => t.returnedDate!.getTime() < t.sentDate!.getTime())
      .map((t) => ({
        assetId: t.asset.assetId,
        label: `${t.asset.assetId} · ${t.asset.deviceName ?? t.asset.brand ?? "อุปกรณ์"}`,
        detail: `ใบ ${t.ticketNo} ส่งซ่อม ${formatDate(t.sentDate)} แต่รับคืน ${formatDate(t.returnedDate)}`,
        href: `/repairs/${t.ticketNo}`,
      }));
  },
};
export default rule;
