"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { confirmCountLine, type CountSessionItemRow } from "@/lib/actions/stock-count";
import { CountHistoryButton } from "./count-history-button";

export function CountLineTable({ sessionOpen, items }: { sessionOpen: boolean; items: CountSessionItemRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  async function confirmRow(lineId: number) {
    setConfirmingId(lineId);
    const res = await confirmCountLine({ lineId });
    setConfirmingId(null);
    if (!res.ok) {
      toast.error(res.error ?? "ยืนยันไม่สำเร็จ");
      return;
    }
    toast.success("ยืนยันปรับยอดแล้ว");
    start(() => router.refresh());
  }

  const columns: Column<CountSessionItemRow>[] = [
    { key: "name", label: "รายการ", render: (r) => <span className="text-sm text-foreground">{r.name}</span> },
    { key: "history", label: "", render: (r) => <CountHistoryButton item={r} /> },
    {
      key: "system", label: "ยอดระบบ",
      render: (r) => <span className="tabular-nums text-sm">{r.systemOnHand.toLocaleString()} {r.unit}</span>,
    },
    {
      key: "counted", label: "นับได้",
      render: (r) => r.latestLine
        ? <span className="tabular-nums text-sm">{r.latestLine.countedQty.toLocaleString()} {r.unit}</span>
        : <span className="text-xs text-muted-foreground">—</span>,
    },
    {
      key: "variance", label: "ส่วนต่าง",
      render: (r) => {
        if (!r.latestLine) return <span className="text-xs text-muted-foreground">—</span>;
        const diff = r.latestLine.countedQty - r.latestLine.systemOnHand;
        if (diff === 0) return <Badge variant="active">ตรง</Badge>;
        return <Badge variant={diff > 0 ? "spare" : "repair"}>{diff > 0 ? `+${diff}` : diff}</Badge>;
      },
    },
    {
      key: "status", label: "สถานะ",
      render: (r) => {
        if (!r.latestLine) return <Badge variant="secondary">ยังไม่นับ</Badge>;
        if (r.latestLine.confirmed) return (
          <Badge variant="active" title={r.latestLine.confirmedByEmail ? `ผู้ตรวจ: ${r.latestLine.confirmedByEmail}` : undefined}>
            ยืนยันแล้ว
          </Badge>
        );
        const lineId = r.latestLine.id;
        return (
          <Button
            size="sm"
            variant="outline"
            disabled={!sessionOpen || confirmingId === lineId}
            onClick={() => confirmRow(lineId)}
          >
            ยืนยัน
          </Button>
        );
      },
    },
  ];

  return (
    <DataTable
      data={items}
      columns={columns}
      getRowKey={(r) => r.stockItemId}
      searchText={(r) => r.name}
      searchPlaceholder="ค้นหารายการ"
    />
  );
}
