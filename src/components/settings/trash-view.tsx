"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { DataTable, type Column } from "@/components/ui/data-table";
import { RotateCcw, Trash2, Users, Building2, AppWindow, Inbox, ShoppingCart, Package, KeyRound, Palette, Lightbulb, GanttChartSquare, Receipt, Table2, ClipboardCheck, FileSignature, SearchCheck, Scale } from "lucide-react";
import { restoreItem, purgeItem, type TrashKind } from "@/lib/actions/trash";
import { TH_TIME_ZONE } from "@/lib/utils";

export type TrashItem = { id: number; label: string; sub: string; deletedAt: string };
export type TrashData = { employees: TrashItem[]; departments: TrashItem[]; software: TrashItem[]; requests: TrashItem[]; procurements: TrashItem[]; assets: TrashItem[]; accessRequests: TrashItem[]; designRequests: TrashItem[]; ideas: TrashItem[]; budgetProjects: TrashItem[]; expenses: TrashItem[]; budgetLines: TrashItem[]; pmBatches: TrashItem[]; pmSchedules: TrashItem[]; contracts: TrashItem[]; rcaCases: TrashItem[]; priceComparisons: TrashItem[] };

const SECTIONS: { kind: TrashKind; title: string; icon: typeof Users; key: keyof TrashData }[] = [
  { kind: "employee", title: "พนักงาน", icon: Users, key: "employees" },
  { kind: "department", title: "แผนก", icon: Building2, key: "departments" },
  { kind: "software", title: "ซอฟต์แวร์", icon: AppWindow, key: "software" },
  { kind: "request", title: "คำร้องแจ้งปัญหา", icon: Inbox, key: "requests" },
  { kind: "procurement", title: "คำขอเบิกอุปกรณ์", icon: ShoppingCart, key: "procurements" },
  { kind: "asset", title: "อุปกรณ์ (คีย์ผิด/ซ้ำ)", icon: Package, key: "assets" },
  { kind: "access_request", title: "คำขอสิทธิ์ใช้งานระบบ", icon: KeyRound, key: "accessRequests" },
  { kind: "design_request", title: "งานสั่งทำกราฟิก", icon: Palette, key: "designRequests" },
  { kind: "rca_case", title: "เรื่อง RCA/CAPA", icon: SearchCheck, key: "rcaCases" },
  { kind: "price_comparison", title: "ใบเปรียบเทียบราคา", icon: Scale, key: "priceComparisons" },
  { kind: "idea", title: "ไอเดียปรับปรุงพัฒนาระบบ", icon: Lightbulb, key: "ideas" },
  { kind: "budget_project", title: "โครงการงบประมาณ", icon: GanttChartSquare, key: "budgetProjects" },
  { kind: "expense", title: "ค่าใช้จ่าย (งบประมาณ)", icon: Receipt, key: "expenses" },
  { kind: "budget_line", title: "รายการแผนงบ", icon: Table2, key: "budgetLines" },
  { kind: "pm_batch", title: "รอบ PM", icon: ClipboardCheck, key: "pmBatches" },
  { kind: "pm_schedule", title: "แผน PM รายเครื่อง", icon: ClipboardCheck, key: "pmSchedules" },
  { kind: "contract", title: "สัญญาบริการ", icon: FileSignature, key: "contracts" },
];
const SECTION_BY_KIND = new Map(SECTIONS.map((s) => [s.kind, s]));

type TrashRow = TrashItem & { kind: TrashKind };

function fmt(iso: string) {
  return new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
}

export function TrashView({ data, isAdmin }: { data: TrashData; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  // เดิม 7 หมวดเรียงเป็นการ์ดแยกกันตามลำดับคงที่ในโค้ด ยิ่งมีของหลายหมวดยิ่งเลื่อนอ่านยาว และของที่
  // เพิ่งลบจะจมอยู่ท้ายๆ ถ้าหมวดนั้นอยู่ล่างสุด — รวมเป็นตารางเดียวด้วย <DataTable> (DESIGN.md ข้อ 1)
  // ได้ค้นหา + กรองตามประเภท + แบ่งหน้าให้ฟรี ไม่ต้องเลื่อนอ่านทั้งหน้าอีกต่อไป
  // เรียงลบล่าสุดก่อนเป็นค่าเริ่มต้น (กดหัวคอลัมน์ "ลบเมื่อ" สลับได้)
  const rows: TrashRow[] = useMemo(() => {
    const all: TrashRow[] = [];
    for (const s of SECTIONS) for (const it of data[s.key]) all.push({ ...it, kind: s.kind });
    return all.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }, [data]);

  const run = useCallback((fn: () => Promise<{ ok: boolean; error?: string }>, key: string, okMsg: string) => {
    setBusy(key);
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.success(okMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setBusy(null);
    });
  }, [router, start]);

  const searchText = useCallback((r: TrashRow) => `${r.label} ${r.sub}`, []);
  const statusOf = useCallback((r: TrashRow) => r.kind as string, []);
  const statusFilters = useMemo(
    () => SECTIONS.filter((s) => data[s.key].length > 0).map((s) => ({ key: s.kind, label: s.title, count: data[s.key].length })),
    [data]
  );

  const columns: Column<TrashRow>[] = useMemo(() => [
    {
      key: "label", label: "รายการ", fixed: true,
      filterText: (r) => `${r.label} ${r.sub}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-foreground">{r.label}</p>
          {r.sub && <p className="truncate text-xs text-muted-foreground">{r.sub}</p>}
        </div>
      ),
    },
    {
      key: "kind", label: "ประเภท", fixed: true, sortable: true,
      sortValue: (r) => SECTION_BY_KIND.get(r.kind)?.title ?? r.kind,
      filterText: (r) => SECTION_BY_KIND.get(r.kind)?.title ?? r.kind,
      render: (r) => {
        const s = SECTION_BY_KIND.get(r.kind);
        const Icon = s?.icon ?? Package;
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {s?.title ?? r.kind}
          </span>
        );
      },
    },
    {
      key: "deletedAt", label: "ลบเมื่อ", fixed: true, sortable: true,
      sortValue: (r) => r.deletedAt, filterText: (r) => fmt(r.deletedAt),
      render: (r) => <span className="whitespace-nowrap text-xs text-muted-foreground">{fmt(r.deletedAt)}</span>,
    },
    {
      key: "actions", label: "", fixed: true, thClassName: "text-right", className: "text-right",
      render: (r) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending}
            onClick={() => run(() => restoreItem(r.kind, r.id), `r${r.kind}${r.id}`, "กู้คืนแล้ว")}>
            <RotateCcw className="h-3 w-3" /> กู้คืน
          </Button>
          {isAdmin && (
            <Button variant="destructive" size="sm" className="gap-1 text-xs" disabled={pending || busy === `p${r.kind}${r.id}`}
              onClick={async () => {
                const ok = await confirm({ title: "ลบถาวร?", description: `ลบ "${r.label}" ถาวร — กู้คืนไม่ได้อีก`, confirmLabel: "ลบถาวร", tone: "destructive" });
                if (ok) run(() => purgeItem(r.kind, r.id), `p${r.kind}${r.id}`, "ลบถาวรแล้ว");
              }}>
              <Trash2 className="h-3 w-3" /> ลบถาวร
            </Button>
          )}
        </div>
      ),
    },
  ], [pending, busy, isAdmin, confirm, run]);

  return (
    <>
      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => `${r.kind}:${r.id}`}
        searchText={searchText}
        searchPlaceholder="ค้นหารายการที่ถูกลบ..."
        statusOf={statusOf}
        statusFilters={statusFilters}
        emptyText="ถังขยะว่าง — ไม่มีรายการที่ถูกลบ"
        emptyIcon={<Trash2 className="h-8 w-8" />}
        tableId="settings-trash"
      />
      {dialog}
    </>
  );
}
