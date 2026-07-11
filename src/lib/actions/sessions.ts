"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireCap } from "./_session";

export async function revokeUserSession(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireCap("sessions:manage");
    const supabase = createAdminClient();
    // Revoke all sessions for this user (global sign out).
    const { error } = await supabase.auth.admin.signOut(userId, "global");
    if (error) {
      return { success: false, error: error.message };
    }
    revalidatePath("/sessions");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
    };
  }
}
