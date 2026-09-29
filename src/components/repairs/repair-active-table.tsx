"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { XCircle } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatCurrency } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL, REPAIR_STATUS_BADGE_VARIANT } from "@/lib/repair-status";
import { RepairActions } from "@/components/repairs/repair-actions";
import { useConfirm } from "@/components/ui/use-confirm";
import { cancelRepair } from "@/lib/actions/repairs";
import { VendorHoldingsBoard } from "@/components/repairs/vendor-holdings-board";
import { groupVendorHoldings, UNKNOWN_VENDOR_KEY } from "@/lib/utils/vendor-holdings";
import type { RepairType, ClaimOutcome } from "@prisma/client";

export type RepairActiveRow = {
  id: number;
  ticketNo: string;
  assetId: string;
  assetDbId: number;
  assetLabel: string;
  categoryCode: string;
  type: RepairType;
  claimOutcome: ClaimOutcome | null;
  vendorName: string | null;
  symptom: string | null;
  sentDate: Date | null;
  expectedReturn: Date | null;
  estimatedCost: number | null;
  status: string;
  isComponentTicket: boolean;
  needsApproval: boolean;
  componentLabel: string | null;
  componentType: string | null;
  componentSerialNo: string | null;
  componentAlreadyOut: boolean;
  createdByEmail: string | null;
  createdByName: string | null;
};

type QuickFilter = "all" | "overdue" | "needsApproval" | "claim" | "internal";

export function RepairActiveTable({ rows, receiverNames, departments = [], operatorEmail = null }: { rows: RepairActiveRow[]; receiverNames: string[]; departments?: { id: number; name: string }[]; operatorEmail?: string | null }) {
  const router = useRouter();
  const [filter, setFilter] = useState<QuickFilter>("all");
  // กรองตามร้าน แยกจากชิปด้านล่างโดยตั้งใจ — ใช้ร่วมกันได้ (เช่น "เกินกำหนด" + "ร้าน ABC")
  // และไม่เอาร้าน N ร้านไปยัดรวมกับชิป 5 ตัวจนรกจนหาของเดิมไม่เจอ
  const [vendorKey, setVendorKey] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const now = useMemo(() => new Date(), []);

  const holdings = useMemo(() => groupVendorHoldings(rows, now.getTime()), [rows, now]);

  const overdueCount = rows.filter((r) => r.expectedReturn && r.expectedReturn < now).length;
  const approvalCount = rows.filter((r) => r.needsApproval).length;
  const claimCount = rows.filter((r) => r.type === "claim").length;
  const internalCount = rows.filter((r) => r.type === "internal").length;

  const filtered = useMemo(() => {
    const byChip = (() => {
      switch (filter) {
        case "overdue": return rows.filter((r) => r.expectedReturn && r.expectedReturn < now);
        case "needsApproval": return rows.filter((r) => r.needsApproval);
        case "claim": return rows.filter((r) => r.type === "claim");
        case "internal": return rows.filter((r) => r.type === "internal");
        default: return rows;
      }
    })();
    if (!vendorKey) return byChip;
    // คีย์ต้อง normalize แบบเดียวกับ groupVendorHoldings ไม่งั้นกดร้านแล้วตารางว่าง
    return byChip.filter((r) => (r.vendorName?.trim() ? r.vendorName.trim().toLowerCase() : UNKNOWN_VENDOR_KEY) === vendorKey);
  }, [rows, filter, now, vendorKey]);

  async function bulkCancel(selected: RepairActiveRow[], clear: () => void) {
    if (!(await confirm({ title: `ยกเลิกใบงาน ${selected.length} รายการ?`, description: "ไม่นับค่าใช้จ่าย และคืนสถานะเครื่อง", tone: "destructive" }))) return;
    start(async () => {
      let failed = 0;
      for (const r of selected) {
        const res = await cancelRepair({ id: r.id });
        if (!res.ok) failed++;
      }
      if (failed > 0) toast.warning(`ยกเลิกไม่สำเร็จ ${failed} จาก ${selected.length} รายการ`);
      else toast.success(`ยกเลิก ${selected.length} รายการแล้ว`);
      clear();
      router.refresh();
    });
  }

  const columns: Column<RepairActiveRow>[] = [
    {
      key: "ticketNo", label: "เลขที่", fixed: true, sortable: true, sortValue: (r) => r.ticketNo, filterText: (r) => r.ticketNo,
      render: (r) => <Link href={`/repairs/${r.ticketNo}`} className="font-mono text-xs text-primary hover:underline">{r.ticketNo}</Link>,
    },
    {
      key: "asset", label: "อุปกรณ์", sortable: true, sortValue: (r) => r.assetLabel, filterText: (r) => [r.assetId, r.assetLabel].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
          <p className="max-w-[160px] truncate text-xs text-muted-foreground">{r.assetLabel}</p>
          {r.componentLabel && (
            <span className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-violet/30 bg-violet/10 px-1.5 py-0.5 text-2xs font-medium text-violet">
              เฉพาะชิ้นส่วน · {r.componentLabel}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "type", label: "ประเภท", sortable: true, sortValue: (r) => REPAIR_TYPE_LABEL_SHORT[r.type], filterText: (r) => REPAIR_TYPE_LABEL_SHORT[r.type],
      render: (r) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_TYPE_BADGE_CLASS[r.type]}`}>{REPAIR_TYPE_LABEL_SHORT[r.type]}</span>,
    },
    { key: "vendorName", label: "ร้าน/ศูนย์", filterText: (r) => r.vendorName ?? "", render: (r) => <span className="text-xs text-muted-foreground">{r.vendorName ?? "-"}</span> },
    { key: "symptom", label: "อาการ", filterText: (r) => r.symptom ?? "", render: (r) => <span className="block max-w-[200px] truncate text-xs text-muted-foreground">{r.symptom ?? "-"}</span> },
    {
      key: "sentDate", label: "ส่งซ่อม", sortable: true, sortValue: (r) => r.sentDate?.getTime() ?? 0,
      render: (r) => <span className="text-xs text-muted-foreground">{r.sentDate ? formatDate(r.sentDate) : "-"}</span>,
    },
    {
      key: "estimatedCost", label: "ค่าประมาณการ", sortable: true, sortValue: (r) => r.estimatedCost ?? 0,
      render: (r) => (
        <div className="text-right">
          <span className="text-xs tabular-nums">{r.estimatedCost != null ? formatCurrency(r.estimatedCost) : "-"}</span>
          {r.needsApproval && <p className="text-2xs font-medium text-warm">รออนุมัติ</p>}
        </div>
      ),
      thClassName: "text-right",
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => REPAIR_STATUS_LABEL[r.status as keyof typeof REPAIR_STATUS_LABEL] ?? r.status,
      render: (r) => <Badge variant={REPAIR_STATUS_BADGE_VARIANT[r.status as keyof typeof REPAIR_STATUS_BADGE_VARIANT] ?? "secondary"}>{REPAIR_STATUS_LABEL[r.status as keyof typeof REPAIR_STATUS_LABEL] ?? r.status}</Badge>,
    },
    {
      key: "createdBy", label: "ผู้สร้างรายการ", sortable: true,
      sortValue: (r) => r.createdByName ?? "", filterText: (r) => r.createdByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground" title={r.createdByEmail ?? undefined}>{r.createdByName ?? "-"}</span>,
    },
    {
      key: "actions", label: "", fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => (
        <RepairActions
          id={r.id} estimatedCost={r.estimatedCost} receiverNames={receiverNames} departments={departments}
          status={r.status === "open" || r.status === "in_progress" || r.status === "waiting_parts" ? r.status : undefined}
          isComponentTicket={r.isComponentTicket} componentLabel={r.componentLabel}
          componentType={r.componentType} componentSerialNo={r.componentSerialNo}
          componentAlreadyOut={r.componentAlreadyOut} operatorEmail={operatorEmail}
          repairType={r.type} initialClaimOutcome={r.claimOutcome}
          assetId={r.assetId} assetDbId={r.assetDbId} categoryCode={r.categoryCode}
        />
      ),
    },
  ];

  const chips: { key: QuickFilter; label: string; count: number }[] = [
    { key: "all", label: "ทั้งหมด", count: rows.length },
    { key: "overdue", label: "เกินกำหนด", count: overdueCount },
    { key: "needsApproval", label: "รออนุมัติ", count: approvalCount },
    { key: "claim", label: "เคลม", count: claimCount },
    { key: "internal", label: "ซ่อมภายใน", count: internalCount },
  ];

  return (
    <div className="space-y-3">
      {confirmDialog}
      <VendorHoldingsBoard holdings={holdings} selectedKey={vendorKey} onSelect={setVendorKey} />
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.key}
            onClick={() => setFilter(c.key)}
            className={`inline-flex min-h-[28px] touch-manipulation items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              filter === c.key ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {c.label} <span className="rounded-full bg-foreground/[0.08] px-1.5 text-2xs">{c.count}</span>
          </button>
        ))}
      </div>
      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="repairs-active"
        urlState
        exportName="repairs-active"
        searchText={(r) => [r.ticketNo, r.assetId, r.assetLabel, r.vendorName, r.symptom, r.createdByName].filter(Boolean).join(" ")}
        searchPlaceholder="ค้นหาเลขที่ใบ, อุปกรณ์, ร้าน…"
        onRowClick={(r) => router.push(`/repairs/${r.ticketNo}`)}
        selectable
        bulkActions={(selected, clear) => (
          <Button variant="outline" size="sm" className="gap-1.5 text-xs text-destructive" disabled={pending} onClick={() => bulkCancel(selected, clear)}>
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> ยกเลิกที่เลือก ({selected.length})
          </Button>
        )}
        emptyText="ไม่มีรายการ"
      />
    </div>
  );
}
