"use client";

import { UrlTabs, type UrlTab } from "@/components/ui/url-tabs";

export type RepairTab = UrlTab;

/** แท็บของหน้าใบซ่อม — ตัวจริงอยู่ที่ ui/url-tabs.tsx (ใช้ร่วมกับหน้าอุปกรณ์) ดูเหตุผลเรื่องการพิมพ์ที่นั่น */
export function RepairDetailTabs({ tabs }: { tabs: RepairTab[] }) {
  return <UrlTabs tabs={tabs} label="แท็บรายละเอียดใบซ่อม" />;
}
