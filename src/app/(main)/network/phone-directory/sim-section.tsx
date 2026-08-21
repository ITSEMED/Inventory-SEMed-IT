"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Search, X, Plus, ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
const PAGE_SIZE = 20;

function daysTo(d: string): number {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(d).getTime() - today.getTime()) / 86400000);
}

export function SimSection({
  sims, total, page, q, expiringCount, assetOptions,
}: {
  sims: SimRow[]; total: number; page: number; q: string; expiringCount: number; assetOptions: SimAssetOption[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [, startNav] = useTransition();
  const [search, setSearch] = useState(q);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SimRow | null>(null);
  const [detail, setDetail] = useState<SimRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SimRow | null>(null);
  const [busy, setBusy] = useState(false);

  // เปลี่ยนหน้า/ค้นหาอื่น (เช่นกดปุ่ม pagination) แล้ว sims prop อัปเดต → ให้ drawer ที่เปิดค้างอยู่เห็นข้อมูลใหม่
  useEffect(() => {
    if (!detail) return;
    const fresh = sims.find((s) => s.id === detail.id);
    if (fresh) setDetail(fresh);
  }, [sims, detail]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (search === q) return;
      const sp = new URLSearchParams(params.toString());
      if (search.trim()) sp.set("simQ", search.trim()); else sp.delete("simQ");
      sp.delete("simPage");
      startNav(() => router.replace(`?${sp.toString()}`, { scroll: false }));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function goToPage(p: number) {
    const sp = new URLSearchParams(params.toString());
    sp.set("simPage", String(p));
    startNav(() => router.replace(`?${sp.toString()}`, { scroll: false }));
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const stats = useMemo(() => [
    { label: "ซิมทั้งหมด", value: total, accent: "text-foreground" },
    { label: "ใกล้หมดอายุ (30 วัน)", value: expiringCount, accent: expiringCount > 0 ? "text-warm" : "text-muted-foreground" },
  ], [total, expiringCount]);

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

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1 min-w-[16rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเบอร์ / โปรโมชั่น / ผู้ถือครอง / อุปกรณ์..."
            aria-label="ค้นหาซิม"
            className="pl-9 pr-9"
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p aria-live="polite" className="text-xs text-muted-foreground">{total} รายการ</p>
        <Button type="button" variant="primary" size="sm" className="ml-auto gap-1.5" onClick={openCreate}>
          <Plus className="h-4 w-4" /> เพิ่มซิม
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 font-medium">เบอร์</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">ประเภท/โปรโมชั่น</th>
                  <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">วันหมดอายุ</th>
                  <th scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">ผู้ถือครอง</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">อุปกรณ์</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {sims.map((s) => {
                  const expSoon = s.expiryDate ? daysTo(s.expiryDate) <= 30 : false;
                  return (
                    <tr key={s.id} onClick={() => setDetail(s)} role="button" tabIndex={0}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDetail(s); } }}
                      className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                      <td className="px-4 py-2.5 font-mono tabular-nums">{s.phoneNumber}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {[s.simType, s.packageName].filter(Boolean).join(" · ") || "-"}
                      </td>
                      <td className="hidden px-4 py-2.5 sm:table-cell">
                        {s.expiryDate ? (
                          <span className={cn("flex items-center gap-1", expSoon ? "text-warm" : "text-muted-foreground")}>
                            {expSoon && <TriangleAlert className="h-3 w-3" />}
                            {new Date(s.expiryDate).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric", timeZone: TH_TIME_ZONE })}
                          </span>
                        ) : "-"}
                      </td>
                      <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{s.holderEmployee?.fullName ?? "-"}</td>
                      <td className="max-w-[14rem] px-4 py-2.5">
                        {s.asset ? (
                          <span className="block truncate text-foreground" title={s.asset.assetId}>{s.asset.assetId}{s.asset.deviceName ? ` · ${s.asset.deviceName}` : ""}</span>
                        ) : <span className="text-muted-foreground">เบอร์ลอย</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant={s.status === "active" ? "active" : s.status === "lost" ? "lost" : s.status === "spare" ? "spare" : "retired"}>{STATUS_LABEL[s.status] ?? s.status}</Badge>
                      </td>
                    </tr>
                  );
                })}
                {sims.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {total === 0 ? "ยังไม่มีซิมบันทึกไว้ในระบบ" : "ไม่พบซิมที่ค้นหา — ลองคำอื่น"}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => goToPage(page - 1)} className="gap-1">
            <ChevronLeft className="h-4 w-4" /> ก่อนหน้า
          </Button>
          <span className="text-xs text-muted-foreground">หน้า {page} จาก {totalPages}</span>
          <Button type="button" variant="outline" size="sm" disabled={page >= totalPages} onClick={() => goToPage(page + 1)} className="gap-1">
            ถัดไป <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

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
