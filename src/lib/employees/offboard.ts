import "server-only";

import { prisma } from "@/lib/prisma";
import { thTodayDate } from "@/lib/utils";
import { assertAdminRemains } from "@/lib/roles";
import { isGraphConfigured, findGraphUserByUpn, removeGraphLicenses } from "@/lib/microsoft-graph";
import { getM365SkuMapping } from "@/lib/m365-sync";
import { logAudit } from "@/lib/actions/audit";
import { planUnassign, UNASSIGN_STOCK_LOCATION } from "@/lib/employees/unassign-plan";

/**
 * ขั้นตอนพนักงานลาออก — แบบที่ผู้ใช้เลือก: docs/mockups/employee-offboarding.html
 *
 * ไฟล์ธรรมดา ไม่ใช่ "use server": ฟังก์ชันพวกนี้ไม่ตรวจสิทธิ์เอง (ผู้เรียกใน actions/masterdata.ts และ
 * cron เป็นคนตรวจ) — export จากไฟล์ "use server" จะกลายเป็น endpoint ที่เบราว์เซอร์เรียกตรงได้
 */

export type OffboardingInfo = {
  employeeId: number;
  name: string;
  subtitle: string;
  /** toStock = ติ๊กคืนแล้วกลับคลังเป็นสำรองจริงไหม (planUnassign) — false = ส่งซ่อม/ปลดระวาง/สูญหาย ปลดผู้ถือครองอย่างเดียว */
  assets: { id: number; assetId: string; title: string; sub: string; toStock: boolean }[];
  sims: { id: number; phoneNumber: string; carrier: string | null }[];
  /** ใบยืมที่ส่งมอบให้คนนี้แล้วยังไม่คืน — ปิดใบยืมต้องกรอกผู้รับคืน/สภาพ ทำที่หน้าใบยืม ไม่ทำในหน้าต่างนี้ */
  openLoans: { loanNo: string; assetId: string }[];
  m365: { plan: string; mail: string | null; canRemove: boolean } | null;
  /** ใบขอสิทธิ์ที่อนุมัติ/ทำเสร็จล่าสุด — ใช้สร้าง FM-IT-10 · existingRevokeNo = มีใบยกเลิกแล้ว */
  grant: { id: number; requestNo: string; systems: string[]; existingRevokeNo: string | null } | null;
  appUser: { id: number; email: string; isActive: boolean } | null;
};

export async function loadOffboardingInfo(employeeId: number): Promise<OffboardingInfo | null> {
  const e = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true, fullName: true, jobTitle: true, m365Plan: true, m365Mail: true,
      department: { select: { name: true } },
      assignedAssets: {
        orderBy: { assetId: "asc" },
        select: { id: true, assetId: true, status: true, deviceName: true, brand: true, series: true, category: { select: { nameTh: true } } },
      },
      simsHeld: { where: { deletedAt: null }, select: { id: true, phoneNumber: true, carrier: true } },
      appUser: { select: { id: true, email: true, isActive: true } },
    },
  });
  if (!e) return null;

  const [loans, grant] = await Promise.all([
    prisma.assetLoan.findMany({
      where: { handoverToEmployeeId: employeeId, status: "picked_up" },
      select: { loanNo: true, asset: { select: { assetId: true } } },
    }),
    prisma.accessRequest.findFirst({
      where: { employeeId, kind: "grant", status: { in: ["approved", "provisioning", "completed"] }, deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, requestNo: true, systems: { select: { labelSnapshot: true } } },
    }),
  ]);
  const revoke = grant
    ? await prisma.accessRequest.findFirst({ where: { revokesRequestId: grant.id, deletedAt: null }, select: { requestNo: true } })
    : null;

  return {
    employeeId: e.id,
    name: e.fullName,
    subtitle: [e.jobTitle, e.department?.name].filter(Boolean).join(" · "),
    assets: e.assignedAssets.map((a) => {
      const model = [a.brand, a.series].filter(Boolean).join(" ").trim();
      return {
        id: a.id,
        assetId: a.assetId,
        title: [a.category?.nameTh ?? "อุปกรณ์", a.deviceName || model].filter(Boolean).join(" "),
        sub: a.deviceName && model ? model : "",
        toStock: planUnassign(a.status).toStock,
      };
    }),
    sims: e.simsHeld,
    openLoans: loans.map((l) => ({ loanNo: l.loanNo, assetId: l.asset.assetId })),
    m365: e.m365Plan ? { plan: e.m365Plan, mail: e.m365Mail, canRemove: isGraphConfigured() && !!e.m365Mail } : null,
    grant: grant && grant.systems.length > 0
      ? { id: grant.id, requestNo: grant.requestNo, systems: grant.systems.map((s) => s.labelSnapshot), existingRevokeNo: revoke?.requestNo ?? null }
      : null,
    appUser: e.appUser,
  };
}

/** คืนอุปกรณ์/ซิมที่เลือกเข้าคลัง — เฉพาะชิ้นที่ยังผูกกับคนนี้จริง (กันค่าที่ส่งมาเก่า/ปลอม) */
export async function returnOffboardingItems(
  employeeId: number,
  assetIds: number[],
  simIds: number[],
  byEmail: string | null,
): Promise<{ assets: string[]; sims: string[] }> {
  return prisma.$transaction(async (tx) => {
    const held = assetIds.length
      ? await tx.asset.findMany({ where: { id: { in: assetIds }, assignedTo: employeeId }, select: { id: true, assetId: true, status: true, departmentId: true, location: true } })
      : [];
    for (const a of held) {
      // กติกาเดียวกับ unassignAndSoftDeleteEmployee (unassign-plan.ts): เฉพาะ active/spare กลับคลัง —
      // เครื่องที่ส่งซ่อมอยู่/ปลดระวาง/สูญหาย ปลดผู้ถือครองอย่างเดียว ไม่ลง movement "return"
      // (เดิมตั้งทุกชิ้นเป็น spare ทำให้เครื่องที่อยู่ร้านซ่อมหายจากบอร์ด "ค้างที่ร้าน" และ closeRepair ข้าม repair_in)
      const { toStock } = planUnassign(a.status);
      if (toStock) {
        await tx.assetMovement.create({
          data: {
            assetId: a.id, movementType: "return", fromEmployeeId: employeeId, fromDepartmentId: a.departmentId,
            fromLocation: a.location, toLocation: UNASSIGN_STOCK_LOCATION, movementDate: thTodayDate(), performedByEmail: byEmail,
            notes: "คืนตอนพนักงานลาออก",
          },
        });
      }
      await tx.asset.update({
        where: { id: a.id },
        data: toStock
          ? { status: "spare", assignedTo: null, assignedDate: null, location: UNASSIGN_STOCK_LOCATION }
          : { assignedTo: null, assignedDate: null },
      });
    }
    const sims = simIds.length
      ? await tx.sim.findMany({ where: { id: { in: simIds }, holderEmployeeId: employeeId }, select: { id: true, phoneNumber: true } })
      : [];
    if (sims.length) {
      await tx.sim.updateMany({ where: { id: { in: sims.map((s) => s.id) } }, data: { holderEmployeeId: null, status: "spare" } });
    }
    return { assets: held.map((a) => a.assetId), sims: sims.map((s) => s.phoneNumber) };
  }, { timeout: 60_000, maxWait: 15_000 });
}

/**
 * ปิดบัญชีเข้าระบบนี้ของพนักงาน + ตัดทุกเซสชัน — ไม่ปิดถ้าเป็นผู้ดูแลระบบคนสุดท้าย (โยน error)
 * คืน email ที่ปิด หรือ null ถ้าไม่มีบัญชี/ปิดอยู่แล้ว
 */
export async function deactivateEmployeeLogin(employeeId: number, byEmail: string | null): Promise<string | null> {
  const u = await prisma.appUser.findUnique({ where: { employeeId }, select: { id: true, email: true, isActive: true } });
  if (!u || !u.isActive) return null;
  await assertAdminRemains(prisma, u.id);
  await prisma.appUser.update({ where: { id: u.id }, data: { isActive: false } });
  // เดียวกับ revokeUserSession (actions/sessions.ts): ลบแถว auth.sessions — refresh token หายตาม FK
  const revoked = await prisma.$executeRaw`DELETE FROM auth.sessions WHERE user_id IN (SELECT id FROM auth.users WHERE lower(email) = lower(${u.email}))`;
  await logAudit({ entity: "user", entityId: u.id, entityRef: u.email, action: "update", byEmail, summary: `ปิดบัญชีเพราะพนักงานลาออก (ตัด ${revoked} เซสชัน)` });
  return u.email;
}

/** ถอดไลเซนส์ M365 ทุกตัวที่ตั้งค่าไว้ว่าเป็นแพ็กเกจของระบบ แล้วล้าง m365Plan — โยน error ถ้าทำไม่ได้ */
export async function removeEmployeeM365License(employeeId: number, byEmail: string | null): Promise<void> {
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { fullName: true, m365Mail: true, m365Plan: true } });
  if (!e?.m365Plan) return;
  if (!isGraphConfigured() || !e.m365Mail) throw new Error("ยังไม่ได้เชื่อม Microsoft 365 หรือพนักงานไม่มีอีเมล M365 — ถอดที่ Microsoft 365 admin center เอง");
  const user = await findGraphUserByUpn(e.m365Mail);
  if (!user) throw new Error(`ไม่พบบัญชี ${e.m365Mail} ใน Microsoft 365`);
  const mapping = await getM365SkuMapping();
  const ours = user.assignedLicenses.map((l) => l.skuId).filter((sku) => sku in mapping);
  if (ours.length) {
    const r = await removeGraphLicenses(user.id, ours);
    if (!r.ok) throw new Error(r.error ?? "ถอดไลเซนส์ไม่สำเร็จ");
  }
  await prisma.employee.update({ where: { id: employeeId }, data: { m365Plan: null, m365PlanManualOverride: false } });
  await logAudit({ entity: "employee", entityId: employeeId, entityRef: e.fullName, action: "update", byEmail, summary: `ถอดไลเซนส์ Microsoft 365 (${e.m365Plan}) ตอนลาออก` });
}

/**
 * cron รายวัน: ปิดบัญชีของพนักงานที่ถึงวันพ้นสภาพแล้ว (ตั้งวันลาออกล่วงหน้าไว้) — ข้ามคนที่เป็นผู้ดูแลระบบคนสุดท้าย
 * คืนอีเมลที่ปิด
 */
export async function deactivateDueResignedLogins(): Promise<string[]> {
  const due = await prisma.appUser.findMany({
    where: { isActive: true, employee: { resignDate: { lte: thTodayDate() } } },
    select: { employeeId: true },
  });
  const done: string[] = [];
  for (const u of due) {
    if (u.employeeId == null) continue;
    try {
      const email = await deactivateEmployeeLogin(u.employeeId, "system:cron");
      if (email) done.push(email);
    } catch (err) {
      console.error("deactivateDueResignedLogins:", (err as Error).message);
    }
  }
  return done;
}
