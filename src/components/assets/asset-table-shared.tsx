"use client";

import { Badge } from "@/components/ui/badge";
import type { StatusFilter } from "@/components/ui/data-table";

export const statusConfig: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  active:  { label: "ใช้งาน",  variant: "active" },
  spare:   { label: "สำรอง",   variant: "spare" },
  repair:  { label: "ส่งซ่อม", variant: "repair" },
  retired: { label: "ยกเลิก",  variant: "retired" },
  lost:    { label: "สูญหาย",  variant: "lost" },
};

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
  ];
}
