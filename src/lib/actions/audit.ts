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
