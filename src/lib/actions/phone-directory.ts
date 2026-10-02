"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { success: boolean; error?: string; id?: number };

export type PhoneEntryKind = "โทรตั้งโต๊ะ" | "มือถือ" | "ซิมเราเตอร์" | "อื่นๆ";
const VALID_KINDS: readonly PhoneEntryKind[] = ["โทรตั้งโต๊ะ", "มือถือ", "ซิมเราเตอร์", "อื่นๆ"];

type EntryInput = {
  number: string;
  kind: string;
  label: string;
  departmentId: number | null;
  siteId: number | null;
  note: string | null;
};

function validate(input: EntryInput): string | null {
  if (!input.number.trim()) return "กรุณากรอกเบอร์";
  if (!input.label.trim()) return "กรุณาระบุชื่อ/คำอธิบายเบอร์";
  if (!VALID_KINDS.includes(input.kind as PhoneEntryKind)) return "ประเภทเบอร์ไม่ถูกต้อง";
  return null;
}

/** เบอร์ที่ไม่ผูก asset — "เบอร์ลอย" เช่น เบอร์กลางแผนก/เบอร์สำรอง (ดู PhoneDirectoryEntry ใน schema) */
export async function createPhoneDirectoryEntry(input: EntryInput): Promise<ActionResult> {
  try {
    const op = await requireCap("network:create");
    const err = validate(input);
    if (err) return { success: false, error: err };
    const row = await prisma.phoneDirectoryEntry.create({
      data: {
        number: input.number.trim(), kind: input.kind, label: input.label.trim(),
        departmentId: input.departmentId, siteId: input.siteId, note: input.note?.trim() || null,
      },
    });
    await logAudit({ entity: "phoneDirectoryEntry", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มเบอร์ ${row.number} (${row.label})` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updatePhoneDirectoryEntry(id: number, input: EntryInput): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const err = validate(input);
    if (err) return { success: false, error: err };
    const row = await prisma.phoneDirectoryEntry.update({
      where: { id },
      data: {
        number: input.number.trim(), kind: input.kind, label: input.label.trim(),
        departmentId: input.departmentId, siteId: input.siteId, note: input.note?.trim() || null,
      },
    });
    await logAudit({ entity: "phoneDirectoryEntry", entityId: row.id, action: "update", byEmail: op.email, summary: `แก้ไขเบอร์ ${row.number} (${row.label})` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบจริง (ไม่ soft-delete) — เบอร์ลอยไม่มีประวัติ movement/audit อื่นผูกอยู่ ต่างจาก asset ที่ต้อง soft-delete เพื่อกันประวัติกำพร้า */
export async function deletePhoneDirectoryEntry(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.phoneDirectoryEntry.delete({ where: { id } });
    await logAudit({ entity: "phoneDirectoryEntry", entityId: id, action: "delete", byEmail: op.email, summary: `ลบเบอร์ ${row.number} (${row.label})` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
