"use server";

import { getAlerts } from "@/lib/alerts";
import type { AlertItem } from "@/lib/alerts";
import { requireAuth } from "./_session";

/** จำนวนแจ้งเตือนเร่งด่วน (สำหรับกระดิ่ง topbar) */
export async function getAlertCount(): Promise<number> {
  try {
    await requireAuth();
    const a = await getAlerts();
    return a.urgentCount;
  } catch {
    return 0;
  }
}

export type AlertTone = "red" | "amber" | "sky" | "slate";
export type AlertGroup = {
  key: string;
  label: string;
  tone: AlertTone;
  count: number;
  href: string;
  items: { name: string; sub: string; href: string }[]; // ตัวอย่าง 3 อันแรก
};
export type AlertSummary = { urgentCount: number; newRequests: number; groups: AlertGroup[] };

const top3 = (xs: AlertItem[]) => xs.slice(0, 3).map((x) => ({ name: x.name, sub: x.sub, href: x.href }));

/** สรุปแจ้งเตือนแบบจัดกลุ่ม สำหรับ popover กระดิ่ง — reuse getAlerts() ไม่ query ซ้ำ */
export async function getAlertSummary(): Promise<AlertSummary> {
  try {
    await requireAuth();
    const a = await getAlerts();

    const raw: (AlertGroup | null)[] = [
      a.pendingRequests.length
        ? { key: "requests", label: "คำร้องใหม่รอรับเข้า", tone: "red", count: a.pendingRequests.length, href: "/repairs/requests", items: top3(a.pendingRequests) }
        : null,
      a.overdueRepair.length
        ? { key: "repair", label: "ส่งซ่อมเกินกำหนดคืน", tone: "red", count: a.overdueRepair.length, href: "/repairs", items: top3(a.overdueRepair) }
        : null,
      a.pmOverdue.length
        ? { key: "pm", label: "PM เกินกำหนด", tone: "amber", count: a.pmOverdue.length, href: "/pm", items: top3(a.pmOverdue) }
        : null,
      a.outOfStock.length || a.lowStock.length
        ? { key: "stock", label: "ของหมด / ใกล้หมด", tone: "amber", count: a.outOfStock.length + a.lowStock.length, href: "/stock", items: top3([...a.outOfStock, ...a.lowStock]) }
        : null,
      (() => {
        const soon = [...a.warranty.filter((w) => (w.days ?? 99) <= 30), ...a.sim, ...a.upsBattery, ...a.software.filter((s) => (s.days ?? 99) <= 30)];
        return soon.length ? { key: "expiry", label: "ประกัน / SIM / แบต UPS ใกล้หมด", tone: "sky" as const, count: soon.length, href: "/alerts", items: top3(soon) } : null;
      })(),
      a.noOwner.length
        ? { key: "noowner", label: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", tone: "slate", count: a.noOwner.length, href: "/alerts", items: top3(a.noOwner) }
        : null,
    ];

    return { urgentCount: a.urgentCount, newRequests: a.pendingRequests.length, groups: raw.filter(Boolean) as AlertGroup[] };
  } catch {
    return { urgentCount: 0, newRequests: 0, groups: [] };
  }
}
