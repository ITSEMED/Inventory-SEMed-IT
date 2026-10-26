import { prisma } from "@/lib/prisma";

/**
 * เลขที่คำร้อง (RepairRequest.requestNo) — ใช้ร่วมกันระหว่างฟอร์มสาธารณะ (/api/report-issue)
 * และการย้ายคำขอสิทธิ์ที่ยื่นผิดช่องมาเป็นคำร้อง (moveAccessRequestToItRequest)
 */

/** prefix ของวันนี้: <STREAM_PREFIX>-YYYYMMDD- — เลขที่ใบแยกสายกันตาม stream (RQ/HIS/CRM) เดินคนละชุด */
export function dailyRequestPrefix(streamPrefix: string, now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `${streamPrefix}-${dateStr}-`;
}

/** เลขลำดับถัดไปของวันนี้ (อิงเลขสูงสุดที่มี กันช่องว่าง) — suffix 4 หลัก zero-pad → เรียง string = เรียงตัวเลข */
export async function nextRequestSeq(prefix: string): Promise<number> {
  const last = await prisma.repairRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}
