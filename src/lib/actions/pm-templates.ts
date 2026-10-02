"use server";

import { revalidatePath } from "next/cache";
import { Prisma, PmCycle, PmDeviceType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { validateTemplateInput, type TemplateInput } from "@/lib/pm-item-result";

/**
 * จัดการแม่แบบ Checklist PM (ADR 0024) — ไฟล์นี้ "use server" ทุก export กลายเป็น endpoint ที่เรียกตรงได้
 * จึง requireCap ทุกฟังก์ชัน; ตรรกะ validate อยู่ใน pm-item-result.ts (pure) แล้ว server เรียกซ้ำเป็น guard
 *
 * แก้แม่แบบ = version+1 และมีผลกับงานที่สร้างใหม่เท่านั้น (ข้อถูกคัดลอกเข้า PmChecklistItem แล้ว)
 * ไม่มีการลบแม่แบบ — ปิดใช้งานแทน เพราะ PmSchedule.templateId อ้างอิงอยู่
 * รหัส (code) แก้ไม่ได้หลังสร้าง
 */

type TemplateResult = { success: boolean; error?: string; errors?: Record<string, string>; id?: number };

const DEVICE_TYPES = Object.values(PmDeviceType) as string[];
const CYCLES = Object.values(PmCycle) as string[];

function itemRows(input: TemplateInput, templateId: number) {
  return input.items.map((it, i) => ({
    templateId,
    sortOrder: (i + 1) * 10,
    kind: it.kind,
    label: it.label.trim(),
    unit: it.kind === "number" && it.unit?.trim() ? it.unit.trim().slice(0, 20) : null,
    minValue: it.kind === "number" ? (it.minValue ?? null) : null,
    maxValue: it.kind === "number" ? (it.maxValue ?? null) : null,
    required: it.kind === "section" ? false : (it.required ?? true),
    ruleKey: it.kind === "passfail" ? (it.ruleKey ?? null) : null,
  }));
}

function check(input: TemplateInput): Record<string, string> {
  return validateTemplateInput(input, DEVICE_TYPES, CYCLES);
}

export async function createPmTemplate(input: TemplateInput): Promise<TemplateResult> {
  try {
    const { email } = await requireCap("pm:create");
    const errors = check(input);
    if (Object.keys(errors).length) return { success: false, error: "ข้อมูลแม่แบบยังไม่ครบ", errors };
    const code = input.code.trim().toUpperCase();
    try {
      const created = await prisma.$transaction(async (tx) => {
        const t = await tx.pmChecklistTemplate.create({
          data: {
            code,
            name: input.name.trim(),
            description: input.description?.trim() || null,
            deviceType: input.deviceType as PmDeviceType,
            cycle: input.cycle as PmCycle,
          },
        });
        await tx.pmChecklistTemplateItem.createMany({ data: itemRows(input, t.id) });
        return t;
      });
      await logAudit({ entity: "pm_template", entityId: created.id, entityRef: code, action: "create", byEmail: email, summary: `สร้างแม่แบบ Checklist ${code}: ${input.name.trim()}` });
      revalidatePath("/pm/checklists");
      return { success: true, id: created.id };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { success: false, error: "รหัสนี้ถูกใช้แล้ว", errors: { code: "รหัสนี้ถูกใช้แล้ว — ใช้รหัสอื่น หรือเปิดแม่แบบเดิมเพื่อแก้ไข" } };
      }
      throw e;
    }
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้แม่แบบ (รหัสไม่เปลี่ยน) — เขียนรายการข้อทับทั้งชุด + version+1 */
export async function updatePmTemplate(id: number, input: TemplateInput): Promise<TemplateResult> {
  try {
    const { email } = await requireCap("pm:update");
    const existing = await prisma.pmChecklistTemplate.findUnique({ where: { id }, select: { code: true, version: true } });
    if (!existing) return { success: false, error: "ไม่พบแม่แบบนี้" };
    const errors = check({ ...input, code: existing.code });
    if (Object.keys(errors).length) return { success: false, error: "ข้อมูลแม่แบบยังไม่ครบ", errors };
    await prisma.$transaction(async (tx) => {
      await tx.pmChecklistTemplate.update({
        where: { id },
        data: {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          deviceType: input.deviceType as PmDeviceType,
          cycle: input.cycle as PmCycle,
          version: { increment: 1 },
        },
      });
      await tx.pmChecklistTemplateItem.deleteMany({ where: { templateId: id } });
      await tx.pmChecklistTemplateItem.createMany({ data: itemRows(input, id) });
    });
    await logAudit({ entity: "pm_template", entityId: id, entityRef: existing.code, action: "update", byEmail: email, summary: `แก้แม่แบบ Checklist ${existing.code} (เวอร์ชัน ${existing.version + 1})` });
    revalidatePath("/pm/checklists");
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ทำสำเนาแม่แบบ (เช่น CL-SRV-M → CL-SRV-Y) ใช้ข้อเดียวกัน ตั้งรหัส/ชื่อใหม่ */
export async function duplicatePmTemplate(id: number, input: { code: string; name: string }): Promise<TemplateResult> {
  try {
    const { email } = await requireCap("pm:create");
    const src = await prisma.pmChecklistTemplate.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
    if (!src) return { success: false, error: "ไม่พบแม่แบบต้นทาง" };
    const copy: TemplateInput = {
      code: input.code,
      name: input.name,
      description: src.description,
      deviceType: src.deviceType,
      cycle: src.cycle,
      items: src.items.map((i) => ({
        kind: i.kind,
        label: i.label,
        unit: i.unit,
        minValue: i.minValue == null ? null : Number(i.minValue),
        maxValue: i.maxValue == null ? null : Number(i.maxValue),
        required: i.required,
        ruleKey: i.ruleKey,
      })),
    };
    const r = await createPmTemplate(copy);
    if (r.success) {
      await logAudit({ entity: "pm_template", entityId: r.id, entityRef: input.code.trim().toUpperCase(), action: "create", byEmail: email, summary: `ทำสำเนาจากแม่แบบ ${src.code}` });
    }
    return r;
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เปิด/ปิดใช้งานแม่แบบ — ปิดแล้วเลือกสร้างงานใหม่ไม่ได้ แต่งานเดิมไม่กระทบ */
export async function setPmTemplateActive(id: number, active: boolean): Promise<TemplateResult> {
  try {
    const { email } = await requireCap("pm:update");
    const t = await prisma.pmChecklistTemplate.findUnique({ where: { id }, select: { code: true } });
    if (!t) return { success: false, error: "ไม่พบแม่แบบนี้" };
    await prisma.pmChecklistTemplate.update({ where: { id }, data: { isActive: active } });
    await logAudit({ entity: "pm_template", entityId: id, entityRef: t.code, action: "update", byEmail: email, summary: `${active ? "เปิด" : "ปิด"}ใช้งานแม่แบบ ${t.code}` });
    revalidatePath("/pm/checklists");
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
