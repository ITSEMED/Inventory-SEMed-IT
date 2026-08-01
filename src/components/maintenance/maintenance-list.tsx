"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { HardHat, CheckCircle2, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { formatDate, formatCurrency } from "@/lib/utils";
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

export function MaintenanceList({ visits, assets, vendors }: { visits: VisitRow[]; assets: AssetOption[]; vendors: VendorOption[] }) {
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
      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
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
            <HardHat className="h-4 w-4 text-amber-500" /> รายการเข้าซ่อมบำรุง ({filtered.length} / {visits.length}) · กำลังดำเนินการ {activeCount}
          </h2>
        </div>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5 text-left">เลขที่</th>
                  <th className="px-4 py-2.5 text-left">อุปกรณ์</th>
                  <th className="px-4 py-2.5 text-left">วันที่</th>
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
                  <tr key={v.id} className="hover:bg-foreground/[0.02]">
                    <td className="px-4 py-2.5">
                      {/* เดิมเปิด dialog popup — หน้าเต็ม /maintenance/[visitNo] มีอยู่แล้วและใช้ body
                          เดียวกับ dialog เก่า (กันพฤติกรรมสองที่เพี้ยน) จึงลิงก์ตรงไปเลยแทน มี URL แชร์ได้ */}
                      <Link href={`/maintenance/${v.visitNo}`} className="font-mono text-xs text-primary hover:underline">{v.visitNo}</Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={`/assets/item/${v.assetId}`} className="text-xs text-foreground hover:text-primary hover:underline">{v.assetId}</Link>
                      <p className="text-xs text-muted-foreground">{v.assetLabel}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDate(v.visitDate)}</td>
                    <td className="px-4 py-2.5"><Badge variant="secondary">{KIND_LABEL[v.kind]}</Badge></td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{v.technicianName ?? v.vendorName ?? "-"}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground" title={v.createdByEmail ?? undefined}>{v.createdByName ?? "-"}</td>
                    <td className="px-4 py-2.5 text-right text-xs tabular-nums">{v.totalCost != null ? formatCurrency(v.totalCost) : "-"}</td>
                    <td className="px-4 py-2.5"><Badge variant={STATUS_BADGE[v.status].variant}>{STATUS_BADGE[v.status].label}</Badge></td>
                    <td className="px-4 py-2.5 text-center">
                      {v.signedAt ? (
                        <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-500" aria-label="เซ็นแล้ว" />
                      ) : (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">ยังไม่เซ็น</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link href={`/maintenance/${v.visitNo}`} aria-label={`เปิดใบงาน ${v.visitNo}`} className="inline-flex text-muted-foreground transition-colors hover:text-primary">
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="px-4 py-8 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
