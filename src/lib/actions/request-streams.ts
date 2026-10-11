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
    const dup = await prisma.requestStream.findFirst({ where: { code } });
    if (dup) return { ok: false, error: `code "${code}" ถูกใช้แล้ว` };
    const created = await prisma.requestStream.create({
      data: {
        code,
        name,
        prefix,
        accent: input.accent || "neutral",
        defaultAssigneeEmail: input.defaultAssigneeEmail?.trim() || null,
        backupAssigneeEmail: input.backupAssigneeEmail?.trim() || null,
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
    await prisma.requestStream.update({
      where: { id },
      data: {
        name,
        prefix,
        accent: input.accent || "neutral",
        defaultAssigneeEmail: input.defaultAssigneeEmail?.trim() || null,
        backupAssigneeEmail: input.backupAssigneeEmail?.trim() || null,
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

/** ปิดใช้งาน (soft) — stream ระบบ (isSystem, ตอนนี้มีแค่ it_support) ลบไม่ได้เด็ดขาด เพราะ
 *  repair_requests.stream_id DEFAULT 1 อ้างถึง id นี้ตรงๆ ทั้งระบบ */
export async function deleteRequestStream(id: number): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const existing = await prisma.requestStream.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "ไม่พบประเภทคำร้องนี้" };
    if (existing.isSystem) return { ok: false, error: "ประเภทคำร้องของระบบลบไม่ได้" };
    await prisma.requestStream.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await logAudit({ entity: "request_stream", entityId: id, entityRef: existing.code, action: "delete", summary: `ปิดใช้งานประเภทคำร้อง "${existing.name}"`, byEmail: op.email });
    revalidatePath("/settings/service-desk");
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
