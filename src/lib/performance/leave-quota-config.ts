import type { LeaveType } from "@prisma/client";
import { LEAVE_QUOTAS as DEFAULT_LEAVE_QUOTAS } from "./constants";

export const LEAVE_QUOTA_KEY = "performance_leave_quotas";

/** parse ค่าจาก AppSetting (JSON) อย่างปลอดภัย — เก็บเฉพาะ key ที่รู้จักและเป็นจำนวนบวก, พัง/ว่าง → {} */
export function parseLeaveQuotaConfig(raw: string | null): Partial<Record<LeaveType, number>> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return {};
    const out: Partial<Record<LeaveType, number>> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (!(k in DEFAULT_LEAVE_QUOTAS)) continue;
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(n) && n > 0) out[k as LeaveType] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

/** โควตาที่ใช้จริง: ค่าที่ตั้งไว้ → default */
export function resolveLeaveQuotas(config: Partial<Record<LeaveType, number>>): Record<LeaveType, number> {
  return { ...DEFAULT_LEAVE_QUOTAS, ...config };
}
