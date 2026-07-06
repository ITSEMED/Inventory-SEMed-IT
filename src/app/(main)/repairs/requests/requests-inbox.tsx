"use client";

import { useMemo, useState, useTransition } from "react";
import type { Department, RepairRequest } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn, formatDate } from "@/lib/utils";
import { markRequestReviewing, closeRequest } from "@/lib/actions/repair-requests";
import { Loader2, Phone, X, ChevronDown, ChevronUp } from "lucide-react";

type RequestWithDept = RepairRequest & { department: Department | null };

const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  other: "อื่นๆ",
};

const STATUS_META: Record<string, { label: string; variant: "active" | "spare" | "repair" | "retired" | "lost" }> = {
  new: { label: "ใหม่", variant: "spare" },
  reviewing: { label: "กำลังตรวจสอบ", variant: "repair" },
  converted: { label: "แปลงแล้ว", variant: "active" },
  closed: { label: "ปิดแล้ว", variant: "retired" },
};

const PRIORITY_META: Record<string, { label: string; className: string }> = {
  low: { label: "ต่ำ", className: "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  medium: { label: "ปานกลาง", className: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  high: { label: "สูง", className: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400" },
};

const FILTERS = [
  { value: "all", label: "ทั้งหมด" },
  { value: "new", label: "ใหม่" },
  { value: "reviewing", label: "กำลังตรวจสอบ" },
  { value: "converted", label: "แปลงแล้ว" },
  { value: "closed", label: "ปิดแล้ว" },
] as const;

export function RequestsInbox({ requests }: { requests: RequestWithDept[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    if (filter === "all") return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: requests.length, new: 0, reviewing: 0, converted: 0, closed: 0 };
    for (const r of requests) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [requests]);

  function handleReview(id: number) {
    setPendingId(id);
    startTransition(async () => {
      await markRequestReviewing(id);
      setPendingId(null);
    });
  }

  function handleClose(id: number) {
    setPendingId(id);
    startTransition(async () => {
      await closeRequest(id);
      setPendingId(null);
    });
  }

  return (
    <div className="space-y-4">
      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={cn(
              "rounded-xl border px-3.5 py-1.5 text-xs font-medium tracking-tight transition-all",
              filter === f.value
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-background/60 text-muted-foreground hover:bg-muted/40"
            )}
          >
            {f.label} <span className="ml-1 opacity-70">({counts[f.value] ?? 0})</span>
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-3">
        {filtered.length === 0 && (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการ</Card>
        )}
        {filtered.map((r) => {
          const expanded = expandedId === r.id;
          const statusMeta = STATUS_META[r.status] ?? STATUS_META.new;
          const priorityMeta = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
          const busy = isPending && pendingId === r.id;

          return (
            <Card key={r.id} className="overflow-hidden rounded-xl">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-primary">{r.requestNo}</span>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    <Badge className={priorityMeta.className}>{priorityMeta.label}</Badge>
                    {r.problemTypes.map((pt) => (
                      <Badge key={pt} variant="secondary">
                        {PROBLEM_TYPE_LABELS[pt] ?? pt}
                      </Badge>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{r.reporterName}</span>
                    {r.reporterPhone && (
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {r.reporterPhone}
                      </span>
                    )}
                    {r.department && <span>แผนก: {r.department.name}</span>}
                    <span>สถานที่: {r.location}</span>
                    {r.incidentDate && <span>เริ่มมีปัญหา: {formatDate(r.incidentDate)}</span>}
                    <span>แจ้งเมื่อ: {formatDate(r.createdAt)}</span>
                  </div>

                  <p className={cn("text-sm text-foreground", !expanded && "line-clamp-2")}>{r.description}</p>
                  {r.description.length > 100 && (
                    <button
                      onClick={() => setExpandedId(expanded ? null : r.id)}
                      className="flex items-center gap-1 text-[11px] text-primary hover:underline"
                    >
                      {expanded ? (
                        <>
                          ย่อ <ChevronUp className="h-3 w-3" />
                        </>
                      ) : (
                        <>
                          ดูรายละเอียด <ChevronDown className="h-3 w-3" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                  {(r.status === "new" || r.status === "reviewing") && (
                    <div className="flex gap-2">
                      {r.status === "new" && (
                        <button
                          onClick={() => handleReview(r.id)}
                          disabled={busy}
                          className="flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-all hover:bg-primary/15 disabled:opacity-50"
                        >
                          {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                          แปลงเป็นใบซ่อม
                        </button>
                      )}
                      <button
                        onClick={() => handleClose(r.id)}
                        disabled={busy}
                        className="flex items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-all hover:bg-muted/40 disabled:opacity-50"
                      >
                        <X className="h-3 w-3" /> ปิดคำร้อง
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
