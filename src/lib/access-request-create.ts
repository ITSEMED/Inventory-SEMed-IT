import "server-only";
import { revalidatePath } from "next/cache";
import { Prisma, type AccessRequestKind } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/actions/audit";
import { generateTrackToken } from "@/lib/track-token-server";
import { accessRequestSearchPrefix, formatAccessRequestNo, nextAccessRequestSeq } from "@/lib/access-request-no";
import { snapshotTemplateStep, accessRequestKindLabel } from "@/lib/access-request-flow";
import { encrypt } from "@/lib/crypto";
import { autoSendLineForActiveStep } from "@/lib/access-request-line";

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
  /** ชื่อผู้ใช้งานที่ต้องการ (หน้า 1/2 ของกระดาษ — ผู้ขอเสนอเอง) ไม่มีรหัสผ่านคู่กัน — รหัสผ่านจริง
   *  IT เป็นคนออกให้ตอนอนุมัติครบแล้วเท่านั้น (ดู issueOutcomeNotice) */
  requestedUsername?: string | null;
  systemOptionIds: number[];
  otherSystemText?: string | null;
  reason?: string | null;
};

type CreateResult = { ok: boolean; error?: string; id?: number; requestNo?: string; trackToken?: string };

async function auditReq(id: number, summary: string, byEmail: string | null) {
  const r = await prisma.accessRequest.findUnique({ where: { id }, select: { requestNo: true } });
  await logAudit({ entity: "access_request", entityId: id, entityRef: r?.requestNo ?? null, action: "create", summary, byEmail });
}

/** เลขที่คำร้อง FM-IT-{formNo}-{revision}-{running} — running นับต่อเนื่องต่อ formNo เดียว ไม่สนใจ
 *  revision (ดึงเลขที่เดิมทั้งหมดมาคำนวณเองใน JS แทนพึ่ง SQL string ORDER BY — เพราะ revision อาจ
 *  เปลี่ยนความยาว ทำให้เรียง lexicographic ผิดถ้าอาศัย DB sort ตรง ๆ ดู access-request-no.ts) */
async function nextRequestNo(kind: AccessRequestKind): Promise<string> {
  const rows = await prisma.accessRequest.findMany({
    where: { requestNo: { startsWith: accessRequestSearchPrefix(kind) } },
    select: { requestNo: true },
  });
  const seq = nextAccessRequestSeq(rows.map((r) => r.requestNo));
  return formatAccessRequestNo(kind, seq);
}

/** สร้างคำขอ + snapshot สายอนุมัติจาก template ปัจจุบัน ในทรานแซกชันเดียว พร้อม retry กันชนเลข (P2002) */
export async function createAccessRequestCore(
  input: AccessRequestCreateInput,
  ctx: { source: "internal" | "public"; createdByEmail: string | null; ipAddress: string | null },
): Promise<CreateResult> {
  if (!input.firstName?.trim() || !input.lastName?.trim()) return { ok: false, error: "กรุณาระบุชื่อ-นามสกุล" };
  if (input.systemOptionIds.length === 0) {
    return {
      ok: false,
      error: input.kind === "modify"
        ? "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ — ถ้าจะถอดสิทธิ์ออกทั้งหมด ให้ใช้ใบยกเลิกสิทธิ์แทน"
        : "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ",
    };
  }
  // ใบแก้ไขสิทธิ์แก้ "สิทธิ์ที่มีอยู่แล้ว" ของคนที่ต้องเคยผ่านใบขอสิทธิ์มาก่อนแน่ ๆ — ต้องมีอยู่ในทะเบียน
  // พนักงานจริงเสมอ ไม่ยอมให้พิมพ์ชื่อลอย ๆ เหมือนใบขอสิทธิ์ (ตกลงกับผู้ใช้แล้ว)
  if (input.kind === "modify") {
    if (!input.employeeId) return { ok: false, error: "ใบแก้ไขสิทธิ์ต้องเลือกพนักงานจากทะเบียนเท่านั้น" };
    const emp = await prisma.employee.findUnique({ where: { id: input.employeeId }, select: { id: true } });
    if (!emp) return { ok: false, error: "ไม่พบพนักงานคนนี้ในทะเบียน" };
  }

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
            accounts: input.requestedUsername?.trim()
              ? { create: [{ phase: "requested", username: input.requestedUsername.trim() }] }
              : undefined,
          },
        });
      });
      await auditReq(created.id, `ยื่น${accessRequestKindLabel(input.kind)}: ${input.firstName.trim()} ${input.lastName.trim()}`, ctx.createdByEmail);
      revalidatePath("/access-requests", "layout");
      // ขั้นที่ 1 อาจเป็นขั้นที่ผูก LINE ไว้แล้วเลย (เช่น หัวหน้าแผนกในสายยกเลิกสิทธิ์) — ส่งอัตโนมัติทันที
      await autoSendLineForActiveStep(created.id);
      return { ok: true, id: created.id, requestNo, trackToken };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  return { ok: false, error: "ออกเลขที่คำขอไม่สำเร็จ กรุณาลองใหม่" };
}
