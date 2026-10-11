"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { writeAppSettings, TICKET_NUMBER_RANGE } from "@/lib/app-settings-write";

const KEY = "repair_approval_threshold";

/** วงเงินอนุมัติค่าซ่อม (บาท) — ใบซ่อมที่ค่าใช้จ่ายเกินวงเงินนี้ปิดงานไม่ได้จนกว่าจะมีผู้อนุมัติ · 0 = ต้องอนุมัติทุกใบ */
export async function saveRepairApprovalThreshold(amount: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    const { min, max } = TICKET_NUMBER_RANGE[KEY];
    if (!Number.isInteger(amount) || amount < min || amount > max) {
      return { ok: false, error: `วงเงินต้องเป็นจำนวนเต็ม ${min.toLocaleString()}–${max.toLocaleString()} บาท` };
    }
    await writeAppSettings({ [KEY]: String(amount) });
    await logAudit({ entity: "app_setting", entityRef: KEY, action: "update", byEmail: op.email, summary: `ตั้งวงเงินอนุมัติค่าซ่อม ${amount.toLocaleString()} บาท` });
    revalidatePath("/settings/repair-approval");
    revalidatePath("/repairs", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
