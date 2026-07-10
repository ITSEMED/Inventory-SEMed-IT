import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditAction } from "@prisma/client";

/** Write an audit-log row. Best-effort — never throws into the caller. */
export async function logAudit(input: {
  entity: string;
  entityId?: number | null;
  entityRef?: string | null;
  action: AuditAction;
  summary?: string | null;
  byEmail?: string | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        entity: input.entity,
        entityId: input.entityId ?? null,
        entityRef: input.entityRef ?? null,
        action: input.action,
        summary: input.summary ?? null,
        byEmail: input.byEmail ?? null,
      },
    });
  } catch {
    /* logging must not break the mutation */
  }
}

/** แปลงค่าให้อ่านง่ายสำหรับ log (null/ว่าง → "—", วันที่ → yyyy-mm-dd, bool → มี/ไม่มี) */
function fmtVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "boolean") return v ? "มี" : "ไม่มี";
  const s = String(v);
  return s.length > 40 ? s.slice(0, 40) + "…" : s;
}

/** ค่าปกติสำหรับเทียบว่าเปลี่ยนจริงไหม (null/undefined/"" ถือว่าเท่ากัน) */
function normVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

/**
 * เปรียบเทียบค่าก่อน/หลัง คืนสตริงสรุปการเปลี่ยนแปลงรายฟิลด์
 * `labels` = คีย์ฟิลด์ → ป้ายภาษาไทย; จะข้ามฟิลด์ที่ `after[key] === undefined` (ไม่ได้แก้)
 * และฟิลด์ที่ค่าไม่เปลี่ยน. คืน "" ถ้าไม่มีอะไรเปลี่ยน
 */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  labels: Record<string, string>,
): string {
  const parts: string[] = [];
  for (const key of Object.keys(labels)) {
    const a = after[key];
    if (a === undefined) continue; // ไม่ได้ส่งค่ามาแก้
    const b = before[key];
    if (normVal(a) === normVal(b)) continue; // ไม่เปลี่ยน
    parts.push(`${labels[key]}: ${fmtVal(b)}→${fmtVal(a)}`);
  }
  return parts.join(" · ");
}
