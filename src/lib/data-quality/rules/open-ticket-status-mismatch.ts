import "server-only";
import { prisma } from "@/lib/prisma";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";
import { formatDate } from "@/lib/utils";
import type { Rule } from "../types";

/**
 * ใบซ่อม "ทั้งเครื่อง" ยังเปิดอยู่ แต่สถานะเครื่องไม่ใช่ `repair`
 *
 * เกิดจริงมาแล้ว: เครื่อง 11001001 มีใบ RP-2569-0007 เปิดค้าง แต่ถูกตีกลับเป็น `spare`
 * (ประวัติมี repair_in ที่ไม่มีเลขใบกำกับ) ผลคือทั้งระบบมองว่าเครื่องอยู่ในคลัง
 * ทั้งที่ของยังอยู่ที่ร้าน — จ่ายซ้ำให้คนอื่นได้โดยไม่มีอะไรเตือน
 *
 * ใบซ่อม **เฉพาะชิ้นส่วน** (`assetComponentId != null`) ไม่นับ — ตรงนั้นจงใจไม่แตะสถานะเครื่อง
 * เพราะเครื่องยังอยู่กับผู้ใช้ (ดูคอมเมนต์ใน lib/actions/component-repair.ts)
 */
const rule: Rule = {
  id: "open-ticket-status-mismatch",
  title: "ใบซ่อมเปิดอยู่ แต่สถานะเครื่องไม่ใช่ 'ส่งซ่อม'",
  description: "มีใบซ่อมทั้งเครื่องที่ยังไม่ปิด แต่ทะเบียนบันทึกว่าเครื่องอยู่สถานะอื่น — เครื่องอาจยังอยู่ที่ร้านแต่ระบบคิดว่าอยู่ในคลัง",
  severity: "warning",
  scope: "all",
  async run() {
    const rows = await prisma.repairTicket.findMany({
      where: {
        ...OPEN_TICKET_WHERE,
        assetComponentId: null,
        asset: { status: { not: "repair" } },
      },
      select: {
        ticketNo: true,
        sentDate: true,
        asset: { select: { assetId: true, status: true, deviceName: true, brand: true } },
      },
      orderBy: { sentDate: "asc" },
    });
    return rows.map((t) => ({
      assetId: t.asset.assetId,
      label: `${t.asset.assetId} · ${t.asset.deviceName ?? t.asset.brand ?? "อุปกรณ์"}`,
      detail: `ใบ ${t.ticketNo} ยังเปิดอยู่${t.sentDate ? ` (ส่ง ${formatDate(t.sentDate)})` : ""} แต่สถานะเครื่องเป็น "${t.asset.status}"`,
      href: `/repairs/${t.ticketNo}`,
    }));
  },
};
export default rule;
