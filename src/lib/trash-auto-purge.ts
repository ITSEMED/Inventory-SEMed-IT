import "server-only";
import { prisma } from "@/lib/prisma";
import { purgeTrashItem } from "@/lib/trash-purge";
import { TRASH_AUTO_PURGE_KEY, parseAutoPurgeDays, type TrashKind } from "@/lib/trash-kinds";

/** ผู้กระทำใน audit log ของการล้างอัตโนมัติ */
const SYSTEM_ACTOR = "system:trash-auto-purge";

/**
 * id ของรายการที่อยู่ในถังขยะนานกว่า cutoff ต่อชนิด (เก่าสุดก่อน)
 * ⚠️ pm_schedule มาก่อน pm_batch — ลบรอบ PM แล้ว cascade ลบแผนรายเครื่องลูกไปด้วย ถ้าลบรอบก่อน
 * แผนลูกที่อยู่ในรายการจะหาแถวไม่เจอและนับเป็น "ลบไม่ได้" ทั้งที่จริงหายไปแล้ว
 */
async function candidates(cutoff: Date, take: number): Promise<{ kind: TrashKind; id: number }[]> {
  const w = { deletedAt: { lt: cutoff } } as const;
  const q = { where: w, select: { id: true }, orderBy: { deletedAt: "asc" as const }, take };
  const groups: [TrashKind, Promise<{ id: number }[]>][] = [
    ["asset", prisma.deletedAssetSnapshot.findMany(q)],
    ["employee", prisma.employee.findMany(q)],
    ["department", prisma.department.findMany(q)],
    ["software", prisma.softwareLicense.findMany(q)],
    ["request", prisma.repairRequest.findMany(q)],
    ["procurement", prisma.procurementRequest.findMany(q)],
    ["access_request", prisma.accessRequest.findMany(q)],
    ["design_request", prisma.designRequest.findMany(q)],
    ["idea", prisma.improvementIdea.findMany(q)],
    ["budget_project", prisma.budgetProject.findMany(q)],
    ["expense", prisma.expense.findMany(q)],
    ["purchase_requisition", prisma.purchaseRequisition.findMany(q)],
    ["budget_line", prisma.budgetLine.findMany(q)],
    ["pm_schedule", prisma.pmSchedule.findMany(q)],
    ["pm_batch", prisma.pmBatch.findMany(q)],
    ["contract", prisma.contract.findMany(q)],
    ["rca_case", prisma.rcaCase.findMany(q)],
    ["price_comparison", prisma.priceComparison.findMany(q)],
    ["signage_screen", prisma.signageScreen.findMany(q)],
    ["signage_media", prisma.signageMedia.findMany(q)],
  ];
  const out: { kind: TrashKind; id: number }[] = [];
  for (const [kind, p] of groups) for (const r of await p) out.push({ kind, id: r.id });
  return out;
}

export type TrashAutoPurgeResult = { days: number; candidates: number; purged: number; failed: number; stoppedEarly: boolean };

/**
 * ล้างถังขยะอัตโนมัติ: ลบถาวรรายการที่อยู่ในถังขยะเกินจำนวนวันที่ตั้งไว้ (AppSetting `trash_auto_purge_days`)
 *
 * เรียกจาก cron backup **หลัง createBackup() สำเร็จเท่านั้น** — ของที่ถูกลบวันนี้จึงอยู่ในไฟล์สำรองล่าสุดเสมอ
 * (ไม่เพิ่ม cron ตัวที่ 3 — Vercel จำกัด 2) · ทำงานภายในงบเวลา (`deadlineMs`) ที่เหลือของ maxDuration
 * ไม่ทันวันนี้ก็ต่อพรุ่งนี้ · รายการที่ลบไม่ได้ (มีข้อมูลผูกอยู่) ข้ามไปและยังอยู่ในถังขยะ
 * ไม่ต้องล้างแคชหน้าไหน: ของในถังขยะถูกซ่อนจากทุกหน้าไปตั้งแต่ตอน soft delete แล้ว และ /settings/trash เป็น force-dynamic
 */
export async function runTrashAutoPurge(nowMs: number, deadlineMs: number): Promise<TrashAutoPurgeResult> {
  const row = await prisma.appSetting.findUnique({ where: { key: TRASH_AUTO_PURGE_KEY }, select: { value: true } });
  const days = parseAutoPurgeDays(row?.value);
  if (!days) return { days, candidates: 0, purged: 0, failed: 0, stoppedEarly: false };
  const list = await candidates(new Date(nowMs - days * 86_400_000), 300);
  let purged = 0, failed = 0, stoppedEarly = false;
  for (const it of list) {
    if (Date.now() > deadlineMs) { stoppedEarly = true; break; }
    const r = await purgeTrashItem(it.kind, it.id, SYSTEM_ACTOR);
    if (r.ok) purged++; else failed++;
  }
  return { days, candidates: list.length, purged, failed, stoppedEarly };
}
