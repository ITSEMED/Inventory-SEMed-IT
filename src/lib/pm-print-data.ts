import "server-only";
import { prisma } from "@/lib/prisma";
import type { PmItemKindValue, PmItemResultValue } from "@/lib/pm-item-result";
import type { PmRoundData, PmRoundTask } from "@/lib/export/pm-round-summary-spec";

/**
 * โหลดข้อมูลสำหรับใบบันทึกผล PM ที่ระบบจัดหน้าเอง (pm-record-spec / pm-round-summary-spec)
 * ใช้ร่วมกันโดย /pm/task/[pmNo]/print และ /pm/round/[batchNo]/print — ค่าที่คืนเป็นข้อมูลล้วน ส่งเข้า spec ได้ตรง ๆ
 */

const taskInclude = {
  assignedTo: { select: { fullName: true } },
  asset: { select: { assetId: true, serialNo: true } },
  template: { select: { code: true, name: true } },
  batch: { select: { batchNo: true } },
  checklistItems: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      label: true, kind: true, required: true, checked: true, result: true, valueNumber: true, valueText: true,
      unit: true, minValue: true, maxValue: true, note: true, repairTicket: { select: { ticketNo: true } },
    },
  },
};

type TaskRow = NonNullable<Awaited<ReturnType<typeof findTask>>>;
const findTask = (pmNo: string) => prisma.pmSchedule.findFirst({ where: { pmNo, deletedAt: null }, include: taskInclude });

function templateLabel(t: TaskRow): string | null {
  return t.template ? `${t.template.code} · ${t.template.name}${t.templateVersion ? ` (v${t.templateVersion})` : ""}` : null;
}

function toRecord(t: TaskRow): PmRoundTask {
  return {
    pmNo: t.pmNo,
    status: t.status,
    deviceName: t.deviceName,
    assetId: t.asset?.assetId ?? null,
    serialNo: t.asset?.serialNo ?? null,
    location: t.location,
    templateLabel: templateLabel(t),
    batchNo: t.batch?.batchNo ?? null,
    assignedToName: t.assignedTo?.fullName ?? null,
    dueDate: t.dueDate,
    completedDate: t.completedDate,
    closedByName: t.closedByEmail,
    notes: t.notes,
    items: t.checklistItems.map((c) => ({
      label: c.label,
      kind: c.kind as PmItemKindValue,
      required: c.required,
      // งานเก่าที่ติ๊กไว้ก่อนมี result นับเป็นผ่าน (เหมือนหน้า /pm/task/[pmNo])
      result: (c.result as PmItemResultValue | null) ?? (c.kind === "passfail" && c.checked ? "pass" : null),
      valueNumber: c.valueNumber == null ? null : Number(c.valueNumber),
      valueText: c.valueText,
      unit: c.unit,
      minValue: c.minValue == null ? null : Number(c.minValue),
      maxValue: c.maxValue == null ? null : Number(c.maxValue),
      note: c.note,
    })),
    repairTicketNos: t.checklistItems.map((c) => c.repairTicket?.ticketNo ?? null),
  };
}

export async function loadPmRecord(pmNo: string): Promise<(PmRoundTask & { id: number }) | null> {
  const t = await findTask(pmNo);
  return t ? { ...toRecord(t), id: t.id } : null;
}

export async function loadPmRound(batchNo: string): Promise<PmRoundData | null> {
  const b = await prisma.pmBatch.findFirst({
    where: { batchNo, deletedAt: null },
    include: {
      department: { select: { name: true } },
      assignedTo: { select: { fullName: true } },
      tasks: { where: { deletedAt: null }, orderBy: { pmNo: "asc" }, include: taskInclude },
    },
  });
  if (!b) return null;
  const labels = [...new Set(b.tasks.map(templateLabel))];
  return {
    batchNo: b.batchNo,
    title: b.title,
    departmentName: b.department?.name ?? null,
    assignedToName: b.assignedTo?.fullName ?? null,
    scheduledDate: b.scheduledDate,
    fiscalYear: b.fiscalYear,
    templateLabel: labels.length === 1 ? labels[0] : null,
    notes: b.notes,
    tasks: b.tasks.map(toRecord),
  };
}

/** มีแม่แบบ PDF ต้นฉบับที่วางช่องไว้แล้วอย่างน้อย 1 ช่อง — ใช้ overlay แทนใบที่ระบบจัดหน้าเอง
 *  (เช็ก "มีช่อง" ไม่ใช่แค่ "มีไฟล์" — บทเรียนเดียวกับหน้าพิมพ์ใบขอสิทธิ์) */
export async function hasPmOverlayTemplate(): Promise<boolean> {
  return !!(await prisma.pmFormTemplate.findFirst({ where: { fields: { some: {} } }, select: { id: true } }));
}
