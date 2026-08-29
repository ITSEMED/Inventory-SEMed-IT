"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HardHat, CheckCircle2, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { deleteMaintenanceVisit } from "@/lib/actions/maintenance-visits";
import { formatDate, formatCurrency } from "@/lib/utils";
import { timeAgo } from "@/lib/utils/time-ago";
import { CreateVisitDialog, type AssetOption, type VendorOption } from "./create-visit-dialog";
import type { VisitDetailFull } from "./visit-detail-dialog";

export type VisitRow = VisitDetailFull & {
  categoryNameTh: string;
  totalCost: number | null;
};

const STATUS_BADGE: Record<string, { label: string; variant: "spare" | "active" | "retired" }> = {
  open: { label: "กำลังดำเนินการ", variant: "spare" },
  completed: { label: "เสร็จสิ้น", variant: "active" },
  cancelled: { label: "ยกเลิก", variant: "retired" },
};
const KIND_LABEL: Record<string, string> = { corrective: "ซ่อมเสีย", preventive: "บำรุงรักษา" };

// วันของรอบล่าสุด ไม่ใช่ visitDate ของหัวใบ (นั่นคือวันของรอบแรกเสมอ — ดูคอมเมนต์ใน schema)
const lastRoundDate = (v: VisitRow) => v.rounds[v.rounds.length - 1]?.visitDate ?? v.visitDate;

export function MaintenanceList({ visits, assets, vendors }: { visits: VisitRow[]; assets: AssetOption[]; vendors: VendorOption[] }) {
  const router = useRouter();
  const [pendingDelete, setPendingDelete] = useState<VisitRow | null>(null);
  const [deleting, startDelete] = useTransition();
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visits.filter((v) => {
      if (status && v.status !== status) return false;
      if (kind && v.kind !== kind) return false;
      if (from && v.visitDate.slice(0, 10) < from) return false;
      if (to && v.visitDate.slice(0, 10) > to) return false;
      if (q && !(v.assetId.toLowerCase().includes(q) || v.assetLabel.toLowerCase().includes(q) || v.visitNo.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [visits, status, kind, from, to, search]);

  const activeCount = visits.filter((v) => v.status === "open").length;

  function confirmDelete() {
    const target = pendingDelete;
    if (!target) return;
    startDelete(async () => {
      const res = await deleteMaintenanceVisit(target.id);
      if (res.success) {
        toast.success(`ลบใบงาน ${target.visitNo} แล้ว — กู้คืนได้จากถังขยะ`);
        setPendingDelete(null);
        router.refresh();
      } else {
        toast.error(res.error ?? "ลบไม่สำเร็จ");
      }
    });
  }

  return (
    <div className="flex-1 space-y-6 p-4 sm:p-6">
      {/* Hero banner */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.12] via-card to-card p-4 sm:p-5">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/15 blur-3xl animate-float-orb" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <HardHat className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-manrope text-lg font-bold tracking-tight text-foreground">ช่างเข้าซ่อมบำรุง (on-site)</h1>
              <p className="text-xs text-muted-foreground">บันทึกการเข้างานหน้างาน · เก็บลายเซ็นช่าง/ร้าน · แยกค่าอะไหล่+ค่าแรง</p>
            </div>
          </div>
          <CreateVisitDialog assets={assets} vendors={vendors} />
        </div>
      </div>

      {/* Filters */}
      <Card className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
        <Field label="ค้นหาอุปกรณ์">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Asset ID, ชื่อเครื่อง, เลขที่..." />
        </Field>
        <Field label="สถานะ">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">ทั้งหมด</option>
            <option value="open">กำลังดำเนินการ</option>
            <option value="completed">เสร็จสิ้น</option>
            <option value="cancelled">ยกเลิก</option>
          </Select>
        </Field>
        <Field label="ประเภทงาน">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">ทั้งหมด</option>
            <option value="corrective">ซ่อมเสีย</option>
            <option value="preventive">บำรุงรักษา</option>
          </Select>
        </Field>
        <Field label="ตั้งแต่วันที่"><DatePicker value={from} onChange={setFrom} max={to || undefined} /></Field>
        <Field label="ถึงวันที่"><DatePicker value={to} onChange={setTo} min={from || undefined} /></Field>
      </Card>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
            <HardHat className="h-4 w-4 text-warm" /> รายการเข้าซ่อมบำรุง ({filtered.length} / {visits.length}) · กำลังดำเนินการ {activeCount}
          </h2>
        </div>
        <Card className="hidden overflow-hidden md:block">
          <div className="overflow-x-auto">
            {/* w-full เฉย ๆ ทำให้ตาราง 7 คอลัมน์ถูกบีบจนเลขใบงานตัดเป็น 3 บรรทัดบนมือถือ
                ใส่ min-w ให้คอลัมน์ได้ความกว้างพออ่าน แล้วเลื่อนแนวนอนแทน (แพตเทิร์นเดียวกับปฏิทิน)
                — จอ <md สลับไปการ์ดข้างล่างแทน (Group B) */}
            <table className="w-full min-w-[880px] text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5 text-left">เลขที่</th>
                  <th className="px-4 py-2.5 text-left">อุปกรณ์</th>
                  <th className="px-4 py-2.5 text-left">วันที่ / เวลานัด</th>
                  <th className="px-4 py-2.5 text-left">ผ่านมา</th>
                  <th className="px-4 py-2.5 text-left">ประเภท</th>
                  <th className="px-4 py-2.5 text-left">ช่าง/ร้าน</th>
                  <th className="px-4 py-2.5 text-left">ผู้บันทึก</th>
                  <th className="px-4 py-2.5 text-right">ยอดรวม</th>
                  <th className="px-4 py-2.5 text-left">สถานะ</th>
                  <th className="px-4 py-2.5 text-center">เซ็นแล้ว?</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((v) => (
                  <tr
                    key={v.id}
                    className="cursor-pointer hover:bg-foreground/[0.02]"
                    /* ทั้งแถวคลิกได้ — แต่ยังคงลิงก์ในเซลล์แรกไว้เป็นทางเข้าของคีย์บอร์ด
                       (ไม่ใส่ role="button" ทับ <tr> เพราะจะพัง semantics ของตาราง) */
                    onClick={() => router.push(`/maintenance/${v.visitNo}`)}
                  >
                    <td className="px-4 py-2.5">
                      {/* เดิมเปิด dialog popup — หน้าเต็ม /maintenance/[visitNo] มีอยู่แล้วและใช้ body
                          เดียวกับ dialog เก่า (กันพฤติกรรมสองที่เพี้ยน) จึงลิงก์ตรงไปเลยแทน มี URL แชร์ได้ */}
                      <Link href={`/maintenance/${v.visitNo}`} className="font-mono text-xs text-primary hover:underline">{v.visitNo}</Link>
                    </td>
                    <td className="px-4 py-2.5">
                      {/* ลิงก์นี้ไปคนละที่กับทั้งแถว จึงต้องกันไม่ให้ click ทะลุขึ้นไป */}
                      <Link href={`/assets/item/${v.assetId}`} onClick={(e) => e.stopPropagation()} className="text-xs text-foreground hover:text-primary hover:underline">{v.assetId}</Link>
                      <p className="text-xs text-muted-foreground">{v.assetLabel}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {formatDate(v.visitDate)}
                      {v.rounds[0]?.scheduledTime && <span className="tabular-nums text-foreground"> · {v.rounds[0].scheduledTime}</span>}
                      {/* งานที่ช่างมาหลายรอบต้องเห็นจากหน้ารายการ ไม่ใช่ต้องเปิดใบถึงจะรู้ */}
                      {v.rounds.length > 1 && <p className="text-2xs text-muted-foreground">ช่างเข้า {v.rounds.length} รอบ</p>}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{timeAgo(lastRoundDate(v)) ?? "-"}</td>
                    <td className="px-4 py-2.5"><Badge variant="secondary">{KIND_LABEL[v.kind]}</Badge></td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{v.technicianName ?? v.vendorName ?? "-"}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground" title={v.createdByEmail ?? undefined}>{v.createdByName ?? "-"}</td>
                    <td className="px-4 py-2.5 text-right text-xs tabular-nums">{v.totalCost != null ? formatCurrency(v.totalCost) : "-"}</td>
                    <td className="px-4 py-2.5"><Badge variant={STATUS_BADGE[v.status].variant}>{STATUS_BADGE[v.status].label}</Badge></td>
                    <td className="px-4 py-2.5 text-center">
                      {/* นับจากรอบ ไม่ใช่ฟิลด์ signedAt เดิมที่เลิกใช้แล้ว (ใบที่เซ็นผ่านรอบจะขึ้นว่ายังไม่เซ็นตลอดไป) */}
                      {(() => {
                        const signed = v.rounds.filter((r) => r.signedAt).length;
                        if (signed === 0) return <span className="rounded-full bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">ยังไม่เซ็น</span>;
                        return (
                          <span className="inline-flex items-center gap-1 text-xs text-primary">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span className="tabular-nums">{signed}/{v.rounds.length}</span>
                            <span className="sr-only">เซ็นแล้ว {signed} จาก {v.rounds.length} รอบ</span>
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:h-8 sm:w-8"
                        aria-label={`ลบใบงาน ${v.visitNo}`}
                        onClick={(e) => { e.stopPropagation(); setPendingDelete(v); }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={11} className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
        <div className="space-y-2 md:hidden">
          {filtered.length === 0 ? (
            <Card className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการ</Card>
          ) : (
            filtered.map((v) => {
              const signed = v.rounds.filter((r) => r.signedAt).length;
              return (
                <Card
                  key={v.id}
                  className="cursor-pointer space-y-2 p-3.5 active:bg-foreground/[0.02]"
                  onClick={() => router.push(`/maintenance/${v.visitNo}`)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/maintenance/${v.visitNo}`} onClick={(e) => e.stopPropagation()} className="font-mono text-xs text-primary hover:underline">{v.visitNo}</Link>
                      <p className="mt-0.5 text-sm font-medium text-foreground">
                        <Link href={`/assets/item/${v.assetId}`} onClick={(e) => e.stopPropagation()} className="hover:text-primary hover:underline">{v.assetId}</Link>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{v.assetLabel}</p>
                    </div>
                    <Badge variant={STATUS_BADGE[v.status].variant}>{STATUS_BADGE[v.status].label}</Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="secondary">{KIND_LABEL[v.kind]}</Badge>
                    <span>{formatDate(v.visitDate)}</span>
                    {v.rounds[0]?.scheduledTime && <span className="tabular-nums text-foreground">{v.rounds[0].scheduledTime}</span>}
                    {v.rounds.length > 1 && <span className="text-2xs text-muted-foreground">ช่างเข้า {v.rounds.length} รอบ</span>}
                    {timeAgo(lastRoundDate(v)) && <span className="text-2xs text-muted-foreground">· {timeAgo(lastRoundDate(v))}</span>}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">{v.technicianName ?? v.vendorName ?? "-"}</span>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">{v.totalCost != null ? formatCurrency(v.totalCost) : "-"}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {signed === 0 ? (
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">ยังไม่เซ็น</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-primary">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span className="tabular-nums">เซ็นแล้ว {signed}/{v.rounds.length}</span>
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`ลบใบงาน ${v.visitNo}`}
                      onClick={(e) => { e.stopPropagation(); setPendingDelete(v); }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete != null}
        onOpenChange={(v) => { if (!v) setPendingDelete(null); }}
        title="ลบใบงานนี้?"
        description={pendingDelete ? (
          <>
            ใบงาน <span className="font-mono font-semibold text-foreground">{pendingDelete.visitNo}</span> ของ{" "}
            <span className="font-semibold text-foreground">{pendingDelete.assetId}</span> จะถูกย้ายไปถังขยะ
            พร้อมค่าอะไหล่/ค่าแรงและลายเซ็นที่บันทึกไว้ — กู้คืนได้ที่ หน้าตั้งค่า → ถังขยะ
          </>
        ) : ""}
        confirmLabel="ลบใบงาน"
        pending={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
