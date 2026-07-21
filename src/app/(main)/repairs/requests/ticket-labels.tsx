"use client";

import { createContext, useContext } from "react";
import { PRIORITY_META, STATUS_META } from "./shared";

/**
 * ป้ายชื่อ priority/status ที่แอดมินตั้งได้เอง — ส่งจาก server (getTicketConfig) ลงมาผ่าน context
 * เพื่อให้การ์ด/บอร์ด/ไดอะล็อกอ่านป้ายเดียวกันโดยไม่ต้องส่ง prop ทะลุทุกชั้น
 * ค่า default = ป้ายเดิมจาก shared.ts (ใช้เมื่อไม่มี provider เช่นในหน้าอื่น)
 */
export type TicketLabels = { priority: Record<string, string>; status: Record<string, string> };

const DEFAULT: TicketLabels = {
  priority: { low: PRIORITY_META.low.short, medium: PRIORITY_META.medium.short, high: PRIORITY_META.high.short },
  status: Object.fromEntries(Object.entries(STATUS_META).map(([k, v]) => [k, v.label])),
};

const Ctx = createContext<TicketLabels>(DEFAULT);
export const TicketLabelsProvider = Ctx.Provider;

export function useTicketLabels() {
  return useContext(Ctx);
}

/** ป้าย priority ตัวเดียว (fallback → default → key ดิบ) */
export function usePriorityLabel(key: string): string {
  const { priority } = useTicketLabels();
  return priority[key] ?? DEFAULT.priority[key] ?? key;
}

/** ป้าย status ตัวเดียว */
export function useStatusLabel(key: string): string {
  const { status } = useTicketLabels();
  return status[key] ?? DEFAULT.status[key] ?? key;
}
