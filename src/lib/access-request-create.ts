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
  /** path ใน Storage ของลายเซ็นสดที่ผู้ขอวาดบนฟอร์มตอนยื่น (อัปโหลดไว้ก่อนหน้านี้แล้วที่ route.ts) —
   *  เซ็นครั้งเดียวใช้ครั้งเดียวต่อใบ ไม่ใช่ลายเซ็นประจำตัวที่ใช้ซ้ำ */
  requesterSignaturePath?: string | null;
  systemOptionIds: number[];
  /** ตัวเลือกย่อยที่เลือกไว้ต่อระบบ (systemOptionId → รหัส variant) — เฉพาะระบบที่มี variant ให้เลือก */
  systemVariants?: Record<number, string>;
  otherSystemText?: string | null;
  reason?: string | null;
};

type CreateResult = { ok: boolean; error?: string; id?: number; requestNo?: string; trackToken?: string };

export type SystemVariantInput = {
  id: number;
  nameTh: string;
  variants: { code: string; label: string }[];
};

/**
 * เลือก variant ของแต่ละระบบ (เช่น M365 → Basic/Standard)
 *
 * ฟอร์มสาธารณะ (`source="public"`) **ไม่มีช่องให้เลือก variant** — ผู้ขอไม่รู้อยู่แล้วว่าตัวเองควรได้
 * Basic หรือ Standard เพราะเป็นเรื่องงบประมาณที่ IT ตัดสิน เดิมบังคับทุก source ทำให้พนักงานที่ติ๊ก
 * M365 ในฟอร์มสาธารณะส่งใบไม่ผ่านเลย (เจอ error ที่หน้าจอไม่มีช่องให้แก้) — ปล่อยเป็น null ไว้ก่อน
 * แล้ว IT มาเลือกทีหลังตอน provisioning ส่วนฟอร์มภายในยังบังคับเหมือนเดิม (IT รู้อยู่แล้วตอนกรอก)
 *
 * ค่า variant ที่ส่งมาแต่ไม่มีอยู่จริงถือเป็น error เสมอทั้งสอง source — กันค่าปลอมจาก client
 */
export function resolveSystemVariants(
  systems: SystemVariantInput[],
  chosen: Record<number, string> | undefined,
  source: "internal" | "public",
): { ok: true; variantBySystemId: Map<number, string> } | { ok: false; error: string } {
  const variantBySystemId = new Map<number, string>();
  for (const s of systems) {
    if (s.variants.length === 0) continue;
    const chosenCode = chosen?.[s.id];
    if (chosenCode == null || chosenCode === "") {
      if (source === "public") continue;
      return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
    }
    const variant = s.variants.find((v) => v.code === chosenCode);
    if (!variant) return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
    variantBySystemId.set(s.id, variant.label);
  }
  return { ok: true, variantBySystemId };
}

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
  // เกณฑ์เลือกใบคือ "เคยมีสิทธิ์หรือยัง" ไม่ใช่ "อยู่ในทะเบียนหรือยัง" — คนที่มีสิทธิ์อยู่แล้วต้องไปใช้
  // ใบแก้ไขสิทธิ์แทน กันใบขอสิทธิ์ที่จริง ๆ ไม่มีอะไรให้ "ขอ" (มีอยู่แล้ว) เกิดขึ้นในระบบ (ตกลงกับผู้ใช้แล้ว)
  // เช็คเฉพาะตอนเลือกจากทะเบียนจริง (employeeId ตั้งไว้) — ฝั่งพิมพ์ชื่อใหม่ยังไงก็ไม่มี employeeId ให้เช็ค
  if (input.kind === "grant" && input.employeeId) {
    const hasAccess = await prisma.accessRequest.findFirst({
      where: { employeeId: input.employeeId, kind: { in: ["grant", "modify"] }, status: "completed" },
      select: { id: true },
    });
    if (hasAccess) return { ok: false, error: "พนักงานคนนี้มีสิทธิ์ระบบอยู่แล้ว — ใช้ใบแก้ไขสิทธิ์ (FM-IT-09) แทน" };
  }

  const template = await prisma.accessApprovalTemplate.findUnique({
    where: { kind: input.kind },
    include: { steps: { where: { isActive: true }, orderBy: { stepNo: "asc" } } },
  });
  if (!template || template.steps.length === 0) {
    return { ok: false, error: "ยังไม่ได้ตั้งสายอนุมัติสำหรับคำขอประเภทนี้ — ตั้งค่าที่ ตั้งค่า › สายอนุมัติสิทธิ์" };
  }

  const systems = await prisma.accessSystemOption.findMany({
    where: { id: { in: input.systemOptionIds } },
    include: { variants: { where: { isActive: true } } },
  });
  if (systems.length !== input.systemOptionIds.length) return { ok: false, error: "มีรายการระบบที่เลือกไม่ถูกต้อง" };

  const variantResult = resolveSystemVariants(systems, input.systemVariants, ctx.source);
  if (!variantResult.ok) return { ok: false, error: variantResult.error };
  const variantBySystemId = variantResult.variantBySystemId;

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
        // เลือกจากทะเบียนตำแหน่งหรือพิมพ์ใหม่ก็ได้ในฟอร์ม — ตัวที่พิมพ์ใหม่บันทึกเข้าทะเบียนอัตโนมัติ
        // ตรงนี้ (ตกลงกับผู้ใช้แล้ว) กันไม่ให้ตำแหน่งกระจายเป็น string อิสระเพิ่มขึ้นเรื่อย ๆ
        const jobTitleTrimmed = input.jobTitle?.trim();
        // ฟอร์มสาธารณะ: คนนอกพิมพ์อะไรก็ได้แล้วโผล่ในรายการตำแหน่งของเจ้าหน้าที่ — รับเข้าทะเบียนเฉพาะข้อความสั้นที่ไม่มีลิงก์
        const mayRegister = !!jobTitleTrimmed && (ctx.source !== "public" || (jobTitleTrimmed.length <= 60 && !/https?:|www\./i.test(jobTitleTrimmed)));
        if (jobTitleTrimmed && mayRegister) {
          const existingPosition = await tx.position.findFirst({ where: { name: { equals: jobTitleTrimmed, mode: "insensitive" } } });
          if (!existingPosition) await tx.position.create({ data: { name: jobTitleTrimmed } });
        }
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
            requesterSignaturePath: input.requesterSignaturePath ?? null,
            supervisorEmployeeId: input.supervisorEmployeeId ?? null,
            otherSystemText: input.otherSystemText?.trim() || null,
            reason: input.reason?.trim() || null,
            templateVersion: template.version,
            submittedAt: new Date(),
            createdByEmail: ctx.createdByEmail,
            ipAddress: ctx.ipAddress,
            systems: { create: systems.map((s) => ({ systemOptionId: s.id, labelSnapshot: s.nameTh, variantLabel: variantBySystemId.get(s.id) ?? null })) },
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
