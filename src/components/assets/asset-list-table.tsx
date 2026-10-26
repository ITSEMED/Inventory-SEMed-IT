"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DataTable, type Column, type ViewCtx } from "@/components/ui/data-table";
import { Shield, ShieldOff, Rows3, LayoutGrid } from "lucide-react";
import { formatDate, formatCurrency, employeeDisplayName } from "@/lib/utils";
import { StatusBadge, buildStatusFilters, statusConfig } from "./asset-table-shared";
import { AssetActions } from "./asset-actions";
import { AddAssetDialog } from "./add-asset-dialog";
import { AssetBulkActions } from "./asset-bulk-actions";
import { AssetCardGrid } from "./asset-card-grid";
import { ROW_CONFIG, careCounts, type RowVariant } from "./asset-row-config";
import { CareChips } from "./care-chips";
import { AssetRowView } from "./asset-row-view";
import { RepairCountBadge } from "./repair-count-badge";
import { OpenRepairChip } from "./open-repair-chip";
import type { RepairType } from "@prisma/client";

export type AssetRow = {
  id: number;
  assetId: string;
  /** รหัสเดิมจากการเปลี่ยนรหัส (asset-recode.ts) — ใช้ค้นหาเท่านั้น */
  previousAssetIds?: string[];
  itemType: string | null;
  deviceName: string | null;
  brand: string | null;
  series: string | null;
  serialNo: string | null;
  location: string | null;
  status: string;
  warrantyEnd: string | Date | null;
  assignedDate: string | Date | null;
  dateAdded?: string | Date | null;
  purchasePrice: number | null;
  remark: string | null;
  screenSize?: string | null;
  assignedEmployee: { fullName: string; nickname: string | null } | null;
  /**
   * ผู้เบิกแบบพิมพ์ชื่อเอง (ไม่ผูกกับพนักงานในระบบ) — มาจากรายการเบิก/โอนล่าสุดที่ยังไม่ถูกคืน
   * มีค่าเฉพาะเมื่อเครื่องใช้งานอยู่และ assignedEmployee ว่าง (ดู assets-query.ts)
   */
  recipientName?: string | null;
  department: { name: string } | null;
  vendorName?: string | null;
  siteName?: string | null;
  upsNextBattery?: string | Date | null;
  /** อุปกรณ์หลักที่ผูกอยู่ — ผูกได้ทุกหมวด ไม่จำกัดแค่คอมพิวเตอร์แล้ว */
  parentAsset?: { assetId: string; deviceName?: string | null; categoryName?: string | null } | null;
  /** จอที่ผูกกับคอมเครื่องนี้ (สำหรับหน้าคอมพิวเตอร์) */
  linkedMonitors?: { assetId: string; brand: string | null; series: string | null; screenSize: string | null }[];
  cpu?: string | null;
  ram?: string | null;
  deviceType?: string | null;
  osLicenseType?: string | null;
  edrInstalled?: boolean | null;
  /** heartbeat ล่าสุดของ Agent ที่ผูกกับเครื่องนี้ (null = ไม่มี Agent ผูก) */
  agentLastSeen?: string | null;
  /** ผูก Agent แล้วหรือยัง — undefined = หมวดที่ไม่มี Agent (ไม่ใช่คอมพิวเตอร์) */
  hasAgent?: boolean;
  phoneNumber?: string | null;
  imei?: string | null;
  numberLabel?: string | null;
  deskPhoneNumber?: string | null;
  simPackage?: string | null;
  simPackagePrice?: number | null;
  simBillingCycle?: string | null;
  ipAddress?: string | null;
  port?: number | null;
  deviceNumber?: number | null;
  label?: string | null;
  inspectedYears?: number[];
  /** Signed Supabase Storage URL for the asset photo (card/grid view). */
  photoUrl?: string | null;
  /** "ซ่อม N ครั้ง" — มาจากแหล่งเดียว (getAssetRepairAggregates): ticket≠cancelled + visit corrective, ไม่กรองด้วยค่าใช้จ่าย */
  repairCount?: number;
  /** ค่าซ่อมสะสม (ticket.cost + visit.totalCost) — คู่กับ repairCount เสมอ ไม่ใช้แทนกัน (ดู [[repair-system-overhaul-plan]]) */
  repairCost?: number;
  /**
   * ใบซ่อมทั้งเครื่องที่ยังเปิดอยู่ — ทำชิป "กำลังซ่อม" ข้างป้ายสถานะ
   * แยกจาก `status` โดยตั้งใจ: สถานะในทะเบียนกับงานซ่อมที่ค้างเป็นคนละเรื่อง และหลุดจากกันได้
   */
  openRepair?: { ticketNo: string; expectedReturn: string | Date | null; type: RepairType } | null;
};

type Dept = { id: number; name: string };
type Variant =
  | "computer" | "monitor" | "peripheral" | "accessory" | "ups"
  | "mobile" | "phone" | "tablet" | "accesscontrol" | "network" | "ap" | "generic";

// Columns visible by default per variant (everything else is in the คอลัมน์ menu)
// "repairs" (ซ่อม N ครั้ง) โผล่ทุกหมวด — ดูง่ายว่าเครื่องไหนงอแงบ่อยโดยไม่ต้องกดเข้าไปดู
const VISIBLE: Record<Variant, string[]> = {
  computer: ["assetId", "deviceName", "brand", "assignedEmployee", "department", "site", "deviceType", "monitors", "os", "edr", "repairs", "status", "warrantyEnd"],
  monitor: ["assetId", "brand", "screenSize", "serialNo", "parent", "assignedEmployee", "department", "repairs", "status", "warrantyEnd"],
  peripheral: ["assetId", "itemType", "brand", "assignedEmployee", "department", "repairs", "status", "warrantyEnd"],
  accessory: ["assetId", "itemType", "brand", "assignedEmployee", "department", "repairs", "status", "warrantyEnd"],
  ups: ["assetId", "brand", "serialNo", "assignedEmployee", "department", "battery", "repairs", "status", "warrantyEnd"],
  mobile: ["assetId", "brand", "phone", "imei", "sim", "assignedEmployee", "repairs", "status"],
  phone: ["assetId", "deskPhone", "brand", "assignedEmployee", "department", "site", "location", "repairs", "status"],
  tablet: ["assetId", "numberLabel", "brand", "phone", "imei", "assignedEmployee", "repairs", "status"],
  accesscontrol: ["assetId", "itemType", "label", "brand", "location", "site", "ip", "repairs", "status"],
  network: ["assetId", "itemType", "brand", "location", "ip", "repairs", "status", "warrantyEnd"],
  ap: ["assetId", "deviceName", "brand", "site", "ip", "repairs", "status", "warrantyEnd"],
  generic: ["assetId", "itemType", "brand", "assignedEmployee", "department", "location", "repairs", "status", "warrantyEnd"],
};

export function AssetListTable({
  data,
  departments,
  revalidatePath,
  variant,
  categoryCode,
  nowMs,
}: {
  data: AssetRow[];
  departments: Dept[];
  revalidatePath: string;
  variant: Variant;
  categoryCode: string;
  /**
   * เวลาจาก server สำหรับคิด "ประกันหมด / แบตครบกำหนด"
   *
   * ห้ามเรียก Date.now() ในคอมโพเนนต์นี้ — มันถูก SSR ที่ server แล้ว hydrate ที่ client
   * ถ้าอ่านนาฬิกาเองสองรอบจะได้คนละค่า เสี่ยง hydration mismatch (React #418)
   */
  nowMs: number;
}) {
  const router = useRouter();
  const revalidatePaths = [revalidatePath];
  const vis = VISIBLE[variant] ?? VISIBLE.generic;
  const hiddenByDefault = (key: string) => !vis.includes(key);

  // ตัวกรองจากการ์ด "ต้องดูแล" อยู่ใน URL (?care=) — กดเข้าเครื่องแล้วกลับมายังเห็นชุดเดิม และแชร์ลิงก์ได้
  const searchParams = useSearchParams();
  const careFilter = searchParams.get("care");
  const setCareFilter = (key: string | null) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (key) sp.set("care", key); else sp.delete("care");
    const qs = sp.toString();
    router.replace(qs ? `?${qs}` : window.location.pathname, { scroll: false });
  };
  const rowConfig = ROW_CONFIG[variant as RowVariant];

  // นับ "ต้องดูแล" จากข้อมูลทั้งหมดของหมวด (ก่อนกรอง) — ตัวเลขจึงไม่ยุบเวลากดกรอง
  const care = useMemo(() => (rowConfig ? careCounts(data, rowConfig.care, nowMs) : {}), [data, rowConfig, nowMs]);

  // กรองตาม care chip ก่อนส่งเข้า DataTable → statusFilters + ตารางเห็นชุดเดียวกัน
  const rule = rowConfig?.care.find((c) => c.key === careFilter) ?? null;
  const shownData = useMemo(() => (rule ? data.filter((r) => rule.match(r, nowMs)) : data), [data, rule, nowMs]);

  // Full superset of columns — user toggles visibility via the คอลัมน์ menu
  // ⚠️ ต้องครอบ useMemo: DataTable ใช้ `columns` เป็น dependency ของ useMemo ทั้ง colOptions และ filtered
  // ถ้าสร้าง array ใหม่ทุก render (แบบเดิม) dependency จะเปลี่ยนทุกครั้ง → คำนวณตัวเลือกตัวกรองใหม่หมด
  // (ทุกคอลัมน์ × ทุกแถว + sort ภาษาไทย) ทุกครั้งที่พิมพ์ค้นหา/กดอะไรก็ตาม ทั้งที่ข้อมูลไม่ได้เปลี่ยนเลย
  const columns: Column<AssetRow>[] = useMemo(() => {
  const raw: (Column<AssetRow> & { key: string })[] = [
    { key: "assetId", label: "Asset ID", fixed: true, sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <span className="font-mono text-xs font-medium text-primary">{r.assetId}</span> },
    { key: "itemType", label: "ประเภท", filterText: (r) => r.itemType ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.itemType ?? "-"}</span> },
    { key: "deviceName", label: "ชื่ออุปกรณ์", filterText: (r) => r.deviceName ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.deviceName ?? "-"}</span> },
    { key: "brand", label: "ยี่ห้อ / รุ่น", sortable: true, sortValue: (r) => [r.brand, r.series].filter(Boolean).join(" "), filterText: (r) => [r.brand, r.series].filter(Boolean).join(" "),
      render: (r) => (<div><p className="text-xs font-medium text-foreground">{r.brand ?? "-"}</p><p className="max-w-[160px] truncate text-xs text-muted-foreground">{r.series ?? "-"}</p></div>) },
    { key: "serialNo", label: "Serial No.", filterText: (r) => r.serialNo ?? "",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.serialNo ?? "-"}</span> },
    { key: "deviceType", label: "ชนิด", filterText: (r) => r.deviceType ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.deviceType ?? "-"}</span> },
    { key: "cpu", label: "CPU", filterText: (r) => r.cpu ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.cpu ?? "-"}</span> },
    { key: "ram", label: "RAM", filterText: (r) => r.ram ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.ram ?? "-"}</span> },
    { key: "os", label: "OS", filterText: (r) => r.osLicenseType ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.osLicenseType ?? "-"}</span> },
    { key: "edr", label: "EDR",
      render: (r) => r.edrInstalled == null ? <span className="text-xs text-muted-foreground">-</span>
        : r.edrInstalled ? <Shield className="h-3.5 w-3.5 text-primary" /> : <ShieldOff className="h-3.5 w-3.5 text-destructive" /> },
    { key: "screenSize", label: "ขนาดหน้าจอ", filterText: (r) => r.screenSize ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.screenSize ?? "-"}</span> },
    { key: "parent", label: "ผูกกับ", filterText: (r) => r.parentAsset ? [r.parentAsset.assetId, r.parentAsset.deviceName].filter(Boolean).join(" ") : "",
      render: (r) => r.parentAsset
        ? (<div><p className="font-mono text-xs text-primary">{r.parentAsset.assetId}</p>{r.parentAsset.deviceName && <p className="max-w-[150px] truncate text-xs text-muted-foreground">{r.parentAsset.deviceName}</p>}</div>)
        : <span className="text-xs text-muted-foreground">-</span> },
    { key: "monitors", label: "จอที่ผูก", filterText: (r) => (r.linkedMonitors ?? []).map((m) => [m.assetId, m.brand, m.series, m.screenSize].filter(Boolean).join(" ")).join(" "),
      render: (r) => {
        const ms = r.linkedMonitors ?? [];
        if (ms.length === 0) return <span className="text-xs text-muted-foreground">-</span>;
        return (
          <div className="space-y-0.5">
            {ms.map((m) => (
              <div key={m.assetId} className="text-xs">
                <span className="font-mono text-primary">{m.assetId}</span>
                <span className="ml-1 text-muted-foreground">{[m.brand, m.series].filter(Boolean).join(" ")}{m.screenSize ? ` · ${m.screenSize}` : ""}</span>
              </div>
            ))}
          </div>
        );
      } },
    { key: "battery", label: "เปลี่ยนแบตถัดไป", filterText: (r) => r.upsNextBattery ? formatDate(r.upsNextBattery) : "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.upsNextBattery ? formatDate(r.upsNextBattery) : "-"}</span> },
    { key: "phone", label: "เบอร์โทร", filterText: (r) => r.phoneNumber ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.phoneNumber ?? "-"}</span> },
    { key: "imei", label: "IMEI", filterText: (r) => r.imei ?? "",
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.imei ?? "-"}</span> },
    { key: "deskPhone", label: "เบอร์โต๊ะ", filterText: (r) => r.deskPhoneNumber ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.deskPhoneNumber ?? "-"}</span> },
    { key: "numberLabel", label: "NO", filterText: (r) => r.numberLabel ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.numberLabel ?? "-"}</span> },
    { key: "sim", label: "แพ็คเกจซิม", filterText: (r) => r.simPackage ?? "",
      render: (r) => (<div><p className="text-xs text-foreground">{r.simPackage ?? "-"}</p><p className="text-xs text-muted-foreground">{r.simPackagePrice != null ? formatCurrency(r.simPackagePrice) : ""}{r.simBillingCycle === "monthly" ? "/เดือน" : r.simBillingCycle === "yearly" ? "/ปี" : ""}</p></div>) },
    { key: "ip", label: "IP / Port", filterText: (r) => [r.ipAddress, r.port].filter(Boolean).join(" "),
      render: (r) => (<div><p className="font-mono text-xs text-foreground">{r.ipAddress ?? "-"}</p><p className="text-xs text-muted-foreground">{r.port != null ? `port ${r.port}` : ""}{r.deviceNumber != null ? ` · #${r.deviceNumber}` : ""}</p></div>) },
    { key: "label", label: "Label", filterText: (r) => r.label ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.label ?? "-"}</span> },
    { key: "assignedEmployee", label: variant === "peripheral" || variant === "accessory" ? "ผู้เบิก" : "ผู้ใช้งาน", sortable: true,
      sortValue: (r) => r.assignedEmployee?.fullName ?? "", filterText: (r) => [r.assignedEmployee?.fullName, r.assignedEmployee?.nickname].filter(Boolean).join(" "),
      render: (r) => (<div><span className="text-xs text-foreground">{r.assignedEmployee ? employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname) : <span className="text-muted-foreground">-</span>}</span>{(variant === "peripheral" || variant === "accessory") && r.assignedDate && <p className="text-xs text-muted-foreground">เบิก {formatDate(r.assignedDate)}</p>}</div>) },
    { key: "department", label: "แผนก", sortable: true, sortValue: (r) => r.department?.name ?? "", filterText: (r) => r.department?.name ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.department?.name ?? "-"}</span> },
    { key: "location", label: "สถานที่", filterText: (r) => r.location ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.location ?? "-"}</span> },
    { key: "site", label: "สาขา", filterText: (r) => r.siteName ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.siteName ?? "-"}</span> },
    { key: "dateAdded", label: "วันที่เพิ่ม", sortable: true, sortValue: (r) => (r.dateAdded ? new Date(r.dateAdded).getTime() : 0),
      filterText: (r) => r.dateAdded ? formatDate(r.dateAdded) : "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.dateAdded ? formatDate(r.dateAdded) : "-"}</span> },
    { key: "warrantyEnd", label: "ประกันหมด", sortable: true, sortValue: (r) => (r.warrantyEnd ? new Date(r.warrantyEnd).getTime() : 0),
      filterText: (r) => r.warrantyEnd ? formatDate(r.warrantyEnd) : "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.warrantyEnd ? formatDate(r.warrantyEnd) : "-"}</span> },
    { key: "price", label: "ราคา", sortable: true, sortValue: (r) => r.purchasePrice ?? 0,
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.purchasePrice != null ? formatCurrency(r.purchasePrice) : "-"}</span> },
    { key: "vendor", label: "ผู้ขาย", filterText: (r) => r.vendorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.vendorName ?? "-"}</span> },
    { key: "repairs", label: "ซ่อม", sortable: true, sortValue: (r) => r.repairCount ?? 0,
      render: (r) => <RepairCountBadge n={r.repairCount ?? 0} cost={r.repairCost} /> },
    // ชิป "กำลังซ่อม" อยู่ข้างป้าย ไม่แทนที่ — sortValue/filterText ยังยึด status จริงใน DB
    // เพื่อให้ตัวเลขในแถบกรองสถานะด้านบนตรงกับที่กรองได้ในคอลัมน์นี้
    { key: "status", label: "สถานะ", sortable: true, sortValue: (r) => statusConfig[r.status]?.label ?? r.status, filterText: (r) => statusConfig[r.status]?.label ?? r.status,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge status={r.status} />
          {r.openRepair && <OpenRepairChip ticketNo={r.openRepair.ticketNo} expectedReturn={r.openRepair.expectedReturn} nowMs={nowMs} />}
        </div>
      ) },
  ];

    const cols: Column<AssetRow>[] = raw.map((c) => ({ ...c, defaultHidden: c.fixed ? false : hiddenByDefault(c.key) }));

    cols.push({
      key: "actions", label: "", fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => (
        <div className="flex justify-end">
          {/* compact เหมือนมุมมองแถว — คอลัมน์ "จัดการ" ที่มีปุ่มครบชุดดันตารางให้กว้างเกินจอจนต้องเลื่อน */}
          <AssetActions assetId={r.id} assetIdStr={r.assetId} assetLabel={r.deviceName ?? r.brand ?? ""} status={r.status} hasUser={!!r.assignedEmployee} departments={departments} revalidatePaths={revalidatePaths} openRepair={r.openRepair ? { ticketNo: r.openRepair.ticketNo, type: r.openRepair.type } : null} needsDisposal={categoryCode === "01"} compact />
        </div>
      ),
    });
    return cols;
    // `vis`/`revalidatePaths` derive จาก variant/revalidatePath ตรงๆ จึงใส่ต้นทางแทนตัวแปรที่สร้างใหม่ทุก render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, departments, revalidatePath]);

  return (
    <div className="space-y-4">
      {rowConfig && (
        <CareChips rules={rowConfig.care} counts={care} active={careFilter} onToggle={setCareFilter} />
      )}
      <DataTable
        data={shownData}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId={`assets-${variant}`}
        urlState
        exportName={`assets-${variant}`}
        searchText={(r) => [r.assetId, r.itemType, r.deviceName, r.brand, r.series, r.serialNo, r.assignedEmployee?.fullName, r.assignedEmployee?.nickname, r.department?.name, r.location, r.phoneNumber, r.deskPhoneNumber, r.imei, r.ipAddress, r.label].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหา Asset ID, ยี่ห้อ, ผู้ใช้..."
        statusOf={(r) => r.status}
        statusFilters={buildStatusFilters(shownData)}
        onRowClick={(r) => router.push(`/assets/item/${r.assetId}`)}
        selectable
        bulkActions={(rows, clear) => (
          <AssetBulkActions ids={rows.map((r) => r.id)} clear={clear} revalidatePath={revalidatePath} />
        )}
        toolbar={<AddAssetDialog categoryCode={categoryCode} departments={departments} />}
        views={[
          ...(rowConfig ? [{
            key: "row", label: "แถว", icon: <Rows3 className="h-3.5 w-3.5" />,
            // AssetRowView เป็น grid 6 คอลัมน์ ซ่อนตัวเองต่ำกว่า 1000px (hidden min-[1000px]:block)
            // และ "แถว" คือ view เริ่มต้น → บนมือถือเคยไม่ขึ้นรายการอะไรเลย เห็นแต่ "205 รายการ"
            // จอเล็กจึงตกมาใช้การ์ดแทน (คอมโพเนนต์เดียวกับ view "การ์ด" ซึ่ง responsive อยู่แล้ว)
            render: (rows: AssetRow[], ctx: ViewCtx<AssetRow>) => (
              <>
                <AssetRowView rows={rows} ctx={ctx} config={rowConfig} needsDisposal={categoryCode === "01"} departments={departments} revalidatePath={revalidatePath} columns={columns} nowMs={nowMs} />
                <div className="min-[1000px]:hidden">
                  <AssetCardGrid data={rows} variant={variant} fields={ctx.visibleKeys} columns={columns} nowMs={nowMs} />
                </div>
              </>
            ),
          }] : []),
          {
            key: "grid", label: "การ์ด", icon: <LayoutGrid className="h-3.5 w-3.5" />,
            render: (rows: AssetRow[], ctx: ViewCtx<AssetRow>) => (
              <AssetCardGrid data={rows} variant={variant} fields={ctx.visibleKeys} columns={columns} nowMs={nowMs} />
            ),
          },
        ]}
      />
    </div>
  );
}
