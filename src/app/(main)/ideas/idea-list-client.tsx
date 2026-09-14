"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/ui/section-card";
import { formatDate } from "@/lib/utils";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER, IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { Lightbulb, Eye, EyeOff, Users } from "lucide-react";

export type IdeaListRow = {
  id: number;
  ideaNo: string;
  title: string;
  systemTag: IdeaSystemTag;
  reporterName: string;
  department: string | null;
  status: IdeaStatus;
  published: boolean;
  supporterCount: number;
  createdAt: Date;
  projectId: number | null;
};

const COLUMNS: Column<IdeaListRow>[] = [
  { key: "ideaNo", label: "เลขที่", sortable: true, sortValue: (r) => r.ideaNo, filterText: (r) => r.ideaNo, render: (r) => <span className="font-mono text-xs">{r.ideaNo}</span> },
  {
    key: "title", label: "ไอเดีย", sortable: true, sortValue: (r) => r.title, filterText: (r) => `${r.title} ${IDEA_SYSTEM_TAG_LABEL[r.systemTag]}`,
    render: (r) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{r.title}</p>
        <p className="truncate text-xs text-muted-foreground">{IDEA_SYSTEM_TAG_LABEL[r.systemTag]}</p>
      </div>
    ),
  },
  {
    key: "reporter", label: "ผู้เสนอ", sortable: true, sortValue: (r) => r.reporterName, filterText: (r) => `${r.reporterName} ${r.department ?? ""}`,
    render: (r) => (
      <div className="min-w-0">
        <p className="truncate">{r.reporterName}</p>
        {r.department && <p className="truncate text-xs text-muted-foreground">{r.department}</p>}
      </div>
    ),
  },
  {
    key: "supporters", label: "เจอปัญหาเดียวกัน", sortable: true, sortValue: (r) => r.supporterCount,
    render: (r) => (
      <span className="inline-flex items-center gap-1 text-sm tabular-nums">
        <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> {r.supporterCount}
      </span>
    ),
  },
  { key: "createdAt", label: "วันที่เสนอ", sortable: true, sortValue: (r) => r.createdAt.getTime(), filterText: (r) => formatDate(r.createdAt), render: (r) => <span className="text-xs">{formatDate(r.createdAt)}</span> },
  {
    key: "status", label: "สถานะ", filterText: (r) => IDEA_STATUS_META[r.status].label,
    render: (r) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={IDEA_STATUS_META[r.status].badge}>{IDEA_STATUS_META[r.status].label}</Badge>
        {r.published ? (
          <span className="inline-flex items-center gap-1 text-xs text-primary" title="เผยแพร่บนหน้าคลังสาธารณะแล้ว">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> เผยแพร่แล้ว
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="ยังไม่เผยแพร่บนหน้าคลังสาธารณะ">
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> ซ่อนอยู่
          </span>
        )}
      </div>
    ),
  },
];

/** นับตามข้อมูลจริงเสมอ — ห้าม hardcode count: 0 (บั๊กที่เคยเจอที่ /design ดู idea-list-client.tsx
 *  ตอนนี้ก็อป pattern เดียวกันจาก design-list-client.tsx โดยตรง) */
function buildStatusFilters(rows: IdeaListRow[]): StatusFilter[] {
  return IDEA_STATUS_ORDER.map((s) => ({ key: s, label: IDEA_STATUS_META[s].label, count: rows.filter((r) => r.status === s).length }));
}

export function IdeaListClient({ rows }: { rows: IdeaListRow[] }) {
  const router = useRouter();
  const statusFilters = useMemo(() => buildStatusFilters(rows), [rows]);

  return (
    <SectionCard title="รายการไอเดีย" icon={<Lightbulb className="h-4 w-4" />}>
      <DataTable
        data={rows}
        columns={COLUMNS}
        getRowKey={(r) => r.id}
        searchText={(r) => `${r.ideaNo} ${r.title} ${IDEA_SYSTEM_TAG_LABEL[r.systemTag]} ${r.reporterName} ${r.department ?? ""}`}
        searchPlaceholder="ค้นหาเลขที่/หัวข้อ/ผู้เสนอ…"
        statusOf={(r) => r.status}
        statusFilters={statusFilters}
        onRowClick={(r) => router.push(`/ideas/${r.id}`)}
        emptyText="ยังไม่มีไอเดียเสนอเข้ามา"
        tableId="improvement-ideas"
        urlState
      />
    </SectionCard>
  );
}
