"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionCard } from "@/components/ui/section-card";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { SheetFormDialog } from "@/components/price-compare/sheet-form-dialog";
import { formatMoney2 } from "@/lib/price-compare/price-compare.pure";
import { formatDate } from "@/lib/utils";
import type { PcListItem } from "@/lib/price-compare-query";

const STATUS_LABEL: Record<PcListItem["status"], string> = { draft: "ร่าง", selected: "เลือกผู้ชนะแล้ว" };

/** รายการใบเปรียบเทียบราคา — กดแถวเข้าหน้าใบ · ยอดสุทธิมีเฉพาะใบที่เลือกผู้ชนะแล้ว (ใบร่างยังไม่มียอดที่ยึดถือ แสดง "—") */
export function PriceCompareListClient({ rows }: { rows: PcListItem[] }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  const filters: StatusFilter[] = useMemo(
    () => (Object.keys(STATUS_LABEL) as PcListItem["status"][]).map((s) => ({ key: s, label: STATUS_LABEL[s], count: rows.filter((r) => r.status === s).length })),
    [rows],
  );

  const columns: Column<PcListItem>[] = [
    { key: "compareNo", label: "เลขที่", sortable: true, sortValue: (r) => r.compareNo, filterText: (r) => r.compareNo, thClassName: "whitespace-nowrap", render: (r) => <span className="whitespace-nowrap font-mono text-xs" translate="no">{r.compareNo}</span> },
    {
      key: "title", label: "เรื่อง", sortable: true, sortValue: (r) => r.title, filterText: (r) => r.title,
      render: (r) => <p className="min-w-[10rem] break-words font-medium text-foreground">{r.title}</p>,
    },
    // สถานะอยู่ถัดจากเรื่อง — บนจอ 768–1024px ตารางเลื่อนแนวนอน คอลัมน์ท้ายจะตกขอบ สถานะต้องเห็นเสมอ (วันที่สร้างตกขอบได้)
    { key: "status", label: "สถานะ", thClassName: "whitespace-nowrap", filterText: (r) => STATUS_LABEL[r.status], render: (r) => <Badge variant={r.status === "selected" ? "active" : "secondary"}>{STATUS_LABEL[r.status]}</Badge> },
    {
      key: "counts", label: "รายการ / ร้าน", sortable: true, defaultHidden: true, thClassName: "whitespace-nowrap", sortValue: (r) => r.quoteCount,
      render: (r) => <span className="whitespace-nowrap text-xs tabular-nums">{r.itemCount} รายการ · {r.quoteCount} ร้าน</span>,
    },
    {
      key: "selected", label: "ร้านที่เลือก", sortable: true, thClassName: "whitespace-nowrap", sortValue: (r) => r.selectedVendor ?? "", filterText: (r) => r.selectedVendor ?? "",
      render: (r) => (r.selectedVendor ? <span className="block min-w-[8rem] break-words text-xs">{r.selectedVendor}</span> : <span className="text-xs text-muted-foreground">—</span>),
    },
    {
      key: "net", label: "ยอดสุทธิ", sortable: true, sortValue: (r) => r.selectedNet ?? -1,
      exportValue: (r) => r.selectedNet ?? "",
      className: "text-right", thClassName: "text-right whitespace-nowrap",
      render: (r) => (r.selectedNet != null ? <span className="whitespace-nowrap text-xs tabular-nums">฿{formatMoney2(r.selectedNet)}</span> : <span className="text-xs text-muted-foreground">—</span>),
    },
    { key: "by", label: "ผู้จัดทำ", sortable: true, defaultHidden: true, thClassName: "whitespace-nowrap", sortValue: (r) => r.createdByName ?? "", filterText: (r) => r.createdByName ?? "", render: (r) => <span className="whitespace-nowrap text-xs">{r.createdByName ?? "-"}</span> },
    { key: "createdAt", label: "สร้างเมื่อ", sortable: true, thClassName: "whitespace-nowrap", sortValue: (r) => r.createdAt, filterText: (r) => formatDate(r.createdAt), render: (r) => <span className="whitespace-nowrap text-xs">{formatDate(r.createdAt)}</span> },
  ];

  const createButton = (
    <Button type="button" variant="primary" className="gap-1.5" onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" aria-hidden="true" /> สร้างใบเปรียบเทียบ
    </Button>
  );

  return (
    <>
      {rows.length === 0 ? (
        <EmptyState
          icon={<Scale className="h-8 w-8" />}
          title="ยังไม่มีใบเปรียบเทียบราคา"
          description="กรอกรายการที่จะซื้อและใบเสนอราคาจากหลายร้าน ระบบจะคำนวณ VAT ให้คะแนนถ่วงน้ำหนัก (ราคา/ส่งมอบ/รับประกัน/คุณภาพ) แล้วจัดอันดับ พิมพ์เป็น PDF แนบให้ผู้บริหารเลือกร้านได้"
          action={createButton}
        />
      ) : (
        <SectionCard title="ใบเปรียบเทียบราคา" icon={<Scale className="h-4 w-4" />} actions={createButton}>
          <DataTable
            data={rows} columns={columns} getRowKey={(r) => r.id}
            searchText={(r) => `${r.compareNo} ${r.title} ${r.selectedVendor ?? ""} ${r.createdByName ?? ""}`} searchPlaceholder="ค้นหาเลขที่/เรื่อง/ร้านที่เลือก…"
            statusOf={(r) => r.status} statusFilters={filters}
            onRowClick={(r) => router.push(`/tools/price-compare/${r.compareNo}`)}
            emptyText="ไม่พบใบที่ตรงกับตัวกรอง" tableId="price-compare" urlState
          />
        </SectionCard>
      )}
      {creating && <SheetFormDialog onClose={() => setCreating(false)} />}
    </>
  );
}
