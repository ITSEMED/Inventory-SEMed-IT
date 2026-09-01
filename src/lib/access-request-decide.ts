import "server-only";
import { prisma } from "@/lib/prisma";
import type { AccessRequestKind, AccessRequestStatus, AccessRequestStep } from "@prisma/client";
import { accessStepStamp, computeRequestStatus, type StepActorStamp } from "@/lib/access-request-flow";
import { logAudit } from "@/lib/actions/audit";
import { autoSendLineForActiveStep } from "@/lib/access-request-line";
import { autoProvisionM365Account } from "@/lib/m365-provision";

/**
 * ทรานแซกชันตัดสินใจขั้นหนึ่ง — ใช้ร่วมกันระหว่าง decideAccessStep() (ทาง app, ล็อกอิน) และ
 * decideByToken() (ทาง link, Phase 4) เพราะ effect ที่ต้องเกิดหลังตัดสินใจเหมือนกันทุกประการ:
 * ประทับผล → คำนวณสถานะใบใหม่ → ถ้าอนุมัติครบสร้างเช็คลิสต์งาน IT — ต่างกันแค่ "ใครกด" (actor stamp)
 * ซึ่งแต่ละ action ประกอบเองก่อนเรียกมาที่นี่
 */
export async function applyStepDecision(input: {
  requestId: number;
  requestStatus: AccessRequestStatus;
  requestKind: AccessRequestKind;
  step: AccessRequestStep;
  allSteps: AccessRequestStep[];
  approve: boolean;
  actor: StepActorStamp;
  note?: string | null;
}): Promise<void> {
  const stamp = accessStepStamp(
    input.approve ? "approved" : "rejected",
    { decision: input.step.decision },
    input.actor,
    new Date(),
  );

  // คืนค่าจาก transaction แล้ว log หลัง commit สำเร็จเท่านั้น (แบบเดียวกับ auditReq ในทุก action
  // อื่นของโมดูลนี้ — ไม่ log เข้าไปในทรานแซกชันเอง เพราะ logAudit ใช้ prisma client คนละตัวกับ tx
  // และไม่ควรผูกชะตากับผลของทรานแซกชันหลัก)
  const createdEmployee = await prisma.$transaction(async (tx): Promise<{ id: number; fullName: string } | null> => {
    let created: { id: number; fullName: string } | null = null;
    await tx.accessRequestStep.update({ where: { id: input.step.id }, data: { ...stamp, note: input.note?.trim() || null } });
    const newDecision: "approved" | "rejected" = input.approve ? "approved" : "rejected";
    const nextSteps = input.allSteps.map((s) => ({ decision: s.id === input.step.id ? newDecision : s.decision }));
    const nextStatus = computeRequestStatus(nextSteps, input.requestStatus);
    if (nextStatus === input.requestStatus) return created;

    await tx.accessRequest.update({
      where: { id: input.requestId },
      data: { status: nextStatus, decidedAt: nextStatus === "approved" || nextStatus === "rejected" ? new Date() : undefined },
    });
    if (nextStatus !== "approved") return created;

    // ขอสิทธิ์ (ไม่ใช่ยกเลิก) ที่อนุมัติครบแล้ว ยังไม่ผูกกับพนักงานในทะเบียน → ผูก/สร้างให้อัตโนมัติ
    // เพื่อให้ชื่อโผล่ในฟอร์มเบิกของ/แจ้งซ่อม/มอบหมายทรัพย์สินได้ทันทีโดยไม่ต้องให้ IT ไปคีย์ซ้ำ —
    // เช็คชื่อซ้ำก่อนเสมอ (fullName ตรงกัน case-insensitive) กันสร้างพนักงานซ้ำซ้อนถ้าเผลอมีอยู่แล้ว
    if (input.requestKind === "grant") {
      const req = await tx.accessRequest.findUnique({
        where: { id: input.requestId },
        select: { employeeId: true, firstName: true, lastName: true, jobTitle: true, departmentId: true, nationalIdEnc: true, nationalIdLast4: true },
      });
      if (req && !req.employeeId) {
        const fullName = `${req.firstName} ${req.lastName}`.trim();
        const existing = await tx.employee.findFirst({
          where: { fullName: { equals: fullName, mode: "insensitive" }, deletedAt: null },
          select: { id: true, departmentId: true, jobTitle: true, nationalIdEnc: true },
        });
        let employeeId: number;
        if (existing) {
          employeeId = existing.id;
          // เติมเฉพาะช่องที่ว่างอยู่ — ไม่ทับของเดิม (ทับได้อันตราย เช่น HR ย้ายแผนกไปแล้วแต่ใบเก่า
          // ที่ค้างอยู่ในสายอนุมัติยังระบุแผนกเดิม พออนุมัติครบจะย้อนแผนกกลับไปโดยไม่มีใครรู้ตัว)
          const fillEmpty: { departmentId?: number; jobTitle?: string; nationalIdEnc?: string; nationalIdLast4?: string } = {};
          if (existing.departmentId == null && req.departmentId != null) fillEmpty.departmentId = req.departmentId;
          if (!existing.jobTitle && req.jobTitle) fillEmpty.jobTitle = req.jobTitle;
          if (!existing.nationalIdEnc && req.nationalIdEnc) {
            fillEmpty.nationalIdEnc = req.nationalIdEnc;
            fillEmpty.nationalIdLast4 = req.nationalIdLast4 ?? undefined;
          }
          if (Object.keys(fillEmpty).length > 0) {
            await tx.employee.update({ where: { id: existing.id }, data: fillEmpty });
          }
        } else {
          const emp = await tx.employee.create({
            data: {
              fullName, jobTitle: req.jobTitle, departmentId: req.departmentId, isActive: true,
              nationalIdEnc: req.nationalIdEnc, nationalIdLast4: req.nationalIdLast4,
            },
            select: { id: true },
          });
          employeeId = emp.id;
          created = { id: employeeId, fullName };
        }
        await tx.accessRequest.update({ where: { id: input.requestId }, data: { employeeId } });
      }
    }

    const taskTemplates = await tx.accessProvisionTaskTemplate.findMany({
      where: { kind: input.requestKind, isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    if (taskTemplates.length === 0) return created;
    await tx.accessProvisionTask.createMany({
      data: taskTemplates.map((t) => ({
        requestId: input.requestId,
        code: t.code,
        label: t.label,
        writesBackTo: t.writesBackTo,
        sortOrder: t.sortOrder,
      })),
    });
    await tx.accessRequest.update({ where: { id: input.requestId }, data: { status: "provisioning" } });
    return created;
  });

  if (createdEmployee) {
    await logAudit({
      entity: "employee", entityId: createdEmployee.id, entityRef: createdEmployee.fullName, action: "create",
      summary: "สร้างพนักงานอัตโนมัติจากคำขอสิทธิ์ใช้งานระบบที่อนุมัติแล้ว",
    });
  }

  // ขั้นถัดไปอาจเป็นขั้นที่ผูก LINE ไว้แล้ว — ส่งการ์ดอนุมัติอัตโนมัติทันที (no-op เงียบ ๆ ถ้าไม่เข้าเงื่อนไข)
  await autoSendLineForActiveStep(input.requestId);

  // อนุมัติครบแล้ว → สร้างบัญชี M365 ให้เลย ไม่ต้องรอ IT กดปุ่ม
  // อยู่นอก $transaction ข้างบนโดยตั้งใจ — เรียก Graph ในทรานแซกชันจะถือ connection ค้างระหว่างรอเน็ต
  // ตัวมันเองไม่ throw ทุกกรณี (ล้มเหลว = งานในเช็คลิสต์ค้างเป็น manual พร้อมโน้ตบอกเหตุผล)
  if (input.approve) {
    const after = await prisma.accessRequest.findUnique({
      where: { id: input.requestId },
      select: { status: true },
    });
    if (after?.status === "provisioning" || after?.status === "approved") {
      await autoProvisionM365Account(input.requestId);
    }
  }
}
