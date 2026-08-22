import "server-only";
import { revalidatePath } from "next/cache";
import { Prisma, type AccessRequestKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/actions/audit";
import { generateTrackToken } from "@/lib/track-token-server";
import { accessDailyPrefix, formatAccessRequestNo, nextAccessRequestSeq } from "@/lib/access-request-no";
import { snapshotTemplateStep } from "@/lib/access-request-flow";
import { encrypt } from "@/lib/crypto";

/**
 * ตรรกะสร้างคำขอสิทธิ์ — **ไม่ใช่ "use server"** โดยตั้งใจ (แบบเดียวกับที่ procurement-request/route.ts
 * ทำ prisma write เองแทนที่จะเรียก server action) เพราะ "use server" export ทุกตัวกลายเป็น RPC
 * endpoint ที่เบราว์เซอร์เรียกตรงได้เลย — ถ้า core นี้อยู่ในไฟล์ actions/ (มี "use server") ใครก็เรียก
 * ข้าม honeypot/rate-limit ของ api/access-request/route.ts ได้ทันที เก็บไว้ที่นี่แล้วให้ทั้ง
 * actions/access-requests.ts (สวม requireCap) และ route.ts (สวม honeypot/rate-limit) import ไปใช้แทน
 */

export type AccessRequestCreateInput = {
  kind: AccessRequestKind;
  employeeId?: number | null;
  titlePrefix?: string | null;
  firstName: string;
  lastName: string;
  employeeCode?: string | null;
  jobTitle?: string | null;
  departmentId?: number | null;
  supervisorEmployeeId?: number | null;
  nationalId?: string | null; // เข้ารหัสก่อนเขียนเสมอ
  systemOptionIds: number[];
  otherSystemText?: string | null;
  reason?: string | null;
};

type CreateResult = { ok: boolean; error?: string; id?: number; requestNo?: string; trackToken?: string };

async function auditReq(id: number, summary: string, byEmail: string | null) {
  const r = await prisma.accessRequest.findUnique({ where: { id }, select: { requestNo: true } });
  await logAudit({ entity: "access_request", entityId: id, entityRef: r?.requestNo ?? null, action: "create", summary, byEmail });
}

/** เลขที่คำร้อง AR-YYYYMMDD-NNNN / RV-YYYYMMDD-NNNN — เช็คเลขล่าสุดของ prefix เดียวกันแล้วบวก 1 */
async function nextRequestNo(kind: AccessRequestKind): Promise<string> {
  const prefix = accessDailyPrefix(kind, new Date());
  const last = await prisma.accessRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const seq = nextAccessRequestSeq(prefix, last?.requestNo ?? null);
  return formatAccessRequestNo(prefix, seq);
}

/** สร้างคำขอ + snapshot สายอนุมัติจาก template ปัจจุบัน ในทรานแซกชันเดียว พร้อม retry กันชนเลข (P2002) */
export async function createAccessRequestCore(
  input: AccessRequestCreateInput,
  ctx: { source: "internal" | "public"; createdByEmail: string | null; ipAddress: string | null },
): Promise<CreateResult> {
  if (!input.firstName?.trim() || !input.lastName?.trim()) return { ok: false, error: "กรุณาระบุชื่อ-นามสกุล" };
  if (input.systemOptionIds.length === 0) return { ok: false, error: "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ" };

  const template = await prisma.accessApprovalTemplate.findUnique({
    where: { kind: input.kind },
    include: { steps: { where: { isActive: true }, orderBy: { stepNo: "asc" } } },
  });
  if (!template || template.steps.length === 0) {
    return { ok: false, error: "ยังไม่ได้ตั้งสายอนุมัติสำหรับคำขอประเภทนี้ — ตั้งค่าที่ ตั้งค่า › สายอนุมัติสิทธิ์" };
  }

  const systems = await prisma.accessSystemOption.findMany({ where: { id: { in: input.systemOptionIds } } });
  if (systems.length !== input.systemOptionIds.length) return { ok: false, error: "มีรายการระบบที่เลือกไม่ถูกต้อง" };

  const nationalIdEnc = input.nationalId?.trim() ? encrypt(input.nationalId.trim()) : null;
  const nationalIdLast4 = input.nationalId?.trim() ? input.nationalId.trim().slice(-4) : null;

  const department = input.departmentId
    ? await prisma.department.findUnique({ where: { id: input.departmentId }, select: { name: true } })
    : null;

  for (let attempt = 0; attempt < 6; attempt++) {
    const requestNo = await nextRequestNo(input.kind);
    const trackToken = generateTrackToken();
    try {
      const created = await prisma.$transaction(async (tx) => {
        return tx.accessRequest.create({
          data: {
            requestNo,
            kind: input.kind,
            trackToken,
            source: ctx.source,
            status: "pending",
            employeeId: input.employeeId ?? null,
            titlePrefix: input.titlePrefix?.trim() || null,
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            employeeCode: input.employeeCode?.trim() || null,
            jobTitle: input.jobTitle?.trim() || null,
            departmentId: input.departmentId ?? null,
            departmentName: department?.name ?? null,
            nationalIdEnc,
            nationalIdLast4,
            supervisorEmployeeId: input.supervisorEmployeeId ?? null,
            otherSystemText: input.otherSystemText?.trim() || null,
            reason: input.reason?.trim() || null,
            templateVersion: template.version,
            submittedAt: new Date(),
            createdByEmail: ctx.createdByEmail,
            ipAddress: ctx.ipAddress,
            systems: { create: systems.map((s) => ({ systemOptionId: s.id, labelSnapshot: s.nameTh })) },
            steps: { create: template.steps.map((s) => snapshotTemplateStep(s)) },
          },
        });
      });
      await auditReq(created.id, `ยื่นคำขอ${input.kind === "grant" ? "สิทธิ์" : "ยกเลิกสิทธิ์"}: ${input.firstName.trim()} ${input.lastName.trim()}`, ctx.createdByEmail);
      revalidatePath("/access-requests", "layout");
      return { ok: true, id: created.id, requestNo, trackToken };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  return { ok: false, error: "ออกเลขที่คำขอไม่สำเร็จ กรุณาลองใหม่" };
}
