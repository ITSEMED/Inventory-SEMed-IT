import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { hasCap } from "@/lib/actions/_session";
import { getPreviousItemValues } from "@/lib/queries/pm-previous-values";
import { PmTaskPanel, type PanelItem } from "./pm-task-panel";
import type { PmItemKindValue, PmItemResultValue } from "@/lib/pm-item-result";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/**
 * หน้าบันทึกผล/ดูผล PM รายงาน — หน้าเต็มแทนการ์ดพับ + dropdown ในหน้า /pm เดิม (ADR 0024)
 * ใช้ทั้งตอนกรอก (งานยังไม่ปิด) และดูย้อนหลัง (ปิดแล้ว = อ่านอย่างเดียว) — เส้นทางอยู่ใต้ /pm/task/ เพราะ
 * /pm/[token] เป็นหน้าสาธารณะของสติ๊กเกอร์ QR ที่ครองระดับ dynamic เดียวกันอยู่ (Next ห้ามชื่อ slug ต่างกัน)
 */
export default async function PmTaskPage({ params }: { params: Promise<{ pmNo: string }> }) {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  const { pmNo } = await params;
  const task = await prisma.pmSchedule.findFirst({
    where: { pmNo: decodeURIComponent(pmNo), deletedAt: null },
    include: {
      assignedTo: { select: { fullName: true } },
      asset: { select: { id: true, assetId: true } },
      template: { select: { code: true, name: true } },
      batch: { select: { batchNo: true } },
      checklistItems: {
        orderBy: { sortOrder: "asc" },
        include: { repairTicket: { select: { id: true, ticketNo: true } } },
      },
    },
  });
  if (!task) notFound();

  const [previous, canUpdate, canOpenRepair, canCreate, canDelete] = await Promise.all([getPreviousItemValues(task.assetId, task.id), hasCap("pm:update"), hasCap("repair:create"), hasCap("pm:create"), hasCap("pm:delete")]);

  const items: PanelItem[] = task.checklistItems.map((c) => ({
    id: c.id,
    label: c.label,
    kind: c.kind as PmItemKindValue,
    required: c.required,
    unit: c.unit,
    minValue: c.minValue == null ? null : Number(c.minValue),
    maxValue: c.maxValue == null ? null : Number(c.maxValue),
    // งานเก่าที่ติ๊กไว้ก่อนมี result (backfill แล้ว แต่กันไว้) นับเป็นผ่าน
    result: (c.result as PmItemResultValue | null) ?? (c.kind === "passfail" && c.checked ? "pass" : null),
    valueNumber: c.valueNumber == null ? null : Number(c.valueNumber),
    valueText: c.valueText,
    note: c.note,
    autoTicked: !!c.ruleKey && !c.manualOverride && c.result === "pass",
    repairTicket: c.repairTicket ? { id: c.repairTicket.id, ticketNo: c.repairTicket.ticketNo } : null,
  }));

  return (
    <PageShell title={`PM ${task.pmNo}`} subtitle={task.deviceName}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
      {/* key ตามสถานะ: หลังปิดงาน router.refresh() ต้องให้แผงโหลดค่าจากเซิร์ฟเวอร์ใหม่หมด (เช่น หมายเหตุที่ต่อท้ายด้วย
          เหตุผลปิดทั้งที่ตรวจไม่ครบ) — state ในแผงตั้งต้นจาก props แค่ครั้งเดียว ไม่งั้นช่องหมายเหตุค้างค่าเก่า */}
      <PmTaskPanel
        key={task.status}
        schedule={{
          id: task.id,
          pmNo: task.pmNo,
          status: task.status,
          deviceName: task.deviceName,
          location: task.location,
          notes: task.notes,
          assetId: task.asset?.assetId ?? null,
          assetDbId: task.asset?.id ?? null,
          assignedToName: task.assignedTo?.fullName ?? null,
          dueDate: task.dueDate.toISOString(),
          completedDate: task.completedDate ? task.completedDate.toISOString() : null,
          closedByEmail: task.closedByEmail,
          templateLabel: task.template ? `${task.template.code} · ${task.template.name}${task.templateVersion ? ` (v${task.templateVersion})` : ""}` : null,
          batchNo: task.batch?.batchNo ?? null,
        }}
        items={items}
        previous={previous}
        canUpdate={canUpdate}
        canOpenRepair={canOpenRepair}
        canCreate={canCreate}
        canDelete={canDelete}
      />
        </div>
      </div>
    </PageShell>
  );
}
