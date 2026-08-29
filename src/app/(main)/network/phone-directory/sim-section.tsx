"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TriangleAlert, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import { deleteSim } from "@/lib/actions/sim";
import { SimDialog, type SimAssetOption } from "./sim-dialog";
import { SimDetailDrawer } from "./sim-detail-drawer";

export type SimRow = {
  id: number;
  phoneNumber: string;
  imei: string | null;
  carrier: string | null;
  simType: string | null;
  packageName: string | null;
  monthlyPrice: number | null;
  billingCycle: string | null;
  expiryDate: string | null; // yyyy-mm-dd
  companyOwned: boolean;
  status: string;
  notes: string | null;
  holderEmployee: { id: number; fullName: string } | null;
  asset: { id: number; assetId: string; deviceName: string | null; categoryName: string } | null;
};

const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", inactive: "ปิดใช้งาน", lost: "สูญหาย" };
const STATUS_BADGE: Record<string, "active" | "spare" | "lost" | "retired"> = { active: "active", spare: "spare", lost: "lost", inactive: "retired" };

function daysTo(d: string): number {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(d).getTime() - today.getTime()) / 86400000);
}

function fmtExpiry(d: string) {
  return new Date(d).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });
}

export function SimSection({
  sims, expiringCount, assetOptions,
}: {
  sims: SimRow[]; expiringCount: number; assetOptions: SimAssetOption[];
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SimRow | null>(null);
  const [detail, setDetail] = useState<SimRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SimRow | null>(null);
  const [busy, setBusy] = useState(false);

  // router.refresh() (หลังบันทึก/ลบ) ทำให้ sims prop เปลี่ยนก้อนใหม่ทั้งชุด — ถ้า drawer เปิดค้างอยู่ให้
  // สลับไปอ้างอิงแถวใหม่ตาม id เดิม กัน drawer โชว์ข้อมูลเก่าค้างหลังบันทึก
  useEffect(() => {
    if (!detail) return;
    const fresh = sims.find((s) => s.id === detail.id);
    if (fresh) setDetail(fresh);
  }, [sims, detail]);

  const stats = useMemo(() => [
    { label: "ซิมทั้งหมด", value: sims.length, accent: "text-foreground" },
    { label: "ใกล้หมดอายุ (30 วัน)", value: expiringCount, accent: expiringCount > 0 ? "text-warm" : "text-muted-foreground" },
  ], [sims.length, expiringCount]);

  function openCreate() { setEditing(null); setDialogOpen(true); }
  function openEdit(s: SimRow) { setEditing(s); setDialogOpen(true); setDetail(null); }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    const res = await deleteSim(deleteTarget.id);
    setBusy(false);
    if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบซิมแล้ว");
    setDeleteTarget(null);
    setDetail(null);
    router.refresh();
  }

  const searchText = (s: SimRow) => [s.phoneNumber, s.packageName, s.carrier, s.holderEmployee?.fullName, s.asset?.assetId, s.asset?.deviceName, s.imei].filter(Boolean).join(" ");

  const columns: Column<SimRow>[] = useMemo(() => [
    {
      key: "phoneNumber", label: "เบอร์", fixed: true, sortable: true,
      sortValue: (s) => s.phoneNumber, filterText: (s) => s.phoneNumber,
      render: (s) => <span className="font-mono tabular-nums">{s.phoneNumber}</span>,
    },
    {
      key: "type", label: "ประเภท/โปรโมชั่น", filterText: (s) => [s.simType, s.packageName].filter(Boolean).join(" "),
      render: (s) => <span className="text-muted-foreground">{[s.simType, s.packageName].filter(Boolean).join(" · ") || "-"}</span>,
    },
    {
      key: "carrier", label: "ผู้ให้บริการ", defaultHidden: true, sortable: true,
      sortValue: (s) => s.carrier ?? "", filterText: (s) => s.carrier ?? "",
      render: (s) => <span className="text-muted-foreground">{s.carrier ?? "-"}</span>,
    },
    {
      key: "expiryDate", label: "วันหมดอายุ", sortable: true,
      sortValue: (s) => s.expiryDate ?? "", filterText: (s) => (s.expiryDate ? fmtExpiry(s.expiryDate) : ""),
      render: (s) => {
        if (!s.expiryDate) return <span className="text-muted-foreground">-</span>;
        const soon = daysTo(s.expiryDate) <= 30;
        return (
          <span className={cn("flex items-center gap-1 whitespace-nowrap", soon ? "text-warm" : "text-muted-foreground")}>
            {soon && <TriangleAlert className="h-3 w-3" />} {fmtExpiry(s.expiryDate)}
          </span>
        );
      },
    },
    {
      key: "holder", label: "ผู้ถือครอง", sortable: true,
      sortValue: (s) => s.holderEmployee?.fullName ?? "", filterText: (s) => s.holderEmployee?.fullName ?? "",
      render: (s) => <span className="text-muted-foreground">{s.holderEmployee?.fullName ?? "-"}</span>,
    },
    {
      key: "asset", label: "อุปกรณ์", filterText: (s) => `${s.asset?.assetId ?? ""} ${s.asset?.deviceName ?? ""}`,
      render: (s) => s.asset ? (
        <span className="block max-w-[14rem] truncate text-foreground" title={s.asset.assetId}>{s.asset.assetId}{s.asset.deviceName ? ` · ${s.asset.deviceName}` : ""}</span>
      ) : <span className="text-muted-foreground">เบอร์ลอย</span>,
    },
    {
      key: "status", label: "สถานะ", fixed: true, sortable: true,
      sortValue: (s) => s.status, filterText: (s) => STATUS_LABEL[s.status] ?? s.status,
      render: (s) => <Badge variant={STATUS_BADGE[s.status] ?? "retired"}>{STATUS_LABEL[s.status] ?? s.status}</Badge>,
    },
    // คอลัมน์เสริมที่มีข้อมูลอยู่แล้วแต่เดิมไม่เคยแสดงในตารางเลย (2569-08-28) — เปิดดูเองได้ผ่านปุ่ม "คอลัมน์"
    {
      key: "imei", label: "IMEI", defaultHidden: true, filterText: (s) => s.imei ?? "",
      render: (s) => <span className="font-mono text-2xs text-muted-foreground">{s.imei ?? "-"}</span>,
    },
    {
      key: "monthlyPrice", label: "ราคา/รอบบิล", defaultHidden: true, sortable: true,
      sortValue: (s) => s.monthlyPrice ?? 0, filterText: (s) => (s.monthlyPrice != null ? String(s.monthlyPrice) : ""),
      render: (s) => <span className="tabular-nums text-muted-foreground">{s.monthlyPrice != null ? `฿${s.monthlyPrice.toLocaleString("th-TH")}` : "-"}</span>,
    },
    {
      key: "companyOwned", label: "เจ้าของซิม", defaultHidden: true, sortable: true,
      sortValue: (s) => (s.companyOwned ? 1 : 0), filterText: (s) => (s.companyOwned ? "บริษัท" : "ส่วนตัว"),
      render: (s) => <span className="text-muted-foreground">{s.companyOwned ? "บริษัท" : "ส่วนตัว"}</span>,
    },
    {
      key: "notes", label: "หมายเหตุ", defaultHidden: true, filterText: (s) => s.notes ?? "",
      render: (s) => <span className="block max-w-[14rem] truncate text-muted-foreground" title={s.notes ?? ""}>{s.notes || "-"}</span>,
    },
  ], []);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={cn("mt-0.5 font-manrope text-lg font-bold tabular-nums", s.accent)}>{s.value}</p>
          </div>
        ))}
      </div>

      <DataTable
        data={sims}
        columns={columns}
        getRowKey={(s) => s.id}
        searchText={searchText}
        searchPlaceholder="ค้นหาเบอร์ / โปรโมชั่น / ผู้ถือครอง / อุปกรณ์..."
        onRowClick={(s) => setDetail(s)}
        emptyText="ยังไม่มีซิมบันทึกไว้ในระบบ"
        tableId="network-phone-directory-sim"
        toolbar={
          <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> เพิ่มซิม
          </Button>
        }
      />

      <SimDialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) setEditing(null); }} initial={editing} assetOptions={assetOptions} onSaved={() => router.refresh()} />

      {detail && (
        <SimDetailDrawer sim={detail} onClose={() => setDetail(null)} onEdit={() => openEdit(detail)} onDelete={() => setDeleteTarget(detail)} />
      )}

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="ลบซิมนี้?"
        description={deleteTarget ? <>ลบซิม <b className="text-foreground">{deleteTarget.phoneNumber}</b> — กู้คืนไม่ได้</> : null}
        confirmLabel="ลบซิม"
        pending={busy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
