"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatCurrency } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { AssetRepairTrendChart } from "@/components/assets/lazy-charts";
import { AssetRepairTrendTable } from "@/components/assets/asset-repair-trend-table";
import type { TrendPoint } from "@/lib/asset-repair-trend";
import type { AssetRepairHistoryRows } from "@/lib/queries/asset-repair-cost";

type TicketRow = AssetRepairHistoryRows["tickets"][number];

/**
 * `RepairDetailTabs` (repair-detail-tabs.tsx) เรนเดอร์ content ของ "ทุก" แท็บพร้อมกันเสมอ แค่สลับ
 * `hidden`/`block` เท่านั้น — กราฟ Recharts ในแท็บที่ยังไม่ถูกเปิดจะ mount ตอนความกว้าง 0px
 * (`ResponsiveContainer` วัดจาก ResizeObserver ตอน mount) ถ้าเดายังไงก็เสี่ยงได้กราฟเปล่าเมื่อผู้ใช้
 * เปิดแท็บครั้งแรก — ใช้ IntersectionObserver รอให้กล่องนี้ "เคยโผล่จริง" (display ไม่ใช่ none) ก่อนค่อย
 * mount กราฟ แล้วคงมันไว้ตลอดหลังจากนั้น (ไม่ unmount ตอนสลับแท็บออก กันโดนบั๊กเดิมซ้ำ)
 */
function useMountedOnceVisible<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible || !ref.current) return;
    const el = ref.current;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  return { ref, visible };
}

/**
 * แท็บ "ประวัติเครื่องนี้" ของหน้าใบซ่อม — กราฟแนวโน้ม 12 เดือน (ตัวเดียวกับหน้าอุปกรณ์) +
 * ตารางใบซ่อมอื่นของเครื่องเดียวกัน (มีป้าย "ใบนี้" กำกับแถวปัจจุบัน กดข้ามใบได้)
 */
export function AssetRepairHistoryTab({
  points, tickets, currentTicketId,
}: {
  points: TrendPoint[];
  tickets: TicketRow[];
  currentTicketId: number;
}) {
  const router = useRouter();
  const otherCount = tickets.filter((t) => t.id !== currentTicketId).length;
  const { ref: chartRef, visible: chartVisible } = useMountedOnceVisible<HTMLDivElement>();

  const columns: Column<TicketRow>[] = [
    {
      key: "ticketNo", label: "เลขที่ใบ", fixed: true, sortable: true, sortValue: (r) => r.ticketNo, filterText: (r) => r.ticketNo,
      render: (r) => (
        <span className="flex items-center gap-1.5">
          <Link href={`/repairs/${r.ticketNo}`} className="font-mono text-xs font-medium text-primary hover:underline">{r.ticketNo}</Link>
          {r.id === currentTicketId && (
            <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0 text-2xs font-semibold text-primary">ใบนี้</span>
          )}
        </span>
      ),
    },
    {
      key: "createdAt", label: "วันที่", sortable: true, sortValue: (r) => r.createdAt.getTime(), filterText: (r) => formatDate(r.createdAt),
      render: (r) => <span className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</span>,
    },
    {
      key: "type", label: "ชนิดงาน", sortable: true, sortValue: (r) => REPAIR_TYPE_LABEL_SHORT[r.type], filterText: (r) => REPAIR_TYPE_LABEL_SHORT[r.type],
      render: (r) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_TYPE_BADGE_CLASS[r.type]}`}>{REPAIR_TYPE_LABEL_SHORT[r.type]}</span>,
    },
    {
      key: "symptom", label: "อาการที่แจ้ง", filterText: (r) => r.symptom ?? "",
      render: (r) => <span className="block max-w-[220px] truncate text-xs text-muted-foreground">{r.symptom ?? "-"}</span>,
    },
    {
      key: "vendorName", label: "ร้าน/ผู้ดำเนินการ", sortable: true, sortValue: (r) => r.vendorName ?? "", filterText: (r) => r.vendorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.vendorName ?? "-"}</span>,
    },
    {
      key: "cost", label: "ค่าใช้จ่าย", sortable: true, sortValue: (r) => r.cost ?? 0, filterText: (r) => (r.cost != null ? formatCurrency(r.cost) : ""),
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.cost != null ? formatCurrency(r.cost) : "-"}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => REPAIR_STATUS_LABEL[r.status], filterText: (r) => REPAIR_STATUS_LABEL[r.status],
      render: (r) => <span className="text-xs text-foreground">{REPAIR_STATUS_LABEL[r.status]}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      {/* มีใบเดียว (ใบนี้) → กราฟ 12 เดือนได้แท่งเดียวกับแกนขวาที่ไม่มีความหมาย ไม่ต้องวาด */}
      {otherCount > 0 && (
        <>
          <div ref={chartRef} className="screen-only">
            {chartVisible ? <AssetRepairTrendChart points={points} /> : <div className="h-64 w-full animate-pulse rounded-xl bg-muted/30" />}
          </div>
          <div className="print-only">
            <AssetRepairTrendTable points={points} />
          </div>
        </>
      )}

      {otherCount === 0 ? (
        <EmptyState title="ยังไม่มีประวัติซ่อมอื่นของเครื่องนี้" description="ใบซ่อมนี้เป็นใบแรกและใบเดียวของเครื่องนี้จนถึงตอนนี้" />
      ) : (
        <DataTable
          data={tickets}
          columns={columns}
          getRowKey={(r) => r.id}
          tableId="asset-repair-history-tab"
          searchText={(r) => [r.ticketNo, r.vendorName, r.symptom].filter(Boolean).join(" ")}
          searchPlaceholder="ค้นหาเลขที่ใบ, ร้าน, อาการ…"
          onRowClick={(r) => router.push(`/repairs/${r.ticketNo}`)}
        />
      )}
    </div>
  );
}
