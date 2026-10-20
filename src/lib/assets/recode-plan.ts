/**
 * วางแผนเปลี่ยนรหัสทรัพย์สิน (ผู้ใช้ขอ 2569-10-20) — ตรรกะล้วน ไม่แตะฐานข้อมูล ใช้ทั้งหน้าต่างทีละเครื่อง
 * และแบบหลายเครื่อง (แผนกถูกยุบรวม) · ผู้เรียก: src/lib/actions/asset-recode.ts
 *
 * กติกา:
 * - หมวดที่รหัสผูกกับแผนก (01 คอมพิวเตอร์, 02 จอภาพ — usesDeptAssetId) ได้เลขใหม่เรียงต่อจากเลขสูงสุดของ
 *   ชุดเลขแผนกปลายทาง (DDDD + เลขหมวด + NNN) ทีละหมวด ไม่ย้อนไปเติมเลขที่ว่าง
 * - "เลขที่ถูกใช้" นับรวมรหัสเดิม (previousAssetIds) ของทุกเครื่อง — รหัสที่เคยเป็นของเครื่องหนึ่งต้องไม่ถูก
 *   ออกให้อีกเครื่อง ไม่งั้นค้นหา/สแกนป้ายเก่าแล้วได้ผลสองเครื่อง
 * - หมวดอื่นรหัสไม่ผูกกับแผนก → ย้ายแผนกอย่างเดียว คงรหัสเดิม
 * - เครื่องที่ชำรุด/สูญหาย/โอนออก ข้ามได้ (ค่าเริ่มต้นของแบบหลายเครื่อง)
 */
import { computeNextDeptAssetId, deptAssetIdPrefix, incrementAssetId, usesDeptAssetId } from "@/lib/asset-id";

export const INACTIVE_FOR_RECODE = ["retired", "lost", "transferred"] as const;

export type RecodePlanAsset = {
  id: number;
  assetId: string;
  deviceName: string | null;
  categoryCode: string;
  status: string;
  departmentId: number | null;
};

export type RecodeAction = "recode" | "move" | "skip";
export type RecodePlanRow = RecodePlanAsset & {
  action: RecodeAction;
  newAssetId: string | null;
  /** เหตุผลของ move/skip — แสดงในตารางตัวอย่าง */
  note: string | null;
};

/** ชุดเลข 4 หลักของรหัสแบบผูกแผนก (8 หลักล้วน) · ไม่ใช่รูปแบบนั้น → null */
export function codePrefix(code: string): string | null {
  return /^\d{8}$/.test(code) ? code.slice(0, 4) : null;
}

/**
 * แผนกเจ้าของชุดเลขหนึ่ง — แผนกที่ชุดเลขที่พบบ่อยที่สุดของตัวเองคือชุดนี้ (deptAssetIdPrefix) ถ้าหลายแผนกใช้
 * ชุดเดียวกัน เลือกแผนกที่มีรหัสในชุดนี้มากที่สุด · ไม่มีใครเป็นเจ้าของ → null
 */
export function departmentOfPrefix(prefix: string, codesByDepartment: Map<number, string[]>): number | null {
  let best: number | null = null;
  let bestCount = 0;
  for (const [deptId, codes] of codesByDepartment) {
    if (deptAssetIdPrefix(codes) !== prefix) continue;
    const n = codes.filter((c) => codePrefix(c) === prefix).length;
    if (n > bestCount || (n === bestCount && best !== null && deptId < best)) { best = deptId; bestCount = n; }
  }
  return best;
}

export function buildRecodePlan(input: {
  assets: RecodePlanAsset[];
  targetDepartmentId: number;
  /** ชุดเลข 4 หลักของแผนกปลายทาง (deptAssetIdPrefix) · null = แผนกนี้ยังไม่เคยมีรหัส 8 หลัก */
  targetPrefix: string | null;
  /** รหัสที่ถูกใช้แล้วทั้งระบบ (รหัสปัจจุบัน + รหัสเดิมทุกเครื่อง) */
  usedCodes: Iterable<string>;
  skipInactive: boolean;
}): RecodePlanRow[] {
  const used = new Set(input.usedCodes);
  const nextByCategory = new Map<string, string>();
  const sorted = [...input.assets].sort((a, b) => a.assetId.localeCompare(b.assetId));
  return sorted.map((a): RecodePlanRow => {
    const row = (action: RecodeAction, newAssetId: string | null, note: string | null): RecodePlanRow => ({ ...a, action, newAssetId, note });
    const movesDept = a.departmentId !== input.targetDepartmentId;
    if (input.skipInactive && (INACTIVE_FOR_RECODE as readonly string[]).includes(a.status)) {
      return row("skip", null, "ไม่ได้ใช้งานแล้ว คงรหัสเดิม");
    }
    if (!usesDeptAssetId(a.categoryCode)) {
      return movesDept ? row("move", null, "หมวดนี้รหัสไม่ผูกกับแผนก ย้ายแผนกอย่างเดียว") : row("skip", null, "หมวดนี้รหัสไม่ผูกกับแผนก");
    }
    if (!input.targetPrefix) return row("skip", null, "แผนกปลายทางยังไม่มีชุดเลขรหัส ใส่รหัสเองทีละเครื่อง");
    const catDigit = String(parseInt(a.categoryCode, 10));
    if (a.assetId.startsWith(`${input.targetPrefix}${catDigit}`) && codePrefix(a.assetId)) {
      return movesDept ? row("move", null, "รหัสเป็นของแผนกนี้อยู่แล้ว ย้ายแผนกอย่างเดียว") : row("skip", null, "รหัสเป็นของแผนกนี้อยู่แล้ว");
    }
    let next = nextByCategory.get(a.categoryCode)
      ?? computeNextDeptAssetId(a.categoryCode, input.targetPrefix, [...used]);
    while (used.has(next)) next = incrementAssetId(next, 1);
    used.add(next);
    nextByCategory.set(a.categoryCode, incrementAssetId(next, 1));
    return row("recode", next, null);
  });
}

/** รูปแบบรหัสที่ยอมรับตอนพิมพ์เอง — ตัวอักษร/ตัวเลข/ขีด ไม่เกิน 20 ตัว (VarChar 20 ของ Asset.assetId) */
export function validAssetCode(code: string): boolean {
  return /^[A-Za-z0-9-]{1,20}$/.test(code);
}
