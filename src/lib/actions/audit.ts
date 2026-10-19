import "server-only";
import { prisma } from "@/lib/prisma";
import type { AuditAction } from "@prisma/client";

// diffFields ย้ายไปโมดูลบริสุทธิ์ (ทดสอบได้) — re-export เพื่อไม่ต้องแก้ผู้เรียก
export { diffFields } from "@/lib/diff";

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
        // คอลัมน์เป็น VarChar(60) — ชื่อที่ยาวกว่านั้น (เช่น ชื่อซอฟต์แวร์ยาวได้ 200) เดิมทำให้ insert ล้มแล้วถูก catch ด้านล่างกลืน
        // = mutation สำเร็จแต่ไม่มีแถว audit เลย · ตัดให้พอดีคอลัมน์ ข้อความเต็มยังอยู่ใน summary
        entityRef: input.entityRef ? input.entityRef.slice(0, 60) : null,
        action: input.action,
        summary: input.summary ?? null,
        byEmail: input.byEmail ?? null,
      },
    });
  } catch (e) {
    // logging must not break the mutation — แต่ต้องไม่หายเงียบ (เดิม catch ว่าง แถว audit หายโดยไม่มีใครรู้)
    console.error("logAudit failed:", (e as Error).message);
    const { recordError } = await import("@/lib/error-log");
    await recordError({ source: "audit", message: `logAudit เขียนไม่สำเร็จ: ${(e as Error).message}`, route: `${input.entity} ${input.action}`, userEmail: input.byEmail ?? null });
  }
}
