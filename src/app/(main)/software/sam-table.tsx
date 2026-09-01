"use client";

import { useState, useMemo, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { Search, Trash2, Phone, Building2, Ban, RotateCcw, Users, Monitor } from "lucide-react";
import { SoftwareDashboard } from "./software-dashboard";
import { SoftwareFormDialog, type SoftwareFormInit } from "./software-form-dialog";
import { LicenseKeysDialog, type KeyLite } from "./license-keys-dialog";
import { deleteSoftware, setSoftwareCancelled } from "@/lib/actions/software";
import { SEAT_SOURCE_LABEL, type SeatConsumer } from "@/lib/software/seat-source";

export interface SamLicenseRow {
  id: number;
  assetId: string | null;
  softwareName: string | null;
  licenseType: string | null;
  hasLicenseKey: boolean;
  totalSeats: number | null;
  publisher: string | null;
  version: string | null;
  logoUrl: string | null;
  vendorName: string | null;
  vendorContact: string | null;
  expiryDate: string | null;
  purchaseDate: string | null;
  purchasePrice: number | null;
  pricePerSeat: number | null;
  seatSource: string | null;
  /** ชี้ไปที่ลิขสิทธิ์ "แม่" ถ้าแถวนี้เป็นแผนย่อยของซับสคริปชันเดียวกัน (เช่น M365 Standard ใต้ Basic) */
  parentLicenseId: number | null;
  billingCycle: string | null;
  cancelledAt: string | null;
  notes: string | null;
  departmentId: number | null;
  department: { id: number; name: string } | null;
  usedSeats: number;
  daysToExpiry: number | null;
  daysSincePurchase: number | null;
  seatConsumers: SeatConsumer[];
  keys: KeyLite[];
}

type Computer = { id: number; assetId: string; deviceName: string | null };

function toFormInit(r: SamLicenseRow): SoftwareFormInit {
  return {
    id: r.id, softwareName: r.softwareName, publisher: r.publisher, version: r.version,
    licenseType: r.licenseType, hasLicenseKey: r.hasLicenseKey, totalSeats: r.totalSeats,
    vendorName: r.vendorName, vendorContact: r.vendorContact, departmentId: r.departmentId,
    purchaseDate: r.purchaseDate, expiryDate: r.expiryDate, purchasePrice: r.purchasePrice,
    pricePerSeat: r.pricePerSeat, seatSource: r.seatSource, parentLicenseId: r.parentLicenseId, billingCycle: r.billingCycle,
    notes: r.notes, logoUrl: r.logoUrl,
  };
}

const money = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;

function DeleteSoftwareButton({ id, name }: { id: number; name: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  return (
    <>
      {dialog}
      <Button
        variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending} title="ลบ (ถังขยะ)"
        onClick={async () => {
          if (!(await confirm({ title: `ลบซอฟต์แวร์ "${name ?? ""}"?`, description: "กู้คืนได้จากถังขยะ", tone: "destructive" }))) return;
          start(async () => {
            const r = await deleteSoftware(id);
            if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
          });
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}

function CancelSoftwareButton({ id, cancelled }: { id: number; cancelled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost" size="sm" className={cn("gap-1 text-xs", cancelled ? "text-primary" : "text-muted-foreground hover:text-warm")}
      disabled={pending} title={cancelled ? "เปิดใช้งานอีกครั้ง" : "ยกเลิกการใช้งาน"}
      onClick={() => start(async () => {
        const r = await setSoftwareCancelled(id, !cancelled);
        if (r.ok) { toast.success(cancelled ? "เปิดใช้งานแล้ว" : "ยกเลิกการใช้งานแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      })}
    >
      {cancelled ? <RotateCcw className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
    </Button>
  );
}

/** "expired" เพิ่มมาเพื่อให้การ์ด "หมดอายุแล้ว" กดกรองได้ตรงความหมาย (expiring รวมของที่ยังไม่หมดด้วย) */
export type FilterMode = "all" | "expiring" | "expired" | "over" | "cancelled";

const FILTER_LABEL: Record<FilterMode, string> = {
  all: "ทั้งหมด", expiring: "ใกล้หมดอายุ", expired: "หมดอายุแล้ว", over: "เกินโควต้า", cancelled: "ยกเลิกแล้ว",
};

function SeatBar({ used, total, clickable, onClick }: { used: number; total: number | null; clickable?: boolean; onClick?: () => void }) {
  const inner = (
    <>
      <span className="text-xs tabular-nums text-foreground">{used} / {total ?? "—"}</span>
      {total ? (
        <div className="h-1.5 rounded-full bg-muted">
          <div
            className={cn("h-1.5 rounded-full transition-all", used >= total ? "bg-destructive" : (used / total) * 100 >= 80 ? "bg-warm" : "bg-primary")}
            style={{ width: `${Math.min((used / total) * 100, 100)}%` }}
          />
        </div>
      ) : null}
    </>
  );
  if (clickable && onClick) {
    return (
      <button onClick={onClick} className="flex min-w-[100px] flex-col gap-1 rounded-md text-left transition-colors hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" title="คลิกดูรายชื่อที่ใช้ seat">
        {inner}
        <span className="text-2xs text-primary underline-offset-2 group-hover:underline">ดูรายชื่อ →</span>
      </button>
    );
  }
  return <div className="flex min-w-[100px] flex-col gap-1">{inner}</div>;
}

/** นับถอยหลังวันหมดอายุ — โชว์ "เหลือ X วัน" เสมอ */
function ExpiryCountdown({ days }: { days: number | null }) {
  if (days === null) return <span className="text-muted-foreground text-xs">—</span>;
  if (days < 0) return <Badge className="border-destructive/30 bg-destructive/15 text-destructive text-xs">หมดอายุแล้ว {Math.abs(days)} วัน</Badge>;
  const cls = days <= 30 ? "border-destructive/30 bg-destructive/15 text-destructive"
    : days <= 60 ? "border-warm/30 bg-warm/15 text-warm"
      : days <= 90 ? "border-violet/30 bg-violet/15 text-violet"
        : "border-primary/30 bg-primary/15 text-primary";
  return <Badge className={cn("text-xs", cls)}>เหลือ {days} วัน</Badge>;
}

function StatusBadge({ days, cancelled }: { days: number | null; cancelled: boolean }) {
  if (cancelled) return <Badge className="border-border bg-muted text-muted-foreground text-xs">ยกเลิกแล้ว</Badge>;
  if (days === null) return <Badge className="border-primary/30 bg-primary/15 text-primary text-xs">Active</Badge>;
  if (days < 0) return <Badge className="border-destructive/30 bg-destructive/15 text-destructive text-xs">Expired</Badge>;
  if (days <= 60) return <Badge className="border-warm/30 bg-warm/15 text-warm text-xs">Expiring Soon</Badge>;
  return <Badge className="border-primary/30 bg-primary/15 text-primary text-xs">Active</Badge>;
}

/** "ใช้งานมา X วัน" นับจากวันซื้อครั้งแรก */
function daysSinceLabel(days: number | null): string | null {
  if (days == null) return null;
  if (days < 365) return `ใช้งานมา ${days} วัน`;
  const y = Math.floor(days / 365);
  const rem = days % 365;
  return `ใช้งานมา ${days} วัน (≈ ${y} ปี${rem ? ` ${rem} วัน` : ""})`;
}

export function SamTable({ licenses, departments, computers, licenseTypes }: { licenses: SamLicenseRow[]; departments: { id: number; name: string }[]; computers: Computer[]; licenseTypes: string[] }) {
  const router = useRouter();
  // ตัวเลือก "แผนแม่" สำหรับฟอร์ม — เฉพาะรายการ top-level (ไม่ใช่แผนย่อยของใครอยู่แล้ว)
  const topLevel = useMemo(() => licenses.filter((l) => l.parentLicenseId == null), [licenses]);
  // รายการที่มีแผนย่อยของตัวเองอยู่แล้วเลือกเป็นแม่ไม่ได้ (กันวนเป็นวง/ลึกเกิน 1 ชั้น — ดู
  // validateParentLicense ใน lib/actions/software.ts) และตัวเองก็เลือกตัวเองไม่ได้
  const hasChildren = useMemo(() => new Set(licenses.filter((l) => l.parentLicenseId != null).map((l) => l.parentLicenseId)), [licenses]);
  const parentOptionsFor = (selfId?: number) =>
    selfId != null && hasChildren.has(selfId)
      ? []
      : topLevel.filter((l) => l.id !== selfId && !hasChildren.has(l.id)).map((l) => ({ id: l.id, label: `${l.softwareName ?? "#" + l.id}${l.version ? ` (${l.version})` : ""}` }));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [drill, setDrill] = useState<SamLicenseRow | null>(null);

  const filtered = useMemo(() => {
    let rows = licenses;
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter((l) => l.softwareName?.toLowerCase().includes(q) || l.publisher?.toLowerCase().includes(q) || l.licenseType?.toLowerCase().includes(q));
    }
    if (filter === "cancelled") rows = rows.filter((l) => l.cancelledAt != null);
    // การ์ดด้านบนใช้เกณฑ์ 90 วัน ปุ่มในแถบเครื่องมือใช้ 60 — ยึด 90 ให้ตรงกับตัวเลขที่ผู้ใช้กดมา
    else if (filter === "expiring") rows = rows.filter((l) => l.cancelledAt == null && l.daysToExpiry !== null && l.daysToExpiry >= 0 && l.daysToExpiry <= 90);
    else if (filter === "expired") rows = rows.filter((l) => l.cancelledAt == null && l.daysToExpiry !== null && l.daysToExpiry < 0);
    else if (filter === "over") rows = rows.filter((l) => l.cancelledAt == null && l.totalSeats !== null && l.usedSeats > l.totalSeats);
    return rows;
  }, [licenses, search, filter]);

  /**
   * เรียงให้ "แผนย่อย" ไปต่อท้ายแม่ทันที แล้วติดธง child ไว้ให้ UI ย่อหน้า — ลิขสิทธิ์ที่ซื้อหลายแผน
   * (M365 Basic + Standard) จะได้ดูเป็นรายการเดียวแทนที่จะเหมือนรายการซ้ำสองอัน
   * ถ้าแม่ถูกกรองออกไปแต่ลูกยังอยู่ ลูกจะขึ้นเป็นรายการเดี่ยวตามปกติ ไม่หายไปจากตาราง
   */
  const ordered = useMemo(() => {
    const present = new Set(filtered.map((r) => r.id));
    const out: { row: SamLicenseRow; child: boolean; tier: boolean }[] = [];
    for (const r of filtered) {
      if (r.parentLicenseId != null && present.has(r.parentLicenseId)) continue; // ไปโผล่ใต้แม่แทน
      const kids = filtered.filter((c) => c.parentLicenseId === r.id);
      out.push({ row: r, child: false, tier: kids.length > 0 });
      for (const k of kids) out.push({ row: k, child: true, tier: true });
    }
    return out;
  }, [filtered]);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <h2 className="font-manrope text-base font-semibold">แดชบอร์ดค่าใช้จ่ายซอฟต์แวร์</h2>
        <SoftwareFormDialog departments={departments} licenseTypes={licenseTypes} parentOptions={parentOptionsFor()} />
      </div>

      <SoftwareDashboard licenses={licenses} filter={filter} onFilter={setFilter} />

      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input type="text" placeholder="ค้นหาซอฟต์แวร์..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
        </div>
        <div className="flex gap-1.5">
          {(["all", "expiring", "expired", "over", "cancelled"] as FilterMode[]).map((mode) => (
            <button key={mode} onClick={() => setFilter(mode)} aria-pressed={filter === mode}
              className={cn("rounded-xl border px-3 py-1.5 text-xs font-medium transition-all",
                filter === mode ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
              {FILTER_LABEL[mode]}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <Card className="border border-border bg-card">
        {/* ตาราง (≥lg) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); 9 คอลัมน์รวมปุ่มจัดการหลายปุ่ม
            ต้องการพื้นที่มากกว่าตารางอื่น ๆ */}
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border [&>th]:px-4 [&>th]:py-3 [&>th]:text-left [&>th]:text-xs [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wider [&>th]:text-muted-foreground">
                <th>Software</th><th>Publisher</th><th>Vendor</th><th>Type</th><th>Seats</th><th>ราคา</th><th>วันหมดอายุ</th><th>สถานะ</th><th className="!px-4" />
              </tr>
            </thead>
            <tbody>
              {ordered.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">ไม่พบข้อมูล</td></tr>
              ) : (
                ordered.map(({ row, child, tier }) => {
                  const cancelled = row.cancelledAt != null;
                  const perSeat = row.pricePerSeat ?? (row.purchasePrice != null && row.totalSeats ? row.purchasePrice / row.totalSeats : null);
                  const sinceLbl = daysSinceLabel(row.daysSincePurchase);
                  return (
                    <tr key={row.id}
                      // คลิกแถวไปหน้ารายละเอียด — guard ชุดเดียวกับ DataTable.onRowClick
                      // กันปุ่มคีย์/แก้ไข/ยกเลิก/ลบ กับปุ่ม seat ในแถวเด้งผิดที่
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label,[role=dialog]")) return;
                        router.push(`/software/${row.id}`);
                      }}
                      className={cn("cursor-pointer border-b transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]",
                        // แถวแม่ที่มีแผนย่อยไม่ตีเส้นคั่น ให้ดูติดกันเป็นก้อนเดียวกับลูก
                        tier && !child ? "border-transparent" : "border-border/50", cancelled && "opacity-55")}>
                      <td className={cn("px-4 py-3", child && "pl-10")}>
                        <div className="flex items-center gap-2.5">
                          {child ? (
                            <span className="w-9 shrink-0 text-center text-sm text-muted-foreground" aria-hidden="true">└</span>
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                              {row.logoUrl
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={row.logoUrl} alt="" className="h-full w-full object-contain" />
                                : <span className="text-xs font-semibold text-muted-foreground">{(row.softwareName ?? "?").slice(0, 2).toUpperCase()}</span>}
                            </div>
                          )}
                          <div>
                            {/* ชื่อเป็นลิงก์จริง — คลิกทั้งแถวเป็นทางลัดของเมาส์ ส่วนคีย์บอร์ดต้องมีทางเข้าที่ Tab ถึงได้
                                แถวลูกโชว์ "ชื่อแผน" แทนชื่อซอฟต์แวร์ (ซ้ำกับแม่ที่อยู่บรรทัดบน) */}
                            <Link href={`/software/${row.id}`} className={cn("hover:text-primary hover:underline", child ? "text-sm text-foreground" : "font-medium text-foreground")}>
                              {child ? (row.version ?? row.softwareName ?? "—") : (row.softwareName ?? "—")}
                            </Link>
                            {!child && row.version && <div className="text-xs text-muted-foreground">{tier ? `แผน ${row.version}` : `v${row.version}`}</div>}
                            {sinceLbl && <div className="text-2xs text-muted-foreground">{sinceLbl}</div>}
                          </div>
                        </div>
                      </td>
                      {/* แถวลูกอยู่ในซับสคริปชันเดียวกับแม่ — ผู้ผลิต/ผู้ขาย/ประเภทซ้ำกันทั้งกลุ่ม ไม่พิมพ์ซ้ำ */}
                      <td className="px-4 py-3 text-muted-foreground">{child ? "" : row.publisher ?? "—"}</td>
                      <td className="px-4 py-3">
                        {child ? null : row.vendorName ? (
                          <div>
                            <div className="flex items-center gap-1 text-xs text-foreground"><Building2 className="h-3 w-3 text-muted-foreground" />{row.vendorName}</div>
                            {row.vendorContact && <div className="flex items-center gap-1 text-xs text-muted-foreground"><Phone className="h-2.5 w-2.5" />{row.vendorContact}</div>}
                          </div>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{child ? "" : row.licenseType ?? "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <SeatBar used={row.usedSeats} total={row.totalSeats} clickable={!!row.seatSource} onClick={() => setDrill(row)} />
                          {row.totalSeats !== null && row.usedSeats > row.totalSeats && <span className="text-xs font-semibold text-destructive">เกินโควต้า</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {row.purchasePrice != null ? money(row.purchasePrice) : "—"}
                        {perSeat != null && <div className="text-2xs text-muted-foreground">{money(perSeat)}/seat</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <span className="text-muted-foreground">{formatDate(row.expiryDate)}</span>
                          <ExpiryCountdown days={row.daysToExpiry} />
                        </div>
                      </td>
                      <td className="px-4 py-3"><StatusBadge days={row.daysToExpiry} cancelled={cancelled} /></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <LicenseKeysDialog licenseId={row.id} softwareName={row.softwareName} keys={row.keys} computers={computers} />
                          <SoftwareFormDialog init={toFormInit(row)} departments={departments} licenseTypes={licenseTypes} parentOptions={parentOptionsFor(row.id)} trigger="edit" />
                          <CancelSoftwareButton id={row.id} cancelled={cancelled} />
                          <DeleteSoftwareButton id={row.id} name={row.softwareName} />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* การ์ด (<lg) — ข้อมูลชุดเดียวกับตาราง */}
        <div className="space-y-2 p-3 lg:hidden">
          {ordered.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">ไม่พบข้อมูล</p>
          ) : (
            ordered.map(({ row, child }) => {
              const cancelled = row.cancelledAt != null;
              const perSeat = row.pricePerSeat ?? (row.purchasePrice != null && row.totalSeats ? row.purchasePrice / row.totalSeats : null);
              return (
                // แผนย่อยเยื้องเข้าไปพร้อมเส้นซ้าย ให้เห็นว่าอยู่ใต้ซับสคริปชันของการ์ดบน
                <div key={row.id} className={cn("relative space-y-2 rounded-xl border border-border p-3.5",
                  child && "ml-4 border-l-2 border-l-primary/40", cancelled && "opacity-55")}>
                  {/* ปุ่มโปร่งใสทับทั้งการ์ด = คลิกที่ไหนก็เปิดหน้ารายละเอียด, Tab เข้าถึงได้
                      (แพตเทิร์นเดียวกับ asset-row-view) — ปุ่มจริงในการ์ดต้องมี relative z-10 */}
                  <Link href={`/software/${row.id}`} aria-label={`เปิดรายละเอียด ${row.softwareName ?? "ซอฟต์แวร์"}`}
                    className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45" />
                  <div className="relative flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {child ? (
                        <span className="w-9 shrink-0 text-center text-sm text-muted-foreground" aria-hidden="true">└</span>
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                          {row.logoUrl
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={row.logoUrl} alt="" className="h-full w-full object-contain" />
                            : <span className="text-xs font-semibold text-muted-foreground">{(row.softwareName ?? "?").slice(0, 2).toUpperCase()}</span>}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{child ? `แผน ${row.version ?? row.softwareName ?? "—"}` : row.softwareName ?? "—"}</p>
                        <p className="text-2xs text-muted-foreground">{child ? `${row.usedSeats} seat` : `${row.publisher ?? "—"}${row.version ? ` · แผน ${row.version}` : ""}`}</p>
                      </div>
                    </div>
                    <StatusBadge days={row.daysToExpiry} cancelled={cancelled} />
                  </div>
                  {row.vendorName && (
                    <p className="relative flex items-center gap-1 text-2xs text-muted-foreground"><Building2 className="h-3 w-3" />{row.vendorName}{row.vendorContact ? ` · ${row.vendorContact}` : ""}</p>
                  )}
                  <div className="relative z-10 flex flex-col gap-1">
                    <SeatBar used={row.usedSeats} total={row.totalSeats} clickable={!!row.seatSource} onClick={() => setDrill(row)} />
                    {row.totalSeats !== null && row.usedSeats > row.totalSeats && <span className="text-xs font-semibold text-destructive">เกินโควต้า</span>}
                  </div>
                  <div className="relative flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
                    <span>{row.purchasePrice != null ? money(row.purchasePrice) : "—"}{perSeat != null ? ` · ${money(perSeat)}/seat` : ""}</span>
                    <span className="flex items-center gap-1">{formatDate(row.expiryDate)} <ExpiryCountdown days={row.daysToExpiry} /></span>
                  </div>
                  <div className="relative z-10 flex items-center justify-end gap-1">
                    <LicenseKeysDialog licenseId={row.id} softwareName={row.softwareName} keys={row.keys} computers={computers} />
                    <SoftwareFormDialog init={toFormInit(row)} departments={departments} licenseTypes={licenseTypes} parentOptions={parentOptionsFor(row.id)} trigger="edit" />
                    <CancelSoftwareButton id={row.id} cancelled={cancelled} />
                    <DeleteSoftwareButton id={row.id} name={row.softwareName} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Drill-down: รายชื่อผู้ใช้ seat */}
      <Dialog open={!!drill} onOpenChange={(o) => !o && setDrill(null)}>
        <DialogContent className="max-h-[80dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {drill?.seatConsumers[0]?.kind === "computer" ? <Monitor className="h-4 w-4 text-primary" /> : <Users className="h-4 w-4 text-primary" />}
              {drill?.softwareName} · ใช้ {drill?.usedSeats}/{drill?.totalSeats ?? "—"} seat
            </DialogTitle>
          </DialogHeader>
          {drill && (
            <div className="space-y-1">
              <p className="mb-1.5 text-xs text-muted-foreground">{drill.seatSource ? SEAT_SOURCE_LABEL[drill.seatSource] : ""}</p>
              {drill.seatConsumers.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีใครใช้ seat นี้</p>
              ) : (
                drill.seatConsumers.map((c, i) => (
                  <div key={i} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <span className="text-foreground">{c.label}</span>
                    {c.sub && <span className="text-xs text-muted-foreground">{c.sub}</span>}
                  </div>
                ))
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
