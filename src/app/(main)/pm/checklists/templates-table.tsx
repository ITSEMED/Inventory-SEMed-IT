"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Pencil, Plus, Power } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { setPmTemplateActive } from "@/lib/actions/pm-templates";
import { PM_CYCLE_LABEL, PM_DEVICE_TYPE_LABEL } from "@/lib/pm-types";

export type TemplateRow = {
  id: number;
  code: string;
  name: string;
  deviceType: string;
  cycle: string;
  version: number;
  itemCount: number;
  usage: number;
  isActive: boolean;
};

export function TemplatesTable({ rows, canCreate, canUpdate }: { rows: TemplateRow[]; canCreate: boolean; canUpdate: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  async function toggle(t: TemplateRow) {
    if (t.isActive) {
      const ok = await confirm({
        title: `ปิดใช้งานแม่แบบ ${t.code}?`,
        description: "ปิดแล้วเลือกแม่แบบนี้ตอนสร้าง PM ใหม่ไม่ได้ งาน PM ที่สร้างไปแล้วไม่กระทบ เปิดกลับมาได้ภายหลัง",
        confirmLabel: "ปิดใช้งาน",
        tone: "destructive",
      });
      if (!ok) return;
    }
    start(async () => {
      const r = await setPmTemplateActive(t.id, !t.isActive);
      if (r.success) {
        toast.success(t.isActive ? "ปิดใช้งานแม่แบบแล้ว" : "เปิดใช้งานแม่แบบแล้ว");
        router.refresh();
      } else toast.error(r.error ?? "ทำรายการไม่สำเร็จ");
    });
  }

  const columns: Column<TemplateRow>[] = [
    {
      key: "code", label: "รหัส", fixed: true, sortable: true, sortValue: (r) => r.code, filterText: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-medium text-primary">{r.code}</span>,
    },
    {
      key: "name", label: "ชื่อแม่แบบ", sortable: true, sortValue: (r) => r.name, filterText: (r) => r.name,
      render: (r) => <span className="text-sm text-foreground">{r.name}</span>,
    },
    {
      key: "deviceType", label: "ชนิดอุปกรณ์", sortable: true, sortValue: (r) => r.deviceType,
      filterText: (r) => PM_DEVICE_TYPE_LABEL[r.deviceType as keyof typeof PM_DEVICE_TYPE_LABEL] ?? r.deviceType,
      render: (r) => <span className="text-xs text-muted-foreground">{PM_DEVICE_TYPE_LABEL[r.deviceType as keyof typeof PM_DEVICE_TYPE_LABEL] ?? r.deviceType}</span>,
    },
    { key: "cycle", label: "รอบ", filterText: (r) => PM_CYCLE_LABEL[r.cycle] ?? r.cycle, render: (r) => <span className="text-xs text-muted-foreground">{PM_CYCLE_LABEL[r.cycle] ?? r.cycle}</span> },
    { key: "items", label: "จำนวนข้อ", sortable: true, sortValue: (r) => r.itemCount, render: (r) => <span className="tabular-nums text-xs">{r.itemCount}</span> },
    { key: "usage", label: "ใช้อยู่ (งาน)", sortable: true, sortValue: (r) => r.usage, render: (r) => <span className="tabular-nums text-xs">{r.usage}</span> },
    {
      key: "status", label: "สถานะ", filterText: (r) => (r.isActive ? "ใช้งาน" : "ปิดใช้งาน"),
      render: (r) => (
        <Badge variant="outline" className={r.isActive ? "border-primary/25 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"}>
          {r.isActive ? "ใช้งาน" : "ปิดใช้งาน"} · v{r.version}
        </Badge>
      ),
    },
    {
      key: "actions", label: "จัดการ", fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {canUpdate && (
            <Link href={`/pm/checklists/${r.id}/edit`} aria-label={`แก้ไขแม่แบบ ${r.code}`} title="แก้ไข" className="tap-target inline-flex rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary">
              <Pencil className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {canCreate && (
            <Link href={`/pm/checklists/new?from=${r.id}`} aria-label={`ทำสำเนาแม่แบบ ${r.code}`} title="ทำสำเนา" className="tap-target inline-flex rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary">
              <Copy className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {canUpdate && (
            <button type="button" disabled={pending} onClick={() => void toggle(r)} aria-label={`${r.isActive ? "ปิด" : "เปิด"}ใช้งานแม่แบบ ${r.code}`} title={r.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"} className="tap-target inline-flex rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary disabled:opacity-50">
              <Power className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {dialog}
      {canCreate && (
        <div className="flex justify-end">
          <Button asChild variant="primary" size="sm">
            <Link href="/pm/checklists/new">
              <Plus className="h-4 w-4" aria-hidden /> สร้างแม่แบบ
            </Link>
          </Button>
        </div>
      )}
      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="pm-templates"
        searchText={(r) => [r.code, r.name, PM_DEVICE_TYPE_LABEL[r.deviceType as keyof typeof PM_DEVICE_TYPE_LABEL]].join(" ")}
        searchPlaceholder="ค้นหารหัส/ชื่อแม่แบบ…"
        perPage={25}
      />
    </div>
  );
}
