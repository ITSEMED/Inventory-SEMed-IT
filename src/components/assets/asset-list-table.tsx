"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Plus, Download } from "lucide-react";
import { formatDate, formatCurrency } from "@/lib/utils";
import { StatusBadge, buildStatusFilters } from "./asset-table-shared";
import { AssetActions } from "./asset-actions";

export type AssetRow = {
  id: number;
  assetId: string;
  itemType: string | null;
  deviceName: string | null;
  brand: string | null;
  series: string | null;
  serialNo: string | null;
  location: string | null;
  status: string;
  warrantyEnd: string | Date | null;
  assignedDate: string | Date | null;
  purchasePrice: number | null;
  remark: string | null;
  assignedEmployee: { fullName: string } | null;
  department: { name: string } | null;
  upsNextBattery?: string | Date | null;
  parentComputer?: { assetId: string } | null;
};

type Dept = { id: number; name: string };
type Variant = "peripheral" | "accessory" | "monitor" | "ups" | "generic";

export function AssetListTable({
  data,
  departments,
  revalidatePath,
  variant,
}: {
  data: AssetRow[];
  departments: Dept[];
  revalidatePath: string;
  variant: Variant;
}) {
  const router = useRouter();
  const revalidatePaths = [revalidatePath];

  const columns: Column<AssetRow>[] = [
    {
      key: "assetId",
      label: "Asset ID",
      sortable: true,
      sortValue: (r) => r.assetId,
      render: (r) => <span className="font-mono text-xs font-medium text-primary">{r.assetId}</span>,
    },
  ];

  if (variant === "peripheral" || variant === "accessory") {
    columns.push({
      key: "itemType",
      label: "ประเภท",
      render: (r) => <span className="text-xs text-foreground">{r.itemType ?? "-"}</span>,
    });
  }

  columns.push({
    key: "brand",
    label: "ยี่ห้อ / รุ่น",
    render: (r) => (
      <div>
        <p className="text-xs font-medium text-foreground">{r.brand ?? "-"}</p>
        <p className="max-w-[160px] truncate text-[10px] text-muted-foreground">{r.series ?? r.serialNo ?? "-"}</p>
      </div>
    ),
  });

  if (variant === "monitor") {
    columns.push({
      key: "size",
      label: "ขนาด",
      render: (r) => <span className="text-xs text-muted-foreground">{r.remark ?? "-"}</span>,
    });
    columns.push({
      key: "parent",
      label: "ผูกกับคอม",
      render: (r) => r.parentComputer
        ? <span className="font-mono text-[10px] text-primary">{r.parentComputer.assetId}</span>
        : <span className="text-[10px] text-muted-foreground">-</span>,
    });
  }

  if (variant === "ups") {
    columns.push({
      key: "battery",
      label: "เปลี่ยนแบตครั้งถัดไป",
      render: (r) => <span className="text-[10px] text-muted-foreground">{r.upsNextBattery ? formatDate(r.upsNextBattery) : "-"}</span>,
    });
  }

  columns.push({
    key: "assignedEmployee",
    label: variant === "peripheral" || variant === "accessory" ? "ผู้เบิก" : "ผู้ใช้งาน",
    sortable: true,
    sortValue: (r) => r.assignedEmployee?.fullName ?? "",
    render: (r) => (
      <div>
        <span className="text-xs text-foreground">{r.assignedEmployee?.fullName ?? <span className="text-muted-foreground">-</span>}</span>
        {(variant === "peripheral" || variant === "accessory") && r.assignedDate && (
          <p className="text-[10px] text-muted-foreground">เบิก {formatDate(r.assignedDate)}</p>
        )}
      </div>
    ),
  });

  columns.push({
    key: "department",
    label: "แผนก / สถานที่",
    render: (r) => (
      <div>
        <p className="text-xs text-foreground">{r.department?.name ?? "-"}</p>
        <p className="text-[10px] text-muted-foreground">{r.location ?? "-"}</p>
      </div>
    ),
  });

  columns.push({
    key: "status",
    label: "สถานะ",
    render: (r) => <StatusBadge status={r.status} />,
  });

  columns.push({
    key: "warrantyEnd",
    label: "ประกันหมด",
    sortable: true,
    sortValue: (r) => (r.warrantyEnd ? new Date(r.warrantyEnd).getTime() : 0),
    render: (r) => <span className="text-[10px] text-muted-foreground">{r.warrantyEnd ? formatDate(r.warrantyEnd) : "-"}</span>,
  });

  columns.push({
    key: "actions",
    label: "",
    thClassName: "text-right",
    className: "text-right",
    render: (r) => (
      <div className="flex justify-end">
        <AssetActions
          assetId={r.id}
          status={r.status}
          departments={departments}
          revalidatePaths={revalidatePaths}
        />
      </div>
    ),
  });

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => [r.assetId, r.itemType, r.brand, r.series, r.serialNo, r.assignedEmployee?.fullName, r.department?.name, r.location].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหา Asset ID, ยี่ห้อ, ผู้ใช้..."
      statusOf={(r) => r.status}
      statusFilters={buildStatusFilters(data)}
      onRowClick={(r) => router.push(`/assets/item/${r.assetId}`)}
      toolbar={
        <>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <Button variant="primary" size="sm" className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
          </Button>
        </>
      }
    />
  );
}
