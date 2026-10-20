import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/actions/audit";
import { STATUS_META } from "@/app/(main)/repairs/requests/shared";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

/**
 * ล้างแคชกระดานคำร้องทั้งหมด (/repairs/requests, /his, /crm, /facility) — ชุดเดียวกับ
 * revalidateRequestPaths() ใน actions/repair-requests.ts สำหรับ action ฝั่งใบซ่อมที่แก้คำร้องต้นทางทางอ้อม
 * (เดิม revalidatePath อย่างเดียว ไม่แตะ Data Cache ของ unstable_cache กระดานจึงค้างสถานะ "ส่งซ่อมอยู่")
 * ⚠️ มี updateTag — เรียกได้จาก Server Action เท่านั้น (ผู้เรียกทุกจุดตอนนี้เป็น action ใน repairs.ts/component-repair.ts)
 */
export function revalidateServiceRequestPages(): void {
  revalidatePath("/repairs/requests");
  revalidatePath("/his");
  revalidatePath("/crm");
  revalidatePath("/facility");
  updateTag(PAGE_CACHE_TAGS.serviceRequests);
  // หลัง updateTag เสมอ (CLAUDE.md "กระดานอัปเดตเองแบบเรียลไทม์")
  scheduleRefresh("repair-requests");
}

/**
 * ซิงก์คำร้องแจ้งปัญหาตามสถานะของใบซ่อมที่มันแปลงไป
 *
 * อยู่ไฟล์แยกเพราะทั้ง actions/repairs.ts และ actions/repair-requests.ts ต้องใช้
 * ถ้าวางไว้ในไฟล์ใดไฟล์หนึ่งจะเกิด import วนกัน (repair-requests เรียก openRepair จาก repairs อยู่แล้ว)
 *
 * ทำไมต้องมี: คำร้องที่กด "แปลงเป็นใบซ่อม" จะอยู่สถานะ "ส่งซ่อมอยู่" (converted)
 * จนกว่าเครื่องจะกลับมา เดิมโค้ดปั๊ม closedAt ทิ้งไว้ตั้งแต่วันส่ง แล้วไม่เคยแตะคำร้องอีกเลย
 * ผลคือพนักงานที่เปิดหน้าติดตามไม่มีทางรู้ว่างานจบ และ KPI นับว่าปิดตั้งแต่วันส่งซ่อม
 *
 * กลืน error ทิ้งโดยตั้งใจ — ใบซ่อมส่วนใหญ่ไม่ได้มาจากคำร้อง (ฟังก์ชันจะ return เฉย ๆ)
 * และการซิงก์ล้มเหลวต้องไม่ทำให้การปิดใบซ่อมซึ่งเป็นงานหลักพังตาม
 */
export async function syncRequestFromTicket(ticketId: number, ticketStatus: string): Promise<void> {
  try {
    const req = await prisma.repairRequest.findUnique({
      where: { convertedTicketId: ticketId },
      select: { id: true, requestNo: true, status: true },
    });
    if (!req) return;
    const done = ticketStatus === "returned" || ticketStatus === "cancelled";
    // ใบซ่อมจบ → ปิดคำร้อง · ใบซ่อมถูกเปิดใหม่ → ดึงคำร้องกลับมา "ส่งซ่อมอยู่"
    const next = done ? "closed" : "converted";
    if (req.status === next) return;
    await prisma.repairRequest.update({
      where: { id: req.id },
      data: { status: next, closedAt: done ? new Date() : null },
    });
    await logAudit({
      entity: "repair_request",
      entityId: req.id,
      entityRef: req.requestNo,
      action: "update",
      summary: `ใบซ่อมเปลี่ยนเป็น "${ticketStatus}" → คำร้องเป็น "${STATUS_META[next]?.label ?? next}"`,
    });
    revalidatePath("/repairs");
    revalidateServiceRequestPages();
  } catch {
    // ตั้งใจกลืน — ดูเหตุผลใน doc comment ข้างบน
  }
}
