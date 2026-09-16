"use client";

import { useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/section-card";
import { formatDate } from "@/lib/utils";
import { IDEA_STATUS_META, IDEA_STATUS_ORDER, IDEA_SYSTEM_TAG_LABEL, IDEA_TERMINAL_STATUSES } from "@/lib/idea/status";
import { toggleIdeaPublished } from "@/lib/actions/improvement-ideas";
import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";
import { Lightbulb, Eye, EyeOff, Users, ArrowRight } from "lucide-react";

/** เกณฑ์ "เยอะพอควรเน้นสายตา" ของคอลัมน์เจอปัญหาเดียวกัน — ยังไม่มีตัวเลขอ้างอิงจริงจากผู้ใช้
 *  เลือกค่ากลาง ๆ ไว้ก่อน ปรับได้ตรงนี้ที่เดียว */
const SUPPORTER_HIGHLIGHT_THRESHOLD = 5;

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
  projectName: string | null;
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
    render: (r) => {
      // เน้นเฉพาะไอเดียที่ยัง "รอตัดสินใจ" อยู่เท่านั้น (new/reviewing/parked) — ยกเป็นโครงการ/ปฏิเสธ
      // ไปแล้วตัดสินใจจบแล้ว ไม่มีประโยชน์ที่จะดึงสายตาว่า "ควรพิจารณาก่อน" อีก
      const hot = r.supporterCount >= SUPPORTER_HIGHLIGHT_THRESHOLD && !IDEA_TERMINAL_STATUSES.includes(r.status);
      return (
        <span className={`inline-flex items-center gap-1 text-sm tabular-nums ${hot ? "font-semibold text-primary" : ""}`} title={hot ? `เจอปัญหาเดียวกันตั้งแต่ ${SUPPORTER_HIGHLIGHT_THRESHOLD} คนขึ้นไป — ควรพิจารณาก่อน` : undefined}>
          <Users className={`h-3.5 w-3.5 ${hot ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" /> {r.supporterCount}
        </span>
      );
    },
  },
  { key: "createdAt", label: "วันที่เสนอ", sortable: true, sortValue: (r) => r.createdAt.getTime(), filterText: (r) => formatDate(r.createdAt), render: (r) => <span className="text-xs">{formatDate(r.createdAt)}</span> },
  {
    key: "status", label: "สถานะ", filterText: (r) => IDEA_STATUS_META[r.status].label,
    render: (r) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={IDEA_STATUS_META[r.status].badge}>{IDEA_STATUS_META[r.status].label}</Badge>
        {r.status === "promoted" && r.projectId && (
          <Link
            href={`/budget/projects/${r.projectId}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-primary underline underline-offset-2 hover:text-primary/80"
            title={`เปิดโครงการ: ${r.projectName ?? ""}`}
          >
            เปิดโครงการ <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        )}
      </div>
    ),
  },
  {
    key: "published", label: "เผยแพร่", filterText: (r) => (r.published ? "เผยแพร่แล้ว" : "ซ่อนอยู่"),
    render: (r) => <PublishToggle id={r.id} published={r.published} status={r.status} />,
  },
];

/** ปุ่มเปิด/ปิดเผยแพร่ตรงจากรายการ — ไม่ต้องเข้าไปหน้ารายละเอียดก่อน (ตามที่ผู้ใช้ขอ) เรียก
 *  toggleIdeaPublished ตัวเดียวกับหน้ารายละเอียด server จะ reject เองถ้า status="rejected" (ดู
 *  assessPublishChange) — ปุ่มถูกซ่อนไว้ก่อนสำหรับสถานะนั้นเพื่อไม่ให้กดแล้วเจอ error โดยไม่จำเป็น */
function PublishToggle({ id, published, status }: { id: number; published: boolean; status: IdeaStatus }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (status === "rejected" && !published) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="ไอเดียที่ถูกปฏิเสธแล้ว เผยแพร่ไม่ได้">
        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> ซ่อนอยู่
      </span>
    );
  }

  function onToggle(e: React.MouseEvent) {
    e.stopPropagation();
    start(async () => {
      const res = await toggleIdeaPublished(id, !published);
      if (!res.ok) { toast.error(res.error ?? "เกิดข้อผิดพลาด"); return; }
      router.refresh();
    });
  }

  return (
    <Button
      size="sm"
      variant="ghost"
      className={`h-6 gap-1 px-2 text-xs ${published ? "text-primary" : "text-muted-foreground"}`}
      loading={pending}
      onClick={onToggle}
      title={published ? "กดเพื่อซ่อนจากหน้าคลังสาธารณะ" : "กดเพื่อเผยแพร่บนหน้าคลังสาธารณะ"}
    >
      {published ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
      {published ? "เผยแพร่แล้ว" : "ซ่อนอยู่"}
    </Button>
  );
}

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
        searchText={(r) => `${r.ideaNo} ${r.title} ${IDEA_SYSTEM_TAG_LABEL[r.systemTag]} ${r.reporterName} ${r.department ?? ""} ${r.published ? "เผยแพร่แล้ว" : "ซ่อนอยู่"}`}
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
