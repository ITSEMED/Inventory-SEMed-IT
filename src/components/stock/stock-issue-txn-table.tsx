"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatCurrency } from "@/lib/utils";

/** แถวธุรกรรมที่แปลงเป็นค่าพร้อมใช้จากฝั่ง server แล้ว (วันที่ format มาแล้ว กัน hydration mismatch) */
export type IssueTxnRow = {
  id: number;
  dateLabel: string;
  dateSort: number;
  person: string;
  department: string;
  itemName: string;
  quantity: number;
  unit: string;
  value: number;
  /** Asset ที่เกิดจากการเบิกนี้ (ของที่ canConvertToAsset เช่นแฟลชไดร์ฟ) — ส่วนใหญ่ว่าง */
  assetId: string | null;
  issueTypeLabel: string;
};

const COLUMNS: Column<IssueTxnRow>[] = [
  { key: "date", label: "วันที่", sortable: true, sortValue: (r) => r.dateSort, filterText: (r) => r.dateLabel,
    render: (r) => <span className="whitespace-nowrap text-xs tabular-nums">{r.dateLabel}</span> },
  { key: "person", label: "ผู้เบิก", sortable: true, sortValue: (r) => r.person, filterText: (r) => r.person,
    render: (r) => <span className="text-xs">{r.person}</span> },
  { key: "department", label: "แผนก", sortable: true, sortValue: (r) => r.department, filterText: (r) => r.department,
    render: (r) => <span className="text-xs text-muted-foreground">{r.department}</span> },
  { key: "item", label: "รายการ", sortable: true, sortValue: (r) => r.itemName, filterText: (r) => r.itemName,
    render: (r) => <span className="text-xs font-medium">{r.itemName}</span> },
  { key: "quantity", label: "จำนวน", sortable: true, sortValue: (r) => r.quantity, filterText: (r) => String(r.quantity),
    className: "text-right", thClassName: "text-right",
    render: (r) => <span className="text-xs font-semibold tabular-nums">{r.quantity}</span> },
  { key: "unit", label: "หน่วย", filterText: (r) => r.unit,
    render: (r) => <span className="text-xs text-muted-foreground">{r.unit}</span> },
  { key: "value", label: "มูลค่า", sortable: true, sortValue: (r) => r.value, exportValue: (r) => r.value,
    filterText: (r) => formatCurrency(r.value), className: "text-right", thClassName: "text-right",
    render: (r) => <span className="text-xs tabular-nums">{formatCurrency(r.value)}</span> },
  // ของที่แปลงเป็นทรัพย์สินได้ (แฟลชไดร์ฟ ฯลฯ) จะมี Asset ID ที่ตามตัวต่อได้ — แถวอื่นเว้นว่าง
  // ไม่ใส่ "-" เพราะคอลัมน์นี้ว่างเป็นส่วนใหญ่ ใส่ขีดแล้วรกจนกลบแถวที่มีค่าจริง
  { key: "assetId", label: "Asset ID", filterText: (r) => r.assetId ?? "",
    render: (r) => r.assetId
      ? <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
      : null },
  { key: "issueType", label: "ประเภทการเบิก", defaultHidden: true, filterText: (r) => r.issueTypeLabel,
    render: (r) => <span className="text-xs text-muted-foreground">{r.issueTypeLabel}</span> },
];

export function StockIssueTxnTable({ rows }: { rows: IssueTxnRow[] }) {
  return (
    <DataTable
      data={rows}
      columns={COLUMNS}
      getRowKey={(r) => r.id}
      tableId="stock-issue-txns"
      exportName="stock-issue-txns"
      searchText={(r) => [r.person, r.department, r.itemName, r.assetId].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาผู้เบิก, รายการ, Asset ID..."
      emptyText="ไม่มีการเบิกในช่วงนี้"
      // ห้ามใส่ urlState — DataTableUrlSync เขียน URL ผ่าน router.replace ทุกครั้งที่ state
      // เปลี่ยน ไม่มี debounce และหน้ารายงานนี้เป็น force-dynamic จึงรัน Prisma query ใหม่
      // ทั้งหน้าทุกครั้งที่พิมพ์ในช่องค้นหา — จะทำให้พิมพ์แล้วหน้ากระตุกทุกตัวอักษร
    />
  );
}
