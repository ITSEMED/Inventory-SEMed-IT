import type { ClaimOutcome } from "@prisma/client";

/**
 * ป้ายภาษาไทยของ ClaimOutcome — แหล่งเดียว (สไตล์เดียวกับ repair-outcome.ts/repair-status.ts)
 * เดิมก็อปแยกกัน 4 จุด (vendor-claims-card.tsx / repair-edit-dialog.tsx / [ticketNo]/page.tsx /
 * assets/item/[assetId]/page.tsx) — เจอตอน /grill-with-docs รวมมาที่นี่ที่เดียว 2569-08-29
 */
export const CLAIM_OUTCOME_LABEL: Record<ClaimOutcome, string> = {
  pending: "รอผล",
  approved: "อนุมัติ",
  rejected: "ไม่อนุมัติ",
  replaced: "เปลี่ยนเครื่องใหม่",
  repaired: "ซ่อมให้",
};

export const CLAIM_OUTCOME_OPTIONS: ClaimOutcome[] = ["pending", "approved", "rejected", "replaced", "repaired"];

/** ใช้กับ <Badge variant> ที่มีชุดสีตายตัวของระบบ (active/repair/lost/spare/retired) */
export const CLAIM_OUTCOME_BADGE_VARIANT: Record<ClaimOutcome, "active" | "repair" | "lost" | "spare" | "retired"> = {
  pending: "spare",
  approved: "active",
  rejected: "lost",
  replaced: "active",
  repaired: "active",
};

/** ผลเคลมที่ถือว่า "ยังไม่สรุปผล" — ปิดใบเคลม (closeRepair/returnComponentFromRepair) ไม่ได้ถ้ายังเป็นค่านี้/ว่าง */
export function isClaimOutcomeUnresolved(v: ClaimOutcome | null | undefined): boolean {
  return !v || v === "pending";
}
