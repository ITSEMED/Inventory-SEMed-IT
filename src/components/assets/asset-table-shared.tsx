"use client";

import { Badge } from "@/components/ui/badge";
import type { StatusFilter } from "@/components/ui/data-table";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";

export const statusConfig: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" | "transferred" }> = Object.fromEntries(
  (Object.keys(ASSET_STATUS_LABEL) as (keyof typeof ASSET_STATUS_LABEL)[]).map((k) => [k, { label: ASSET_STATUS_LABEL[k], variant: ASSET_STATUS_BADGE_VARIANT[k] }])
);

export function StatusBadge({ status }: { status: string }) {
  const c = statusConfig[status] ?? statusConfig.spare;
  return <Badge variant={c.variant}>{c.label}</Badge>;
}

export function buildStatusFilters(data: { status: string }[]): StatusFilter[] {
  const count = (s: string) => data.filter((d) => d.status === s).length;
  return [
    { key: "all", label: "ทั้งหมด", count: data.length },
    { key: "active", label: "ใช้งาน", count: count("active") },
    { key: "spare", label: "สำรอง", count: count("spare") },
    { key: "repair", label: "ซ่อม", count: count("repair") },
    { key: "retired", label: "ยกเลิก", count: count("retired") },
    ...(count("transferred") > 0 ? [{ key: "transferred", label: "โอนออก", count: count("transferred") }] : []),
  ];
}
