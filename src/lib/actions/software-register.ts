// src/lib/actions/software-register.ts
"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import type { SoftwareRegisterType, SoftwareRegisterCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { nextSoftwareRegisterNo, parseSoftwareRegisterRunning } from "@/lib/utils/software-register-no";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";

export type ActionResult = { ok: boolean; error?: string; id?: number };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]; // ไม่รับ SVG — เป็นเอกสารที่มีสคริปต์ฝังได้ เปิดตรงจาก Storage แล้วรันได้
const MB = 1024 * 1024;

export type SoftwareRegisterInput = {
  type: SoftwareRegisterType;
  category: SoftwareRegisterCategory;
  name: string;
  description?: string | null;
  licenseType?: string | null;
  installedDate?: string | null; // ISO — ถ้าไม่ทราบวัน/เดือนจริง ให้ส่ง 1 ม.ค.ของปีนั้นมา พร้อม installedDateApprox
  installedDateApprox?: boolean;
  expiryDate?: string | null;
  isPerpetual?: boolean;
  priceNote?: string | null;
  onPc?: boolean;
  onCloud?: boolean;
  onServer?: boolean;
  softwareLicenseId?: number | null;
  notes?: string | null;
  renewalRequested?: boolean;
  departmentIds: number[];
};

function toData(input: SoftwareRegisterInput) {
  return {
    type: input.type,
    category: input.category,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    licenseType: input.licenseType?.trim() || null,
    installedDate: input.installedDate ? parseDateInput(input.installedDate) : null,
    installedDateApprox: input.installedDateApprox ?? false,
    expiryDate: input.expiryDate ? parseDateInput(input.expiryDate) : null,
    isPerpetual: input.isPerpetual ?? false,
    priceNote: input.priceNote?.trim() || null,
    onPc: input.onPc ?? false,
    onCloud: input.onCloud ?? false,
    onServer: input.onServer ?? false,
    softwareLicenseId: input.softwareLicenseId ?? null,
    notes: input.notes?.trim() || null,
    renewalRequested: input.renewalRequested ?? false,
  };
}

type PrismaTx = Prisma.TransactionClient;

async function setDepartments(client: PrismaTx, entryId: number, departmentIds: number[]) {
  await client.softwareRegisterDepartment.deleteMany({ where: { entryId } });
  const unique = Array.from(new Set(departmentIds));
  if (unique.length) {
    await client.softwareRegisterDepartment.createMany({
      data: unique.map((departmentId) => ({ entryId, departmentId })),
    });
  }
}

export async function createSoftwareRegisterEntry(input: SoftwareRegisterInput): Promise<ActionResult> {
  try {
    const op = await requireCap("software:create");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโปรแกรม" };

    const year = new Date().getFullYear();
    const buddhistYear = year + 543;
    let createdId: number | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const latest = await prisma.softwareRegisterEntry.findFirst({
          where: { type: input.type, category: input.category, registrationNo: { startsWith: `${input.type === "internal" ? "INT" : "EXT"}-${input.category}-${buddhistYear}-` } },
          orderBy: { registrationNo: "desc" },
          select: { registrationNo: true },
        });
        const lastRunning = latest ? parseSoftwareRegisterRunning(latest.registrationNo, input.type, input.category, buddhistYear) : 0;
        const registrationNo = nextSoftwareRegisterNo(input.type, input.category, year, lastRunning);

        const created = await prisma.$transaction(async (tx) => {
          const created = await tx.softwareRegisterEntry.create({
            data: { ...toData(input), registrationNo },
            select: { id: true, registrationNo: true },
          });
          await setDepartments(tx, created.id, input.departmentIds);
          return created;
        });
        await logAudit({ action: "create", entity: "software_register_entry", entityId: created.id, entityRef: created.registrationNo, summary: `เพิ่มทะเบียนซอฟต์แวร์ ${created.registrationNo} — ${input.name.trim()}`, byEmail: op.email });
        createdId = created.id;
        break;
      } catch (e) {
        // เจาะจงเฉพาะ P2002 ที่ชนกับ registration_no (unique index) เท่านั้นถึงจะ retry ด้วยเลขทะเบียนใหม่
        // — P2002 จากที่อื่น (เช่น setDepartments ชน unique constraint ของตัวเอง) ต้อง throw ทันที
        // ไม่งั้น loop จะ continue แล้วสร้างรายการใหม่ซ้ำซ้อนสำหรับซอฟต์แวร์เดิม ซึ่งทะเบียน ISO ห้ามเกิด
        const target = e instanceof Prisma.PrismaClientKnownRequestError ? e.meta?.target : undefined;
        const targetsRegNo = Array.isArray(target)
          ? target.includes("registration_no")
          : typeof target === "string" && target.includes("registration_no");
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && targetsRegNo;
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
    revalidatePath("/software/register");
    return { ok: true, id: createdId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateSoftwareRegisterEntry(id: number, input: SoftwareRegisterInput): Promise<ActionResult> {
  try {
    const op = await requireCap("software:update");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อโปรแกรม" };
    const existing = await prisma.softwareRegisterEntry.findUnique({ where: { id }, select: { expiryDate: true } });
    const data = toData(input);
    if (existing?.expiryDate && data.expiryDate && data.expiryDate.getTime() > existing.expiryDate.getTime()) {
      data.renewalRequested = false; // ต่ออายุจริงแล้ว (expiryDate เลื่อนออกไป) — เคลียร์ flag "รอต่ออายุ" อัตโนมัติ กันค้างตลอดไป
    }
    const updated = await prisma.softwareRegisterEntry.update({
      where: { id },
      data,
      select: { id: true, registrationNo: true },
    });
    await setDepartments(prisma, id, input.departmentIds);
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: updated.registrationNo, summary: `แก้ไขทะเบียนซอฟต์แวร์ ${updated.registrationNo}`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function cancelSoftwareRegisterEntry(id: number, reason: string, cancelledAt: string): Promise<ActionResult> {
  try {
    const op = await requireCap("software:update");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผลที่ยกเลิกใช้งาน" };
    const date = parseDateInput(cancelledAt);
    if (!date) return { ok: false, error: "วันที่ยกเลิกไม่ถูกต้อง" };
    const entry = await prisma.softwareRegisterEntry.update({
      where: { id },
      data: { status: "cancelled", cancelledAt: date, cancelledReason: reason.trim() },
      select: { registrationNo: true },
    });
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: entry.registrationNo, summary: `ยกเลิกใช้งานทะเบียนซอฟต์แวร์ ${entry.registrationNo}: ${reason.trim()}`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function reactivateSoftwareRegisterEntry(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("software:update");
    const entry = await prisma.softwareRegisterEntry.update({
      where: { id },
      data: { status: "active", cancelledAt: null, cancelledReason: null },
      select: { registrationNo: true },
    });
    await logAudit({ action: "update", entity: "software_register_entry", entityId: id, entityRef: entry.registrationNo, summary: `เปิดใช้งานทะเบียนซอฟต์แวร์ ${entry.registrationNo} อีกครั้ง`, byEmail: op.email });
    revalidatePath("/software/register");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** อัปโหลดโลโก้ทะเบียนซอฟต์แวร์ — เก็บ path ใน logoUrl (mirror uploadSoftwareLogo ใน software.ts) */
export async function uploadSoftwareRegisterLogo(id: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("software:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const { buffer, contentType } = await compressImage(file);
    const ext = contentType === "image/webp" ? "webp" : (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `software-register/${id}/logo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType, upsert: true,
    });
    if (error) throw new Error(error.message);

    const prev = await prisma.softwareRegisterEntry.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl && prev.logoUrl !== path) await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    await prisma.softwareRegisterEntry.update({ where: { id }, data: { logoUrl: path } });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeSoftwareRegisterLogo(id: number): Promise<ActionResult> {
  try {
    await requireCap("software:update");
    const prev = await prisma.softwareRegisterEntry.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl) {
      const admin = createAdminClient();
      await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    }
    await prisma.softwareRegisterEntry.update({ where: { id }, data: { logoUrl: null } });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
