"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { validateStreamSlaInput } from "@/lib/stream-sla";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { logAudit } from "./audit";
import type { Priority } from "@/lib/stream-config";

type ActionResult = { ok: boolean; error?: string };

/** ค่า SLA ที่ฟอร์มส่งมา — key ว่าง/0/ไม่ใช่ตัวเลข = สืบทอดค่ากลาง (เก็บเป็น null) */
type SlaInput = Partial<Record<Priority, number | null>>;
function toMinuteJson(input: SlaInput | undefined): Record<Priority, number> | null {
  if (!input) return null;
  const out: Partial<Record<Priority, number>> = {};
  let any = false;
  for (const p of ["high", "medium", "low"] as Priority[]) {
    const v = input[p];
    if (typeof v === "number" && v > 0) {
      out[p] = Math.min(43_200, Math.round(v)); // เพดานเดียวกับค่ากลาง (30 วัน — SLA_MAX_MINUTES)
      any = true;
    }
  }
  return any ? (out as Record<Priority, number>) : null;
}

export type RequestStreamInput = {
  code: string;
  name: string;
  prefix: string;
  accent: string;
  defaultAssigneeEmail?: string | null;
  /** ผู้รับเรื่องสำรองเมื่อคนหลักไม่อยู่ — บทบาทคือ "รับเรื่อง/บอกผู้แจ้งว่าจะได้เมื่อไหร่" ไม่ใช่คนแก้แทน */
  backupAssigneeEmail?: string | null;
  slaResolveMinutes?: SlaInput;
  slaRespondMinutes?: SlaInput;
  slaDefaultMinutes?: number | null;
  collectRating?: boolean;
  active?: boolean;
  sortOrder?: number;
};

/**
 * ผู้รับเรื่องต้องเป็นบัญชีผู้ใช้ที่ยังเปิดใช้งาน (AppUser.email — ไม่ใช่ Employee.email ที่สะกดต่างกันได้)
 * เดิมเป็นช่องพิมพ์อีเมลอิสระ พิมพ์ผิดตัวเดียวคำร้องใหม่เข้ามาแบบไม่มีผู้รับโดยไม่มีอะไรเตือน
 * คืนอีเมลตามที่เก็บใน AppUser (ตัวพิมพ์ตรงกัน) หรือข้อความผิดพลาด · ค่าเดิมที่ไม่ได้เปลี่ยนให้ผ่านเสมอ (บัญชีอาจถูกปิดทีหลัง)
 */
async function resolveAssignee(raw: string | null | undefined, label: string, unchangedFrom?: string | null): Promise<{ email: string | null } | { error: string }> {
  const v = raw?.trim() ?? "";
  if (!v) return { email: null };
  if (unchangedFrom && unchangedFrom.toLowerCase() === v.toLowerCase()) return { email: unchangedFrom };
  const user = await prisma.appUser.findFirst({ where: { email: { equals: v, mode: "insensitive" }, isActive: true }, select: { email: true } });
  if (!user) return { error: `${label}: ไม่พบบัญชีผู้ใช้ที่เปิดใช้งานอยู่ของ "${v}" — เลือกจากรายชื่อ` };
  return { email: user.email };
}

const PREFIX_RE = /^[A-Z0-9]{1,8}$/;
const PREFIX_ERROR = "ตัวนำหน้าเลขที่ต้องเป็นตัวอักษรอังกฤษหรือตัวเลข 1–8 ตัว";

export async function listRequestStreams() {
  await requireCap("masterdata:update");
  return prisma.requestStream.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } });
}

export async function createRequestStream(input: RequestStreamInput): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const code = input.code.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    const name = input.name.trim();
    const prefix = input.prefix.trim().toUpperCase();
    if (!code || !name || !prefix) return { ok: false, error: "ต้องระบุ code / ชื่อ / ตัวนำหน้าเลขที่" };
    const slaError = validateStreamSlaInput([
      { label: "แก้ไขเสร็จ", values: input.slaResolveMinutes },
      { label: "ตอบรับ", values: input.slaRespondMinutes },
    ]);
    if (slaError) return { ok: false, error: slaError };
    // ไม่กรอง deletedAt โดยตั้งใจ — ประเภทที่ลบแล้วยังจอง code อยู่ (คำร้องเก่าและ KpiMetric.streamCodes อ้าง code นี้)
    const dup = await prisma.requestStream.findFirst({ where: { code } });
    if (dup) return { ok: false, error: dup.deletedAt ? `code "${code}" เคยใช้กับประเภทที่ลบไปแล้ว ใช้ซ้ำไม่ได้ — ตั้ง code อื่น` : `code "${code}" ถูกใช้แล้ว` };
    if (!PREFIX_RE.test(prefix)) return { ok: false, error: PREFIX_ERROR };
    const dupPrefix = await prisma.requestStream.findFirst({ where: { prefix, deletedAt: null } });
    if (dupPrefix) return { ok: false, error: `ตัวนำหน้าเลขที่ "${prefix}" ถูกใช้กับประเภท "${dupPrefix.name}" แล้ว` };
    const mainA = await resolveAssignee(input.defaultAssigneeEmail, "ผู้รับเรื่องเริ่มต้น");
    if ("error" in mainA) return { ok: false, error: mainA.error };
    const backupA = await resolveAssignee(input.backupAssigneeEmail, "ผู้รับเรื่องสำรอง");
    if ("error" in backupA) return { ok: false, error: backupA.error };
    const created = await prisma.requestStream.create({
      data: {
        code,
        name,
        prefix,
        accent: input.accent || "neutral",
        defaultAssigneeEmail: mainA.email,
        backupAssigneeEmail: backupA.email,
        slaResolveMinutes: toMinuteJson(input.slaResolveMinutes) ?? undefined,
        slaRespondMinutes: toMinuteJson(input.slaRespondMinutes) ?? undefined,
        slaDefaultMinutes: input.slaDefaultMinutes && input.slaDefaultMinutes > 0 ? Math.round(input.slaDefaultMinutes) : null,
        collectRating: input.collectRating ?? true,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? 0,
      },
    });
    await logAudit({ entity: "request_stream", entityId: created.id, entityRef: created.code, action: "create", summary: `สร้างประเภทคำร้อง "${created.name}"`, byEmail: op.email });
    revalidatePath("/settings/service-desk");
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "code นี้ถูกใช้แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้ไขทุกอย่างได้ยกเว้น code — ห้ามแก้ code หลังสร้าง เพราะ KpiMetric.streamCodes ผูกด้วย code ตรงๆ
 *  (ดูคอมเมนต์ใน schema.prisma) เปลี่ยนแล้วจะทำให้สูตร KPI ที่ผูก stream นี้หลุดการเชื่อมเงียบๆ */
export async function updateRequestStream(id: number, input: Omit<RequestStreamInput, "code">): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const existing = await prisma.requestStream.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "ไม่พบประเภทคำร้องนี้" };
    const name = input.name.trim();
    const prefix = input.prefix.trim().toUpperCase();
    if (!name || !prefix) return { ok: false, error: "ต้องระบุชื่อ / ตัวนำหน้าเลขที่" };
    const slaError = validateStreamSlaInput([
      { label: "แก้ไขเสร็จ", values: input.slaResolveMinutes },
      { label: "ตอบรับ", values: input.slaRespondMinutes },
    ]);
    if (slaError) return { ok: false, error: slaError };
    // ตรวจเฉพาะเมื่อเปลี่ยน — ค่าเดิมที่ตั้งไว้ก่อนมีกติกานี้ต้องบันทึกช่องอื่นได้ตามปกติ
    if (prefix !== existing.prefix) {
      if (!PREFIX_RE.test(prefix)) return { ok: false, error: PREFIX_ERROR };
      const dupPrefix = await prisma.requestStream.findFirst({ where: { prefix, deletedAt: null, id: { not: id } } });
      if (dupPrefix) return { ok: false, error: `ตัวนำหน้าเลขที่ "${prefix}" ถูกใช้กับประเภท "${dupPrefix.name}" แล้ว` };
    }
    const mainA = await resolveAssignee(input.defaultAssigneeEmail, "ผู้รับเรื่องเริ่มต้น", existing.defaultAssigneeEmail);
    if ("error" in mainA) return { ok: false, error: mainA.error };
    const backupA = await resolveAssignee(input.backupAssigneeEmail, "ผู้รับเรื่องสำรอง", existing.backupAssigneeEmail);
    if ("error" in backupA) return { ok: false, error: backupA.error };
    await prisma.requestStream.update({
      where: { id },
      data: {
        name,
        prefix,
        accent: input.accent || "neutral",
        defaultAssigneeEmail: mainA.email,
        backupAssigneeEmail: backupA.email,
        // ไม่ส่งมาเลย (undefined) = ไม่แตะ · ส่งมาแต่ว่างครบสามช่อง = ล้างค่าเฉพาะ กลับไปใช้ค่ากลาง
        // (เดิม `?? undefined` ทำให้ Prisma ข้ามคอลัมน์ทั้งสองกรณี ล้างค่าเฉพาะไม่ได้ ทั้งที่หน้าจอขึ้นว่าบันทึกแล้ว)
        slaResolveMinutes: input.slaResolveMinutes === undefined ? undefined : (toMinuteJson(input.slaResolveMinutes) ?? Prisma.DbNull),
        slaRespondMinutes: input.slaRespondMinutes === undefined ? undefined : (toMinuteJson(input.slaRespondMinutes) ?? Prisma.DbNull),
        slaDefaultMinutes: input.slaDefaultMinutes && input.slaDefaultMinutes > 0 ? Math.round(input.slaDefaultMinutes) : null,
        collectRating: input.collectRating ?? true,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? existing.sortOrder,
      },
    });
    await logAudit({ entity: "request_stream", entityId: id, entityRef: existing.code, action: "update", summary: `แก้ไขประเภทคำร้อง "${name}"`, byEmail: op.email });
    revalidatePath("/settings/service-desk");
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ลบ (soft delete — หายจากหน้าตั้งค่าและฟอร์มสาธารณะ เปิดกลับจากหน้าจอไม่ได้ · ปิดชั่วคราวให้ใช้สวิตช์ "เปิดใช้งาน" ในฟอร์มแก้ไขแทน)
 *  stream ระบบ (isSystem, ตอนนี้มีแค่ it_support) ลบไม่ได้เด็ดขาด เพราะ
 *  repair_requests.stream_id DEFAULT 1 อ้างถึง id นี้ตรงๆ ทั้งระบบ */
export async function deleteRequestStream(id: number): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const existing = await prisma.requestStream.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "ไม่พบประเภทคำร้องนี้" };
    if (existing.isSystem) return { ok: false, error: "ประเภทคำร้องของระบบลบไม่ได้" };
    // คำร้องที่ยังไม่ปิดของประเภทนี้จะค้างบนกระดานโดยไม่มีประเภทให้ตั้ง SLA/ผู้รับเรื่องอีก — ให้ปิดหรือย้ายช่องก่อน
    const open = await prisma.repairRequest.count({ where: { streamId: id, deletedAt: null, status: { not: "closed" } } });
    if (open > 0) return { ok: false, error: `ยังมีคำร้องที่ไม่ปิด ${open} ใบในประเภทนี้ — ปิดหรือย้ายช่องให้หมดก่อน หรือปิดสวิตช์ "เปิดใช้งาน" แทนการลบ` };
    await prisma.requestStream.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await logAudit({ entity: "request_stream", entityId: id, entityRef: existing.code, action: "delete", summary: `ลบประเภทคำร้อง "${existing.name}"`, byEmail: op.email });
    revalidatePath("/settings/service-desk");
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
