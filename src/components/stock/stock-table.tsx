"use client";

import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { Boxes, AlertTriangle, Package } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { NewStockItem } from "./new-stock-item";
import { StockRowActions } from "./stock-row-actions";
import { EditStockItem } from "./edit-stock-item";

export type StockRow = {
  id: number;
  sku: string | null;
  barcode: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  variantLabel: string | null;
  categoryId: number | null;
  categoryName: string | null;
  unit: string;
  onHand: number;
  reorderLevel: number;
  location: string | null;
  unitPrice: number | null;
  /** วันหมดประกันล่าสุดที่รับเข้า (yyyy-mm-dd) — ใช้เติมค่าเริ่มต้นให้ฟอร์มเบิกแปลงเป็น Asset */
  warrantyEnd: string | null;
  canConvertToAsset: boolean;
  /** ร้านที่ซื้อครั้งล่าสุด (จากประวัติ receive) — ไม่ใช่ผู้ขายคงที่ของสินค้า อาจเปลี่ยนร้านได้ทุกครั้งที่ซื้อ */
  latestVendor: string | null;
  /** จำนวนรายการอื่นที่ name+brand+model เดียวกัน (คนละสี/ตัวเลือก) — ไม่รวมแถวนี้เอง */
  siblingCount: number;
};

type Dept = { id: number; name: string };
type Category = { id: number; code: string; nameTh: string };
type Emp = { id: number; fullName: string; department: string | null };
type SiteOpt = { id: number; code: string; name: string };

function stockStatus(r: StockRow): "out" | "low" | "ok" {
  if (r.onHand <= 0) return "out";
  if (r.reorderLevel > 0 && r.onHand <= r.reorderLevel) return "low";
  return "ok";
}

export function StockTable({
  data,
  departments,
  categories,
  employees,
  sites,
  vendorNames = [],
  brands = [],
  units = [],
  locations = [],
  variantLabels = [],
}: {
  data: StockRow[];
  departments: Dept[];
  categories: Category[];
  employees: Emp[];
  sites: SiteOpt[];
  vendorNames?: string[];
  brands?: string[];
  units?: string[];
  locations?: string[];
  variantLabels?: string[];
}) {
  const router = useRouter();

  // มุมมองเริ่มต้นคือ "มีของ" ไม่ใช่ "ทั้งหมด" — อะไหล่ที่สั่งมาเฉพาะงาน (buy-to-order) จะเหลือ 0 ตลอดไป
  // หลังเบิกเข้าใบซ่อม ถ้าปล่อยให้ขึ้นปนในมุมมองหลัก รายการที่เป็นสต็อกจริงจะจมอยู่ในรายการซื้อครั้งเดียวจบ
  // ที่สะสมขึ้นเรื่อย ๆ (ดู docs/adr/0017) — ของหมดยังดูได้ที่ชิป "หมด" และ "ทั้งหมด" ตามเดิม
  const filters: StatusFilter[] = [
    { key: "instock", label: "มีของ", count: data.filter((r) => stockStatus(r) !== "out").length, keys: ["ok", "low"] },
    { key: "low", label: "ใกล้หมด", count: data.filter((r) => stockStatus(r) === "low").length },
    { key: "out", label: "หมด", count: data.filter((r) => stockStatus(r) === "out").length },
    { key: "all", label: "ทั้งหมด", count: data.length },
  ];

  const columns: Column<StockRow>[] = [
    {
      key: "name",
      label: "รายการ",
      sortable: true,
      sortValue: (r) => r.name,
      render: (r) => {
        const st = stockStatus(r);
        return (
          <div className="flex items-center gap-2.5">
            <span className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border",
              st === "out" ? "border-destructive/20 bg-destructive/[0.08] text-destructive"
                : st === "low" ? "border-warm/20 bg-warm/[0.08] text-warm"
                : "border-primary/20 bg-primary/[0.06] text-primary"
            )}>
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-xs font-semibold text-foreground">{r.name}</p>
                {r.variantLabel && (
                  <span className="shrink-0 rounded-full border border-border bg-foreground/[0.04] px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">{r.variantLabel}</span>
                )}
                {r.siblingCount > 0 && (
                  <span title="สินค้าเดียวกัน มีตัวเลือกอื่นอยู่ในคลังด้วย" className="shrink-0 rounded-full border border-primary/25 bg-primary/[0.06] px-1.5 py-0.5 text-2xs font-medium text-primary">
                    +{r.siblingCount} ตัวเลือก
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">{r.sku ?? "-"}{r.categoryName ? ` · ${r.categoryName}` : ""}</p>
            </div>
          </div>
        );
      },
    },
    {
      key: "brand",
      label: "ยี่ห้อ / รุ่น",
      render: (r) => (
        <div>
          <p className="text-xs text-foreground">{r.brand ?? "-"}</p>
          <p className="text-xs text-muted-foreground">{r.model ?? ""}</p>
        </div>
      ),
    },
    {
      key: "categoryName",
      label: "หมวดหมู่",
      filterText: (r) => r.categoryName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.categoryName ?? "-"}</span>,
    },
    {
      key: "onHand",
      label: "คงเหลือ",
      sortable: true,
      sortValue: (r) => r.onHand,
      render: (r) => {
        const st = stockStatus(r);
        // เทียบคงเหลือกับ "สองเท่าของจุดสั่งซื้อ" — แถบเต็มแปลว่ามีของสบาย ๆ แถบสั้นแปลว่าใกล้ต้องสั่ง
        // ไม่มีจุดสั่งซื้อ (0) ก็ไม่มีอะไรให้เทียบ → ไม่แสดงแถบ
        const scale = r.reorderLevel > 0 ? Math.max(r.reorderLevel * 2, r.onHand) : 0;
        const pct = scale > 0 ? Math.min(100, Math.round((r.onHand / scale) * 100)) : 0;
        return (
          <div className="min-w-[110px] space-y-1">
            <div className="flex items-center gap-1.5">
              <span className={`tabular-nums text-sm font-semibold ${st === "out" ? "text-destructive" : st === "low" ? "text-warm" : "text-foreground"}`}>
                {r.onHand}
              </span>
              <span className="text-xs text-muted-foreground">{r.unit}</span>
              {st !== "ok" && <AlertTriangle className={`h-3.5 w-3.5 ${st === "out" ? "text-destructive" : "text-warm"}`} />}
            </div>
            {r.reorderLevel > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08]">
                <div className={cn("h-full rounded-full transition-all",
                  st === "out" ? "bg-destructive" : st === "low" ? "bg-warm" : "bg-primary")}
                  style={{ width: `${Math.max(pct, r.onHand > 0 ? 4 : 0)}%` }} />
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "reorderLevel",
      label: "จุดสั่งซื้อ",
      render: (r) => <span className="text-xs text-muted-foreground tabular-nums">{r.reorderLevel || "-"}</span>,
    },
    {
      key: "location",
      label: "ที่จัดเก็บ",
      render: (r) => <span className="text-xs text-muted-foreground">{r.location ?? "-"}</span>,
    },
    {
      key: "unitPrice",
      label: "ราคา/หน่วย",
      sortable: true,
      sortValue: (r) => r.unitPrice ?? 0,
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.unitPrice ? formatCurrency(r.unitPrice) : "-"}</span>,
    },
    {
      key: "inventoryValue",
      label: "มูลค่าคงคลัง",
      sortable: true,
      sortValue: (r) => r.onHand * (r.unitPrice ?? 0),
      render: (r) => <span className="text-xs font-medium tabular-nums text-foreground">{r.unitPrice ? formatCurrency(r.onHand * r.unitPrice) : "-"}</span>,
    },
    {
      key: "latestVendor",
      label: "ร้านที่ซื้อล่าสุด",
      filterText: (r) => r.latestVendor ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.latestVendor ?? "-"}</span>,
    },
    {
      key: "status",
      label: "สถานะ",
      render: (r) => {
        const st = stockStatus(r);
        return st === "ok"
          ? <Badge variant="active">ปกติ</Badge>
          : st === "low"
          ? <Badge variant="repair">ใกล้หมด</Badge>
          : <Badge variant="lost">หมด</Badge>;
      },
    },
    {
      key: "actions",
      label: "",
      thClassName: "text-right",
      className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <StockRowActions
            stockItemId={r.id}
            unit={r.unit}
            onHand={r.onHand}
            departments={departments}
            canConvertToAsset={r.canConvertToAsset}
            employees={employees}
            sites={sites}
            vendorNames={vendorNames}
            itemName={r.name}
            warrantyEnd={r.warrantyEnd}
            // "แก้ไข" ย้ายเข้าเมนู "⋮ เพิ่มเติม" แทนไอคอนดินสอแยกท้ายแถว (ตัวที่ 6) — แถวปุ่มเดิมยาว
            // เกินไปจนแยกไอคอนยาก โดยเฉพาะ "รับเข้า/คืนของ" ที่หน้าตาคล้ายกัน (ผู้ใช้แจ้ง 2569-08-27)
            extraMenuItems={
              <EditStockItem
                asMenuItem
                item={{ id: r.id, name: r.name, brand: r.brand, model: r.model, variantLabel: r.variantLabel, sku: r.sku, barcode: r.barcode, categoryId: r.categoryId, unit: r.unit, reorderLevel: r.reorderLevel, location: r.location, unitPrice: r.unitPrice, canConvertToAsset: r.canConvertToAsset }}
                categories={categories} brands={brands} units={units} locations={locations} variantLabels={variantLabels}
              />
            }
          />
        </div>
      ),
    },
  ];

  const totalValue = data.reduce((s, r) => s + r.onHand * (r.unitPrice ?? 0), 0);

  return (
    <div className="space-y-2">
      <DataTable
        data={data}
        columns={columns}
        tableId="stock"
      urlState
      getRowKey={(r) => r.id}
        searchText={(r) => [r.name, r.sku, r.barcode, r.variantLabel, r.categoryName, r.location, r.latestVendor].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหาชื่อ, SKU, บาร์โค้ด..."
        statusOf={(r) => stockStatus(r)}
        defaultStatusFilter="instock"
        statusFilters={filters}
        onRowClick={(r) => router.push(`/stock/${r.id}`)}
        emptyIcon={<Boxes className="h-10 w-10 text-muted-foreground/30" />}
        emptyText="ยังไม่มีรายการสต๊อก — กด “เพิ่มรายการ” เพื่อเริ่ม"
        toolbar={<NewStockItem categories={categories} brands={brands} units={units} locations={locations} variantLabels={variantLabels} />}
      />
      <div className="flex items-center justify-end gap-2 rounded-xl border border-border bg-foreground/[0.02] px-4 py-2.5">
        <span className="text-xs text-muted-foreground">มูลค่าคงคลังรวมทั้งหมด ({data.length} รายการ)</span>
        <span className="font-manrope text-sm font-bold tabular-nums text-foreground">{formatCurrency(totalValue)}</span>
      </div>
    </div>
  );
}
