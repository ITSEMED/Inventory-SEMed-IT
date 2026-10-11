"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import type { TicketFieldType } from "@prisma/client";
import { lockedTicketFieldOptions } from "@/lib/ticket-config";

type ActionResult = { ok: boolean; error?: string };

export async function listTicketFields() {
  await requireCap("repair:update");
  return prisma.ticketField.findMany({ orderBy: { sortOrder: "asc" } });
}

type FieldInput = {
  id?: number;
  label: string;
  type: TicketFieldType;
  placeholder?: string | null;
  options?: string[];
  required?: boolean;
  active?: boolean;
  /** จำกัดให้โผล่เฉพาะ stream นี้ (RequestStream.code) — null/ไม่ส่งมา = โผล่ทุก stream */
  streamCode?: string | null;
};

/** เพิ่ม/แก้ไขฟิลด์ — ฟิลด์ระบบ (system) แก้ได้แค่ label/placeholder/options/required/active */
export async function upsertTicketField(input: FieldInput): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("repair:update");
    if (!input.label?.trim()) return { ok: false, error: "กรุณาระบุชื่อหัวข้อ" };
    const choice = input.type === "select" || input.type === "checkbox" || input.type === "radio";
    const options = choice ? (input.options ?? []).map((o) => o.trim()).filter(Boolean) : [];
    if (choice && options.length === 0) return { ok: false, error: "กรุณาระบุตัวเลือกอย่างน้อย 1 รายการ" };

    if (input.id) {
      const existing = await prisma.ticketField.findUnique({ where: { id: input.id } });
      if (!existing) return { ok: false, error: "ไม่พบฟิลด์นี้" };
      // บาง mapsTo (ตอนนี้มีแค่ priority) ผูกค่าตายตัวกับ enum ฝั่ง server — ล็อก options ไว้เสมอ
      // ไม่สนใจค่าที่ฟอร์มส่งมา กันแอดมินพิมพ์ข้อความอื่นทับจนค่าที่ผู้แจ้งเลือกไม่ตรงกับที่ server รับ
      // (เคยเกิดจริง: options ถูกแก้เป็นภาษาไทยตรงๆ แล้วฟอร์มส่งไม่ผ่านแบบเงียบๆ)
      const locked = lockedTicketFieldOptions(existing.mapsTo);
      // system: ไม่ให้เปลี่ยน type; source-driven (department/site) ไม่แก้ options
      await prisma.ticketField.update({
        where: { id: input.id },
        data: {
          label: input.label.trim(),
          placeholder: input.placeholder?.trim() || null,
          required: input.required ?? existing.required,
          active: input.active ?? existing.active,
          streamCode: input.streamCode?.trim() || null,
          ...(existing.system ? {} : { type: input.type }),
          ...(existing.source ? {} : { options: locked ?? (choice ? options : []) }),
        },
      });
      await logAudit({ entity: "ticket_field", entityId: input.id, entityRef: existing.key, action: "update", byEmail: op.email, summary: `แก้หัวข้อของฟอร์มแจ้งปัญหา "${input.label.trim()}"` });
      revalidatePath("/settings/ticket-form");
      revalidatePath("/report-issue");
      return { ok: true, id: input.id };
    }

    // ฟิลด์ใหม่ = custom (ไม่ผูกคอลัมน์ → เก็บใน extra_data)
    const key = `cf_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const maxOrder = await prisma.ticketField.aggregate({ _max: { sortOrder: true } });
    const row = await prisma.ticketField.create({
      data: {
        key, label: input.label.trim(), type: input.type, placeholder: input.placeholder?.trim() || null,
        options: choice ? options : [], source: null, mapsTo: null, required: input.required ?? false, active: input.active ?? true, system: false,
        streamCode: input.streamCode?.trim() || null,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    await logAudit({ entity: "ticket_field", entityId: row.id, entityRef: row.key, action: "create", byEmail: op.email, summary: `เพิ่มหัวข้อในฟอร์มแจ้งปัญหา "${row.label}"` });
    revalidatePath("/settings/ticket-form");
    revalidatePath("/report-issue");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteTicketField(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:delete");
    const f = await prisma.ticketField.findUnique({ where: { id }, select: { system: true } });
    if (f?.system) return { ok: false, error: "ฟิลด์ระบบลบไม่ได้ (ปิดใช้งานได้แทน)" };
    const gone = await prisma.ticketField.delete({ where: { id } });
    await logAudit({ entity: "ticket_field", entityId: id, entityRef: gone.key, action: "delete", byEmail: op.email, summary: `ลบหัวข้อของฟอร์มแจ้งปัญหา "${gone.label}"` });
    revalidatePath("/settings/ticket-form");
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function setTicketFieldActive(id: number, active: boolean): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const row = await prisma.ticketField.update({ where: { id }, data: { active } });
    await logAudit({ entity: "ticket_field", entityId: id, entityRef: row.key, action: "update", byEmail: op.email, summary: `${active ? "เปิด" : "ปิด"}หัวข้อของฟอร์มแจ้งปัญหา "${row.label}"` });
    revalidatePath("/settings/ticket-form");
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** จัดเรียงใหม่ตามลำดับ id ที่ส่งมา */
export async function reorderTicketFields(ids: number[]): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    await prisma.$transaction(ids.map((id, i) => prisma.ticketField.update({ where: { id }, data: { sortOrder: i + 1 } })));
    await logAudit({ entity: "ticket_field", action: "update", byEmail: op.email, summary: `จัดลำดับหัวข้อของฟอร์มแจ้งปัญหาใหม่ (${ids.length} หัวข้อ)` });
    revalidatePath("/settings/ticket-form");
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
