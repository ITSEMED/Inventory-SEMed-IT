"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Boxes, AlertTriangle, Wallet, ArrowUpFromLine, Building2, Users, ClipboardList,
  ChevronDown, Trash2, FileBarChart, FileSpreadsheet, ArrowRight, History,
} from "lucide-react";
import { formatCurrency, formatDate, cn, todayISOInThailand } from "@/lib/utils";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import { deleteStockTransaction } from "@/lib/actions/stock";
import { StockTable, type StockRow } from "./stock-table";
import { RestockBanner, type RestockItem } from "./restock-banner";
import { ReorderTable } from "./reorder-table";
import type { ReorderRow, UnlinkedWaiting } from "@/lib/stock-reorder";

export type StockIssueRow = {
  id: number;
  itemName: string;
  quantity: number;
  unit: string;
  issueType: "customer" | "internal" | null;
  recipient: string;
  createdAssetId: string | null;
  txnDate: string | Date;
};

export type TopIssuedRow = { name: string; qty: number; times: number };

export type StockStats = {
  totalItems: number;
  lowCount: number;
  inventoryValue: number;
  monthIssueCount: number;
  monthCustomer: number;
  monthInternal: number;
  recentIssues: StockIssueRow[];
  /** ค้างเบิก — นับ "รายชิ้น" ในใบขอ ไม่ใช่สถานะใบ จึงเห็นเคสที่จ่ายไปแล้วบางชิ้นด้วย */
  pendingIssueCount: number;    // ของพร้อม รอ IT ไปจ่าย
  awaitingStockCount: number;   // ของหมด ต้องไปสั่งก่อน
  topIssued: TopIssuedRow[];    // เบิกบ่อยเดือนนี้
};

export type StockLists = { all: StatItem[]; low: StatItem[]; value: StatItem[]; issues: StatItem[]; pending: StatItem[] };

type Dept = { id: number; name: string };
type Category = { id: number; code: string; nameTh: string };
type Emp = { id: number; fullName: string; department: string | null };
type SiteOpt = { id: number; code: string; name: string };

function StatCard({ icon: Icon, label, value, sub, tone = "primary" }: {
  icon: typeof Boxes; label: string; value: string; sub?: string;
  tone?: "primary" | "amber" | "emerald" | "violet" | "sky";
}) {
  const tones: Record<string, string> = {
    primary: "border-primary/20 bg-primary/[0.06] text-primary",
    amber: "border-warm/20 bg-warm/[0.06] text-warm",
    emerald: "border-primary/20 bg-primary/[0.06] text-primary",
    violet: "border-violet/20 bg-violet/[0.06] text-violet",
    sky: "border-violet/20 bg-violet/[0.06] text-violet",
  };
  return (
    // มือถือวาง 2 คอลัมน์ → ไอคอนอยู่บนข้อความ (แนวนอนเหลือที่ให้ข้อความแค่ ~75px ที่จอ 360px)
    <div className="surface flex h-full flex-col items-start gap-2 p-3.5 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

/** แถวรายการเบิก — ใช้ทั้งการ์ด "การเบิกจ่ายล่าสุด" (แท็บภาพรวม) และลิสต์ยาวในแท็บ "ประวัติเบิกจ่าย" */
function IssueRow({ r, onDelete }: { r: StockIssueRow; onDelete?: (r: StockIssueRow) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${r.issueType === "customer" ? "border-violet/20 bg-violet/10 text-violet" : "border-primary/20 bg-primary/10 text-primary"}`}>
          {r.issueType === "customer" ? <Building2 className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">
            {r.itemName}
            <span className="ml-1.5 font-normal text-muted-foreground">−{r.quantity} {r.unit}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {r.issueType === "customer" ? "ให้ลูกค้า" : "ใช้ในองค์กร"} · {r.recipient}
            {r.createdAssetId && (
              <Link href={`/assets/item/${r.createdAssetId}`} className="ml-1 font-mono text-primary/80 hover:underline">→ {r.createdAssetId}</Link>
            )}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <span className="text-xs text-muted-foreground">{formatDate(r.txnDate)}</span>
        {onDelete && (
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive"
            aria-label={`ยกเลิกรายการเบิก ${r.itemName}`} title="ยกเลิกรายการเบิก (คืนยอดเข้าสต็อก)"
            onClick={() => onDelete(r)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

/** การ์ดพับเก็บได้ — ใช้ในแท็บภาพรวม (ผู้ใช้ที่เปิดหน้านี้ทั้งวันไม่ต้องเห็นตัวเลขเดิมซ้ำตลอด) */
function CollapsibleCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="surface overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 border-b border-border px-5 py-3 text-left transition-colors hover:bg-foreground/[0.02]">
        <span className="min-w-0">
          <span className="block font-manrope text-sm font-semibold tracking-tight text-foreground">{title}</span>
          {subtitle && <span className="block text-xs tracking-tight text-muted-foreground">{subtitle}</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden="true" />
        <span className="sr-only">{open ? "ซ่อน" : "แสดง"}</span>
      </button>
      {open && children}
    </div>
  );
}

export function StockDashboard({
  stats, lists, rows, restockItems, issueHistory, reorder, initialTab,
  departments, categories, employees, sites, vendorNames = [], brands = [], units = [], locations = [], variantLabels = [],
}: {
  stats: StockStats;
  lists: StockLists;
  rows: StockRow[];
  restockItems: RestockItem[];
  /** แท็บ "ต้องสั่ง" — สรุปยอดสำหรับเขียน PR (คลังต่ำ + คำขอรอของเข้า) */
  reorder: { rows: ReorderRow[]; unlinked: UnlinkedWaiting[] };
  /** เปิดมาที่แท็บไหน — ลิงก์จากหน้าคำขอเบิก (/stock?tab=reorder) พามาที่แท็บต้องสั่งตรง ๆ */
  initialTab?: string;
  /** ประวัติเบิกจ่ายชุดยาว (แท็บ "ประวัติเบิกจ่าย") — คนละชุดกับ stats.recentIssues ที่ตัดไว้ 10 รายการ */
  issueHistory: StockIssueRow[];
  departments: Dept[];
  categories: Category[];
  employees: Emp[];
  sites: SiteOpt[];
  vendorNames?: string[];
  brands?: string[];
  units?: string[];
  locations?: string[];
  variantLabels?: string[];
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [, startTransition] = useTransition();
  const pendingTotal = stats.pendingIssueCount + stats.awaitingStockCount;

  async function onDeleteIssue(r: StockIssueRow) {
    const ok = await confirm({
      title: "ยกเลิกรายการเบิกนี้?",
      description: `จะลบรายการเบิก “${r.itemName}” ${r.quantity} ${r.unit} ออกจากประวัติ และคืนยอด ${r.quantity} ${r.unit} กลับเข้าสต็อก`,
      confirmLabel: "ยกเลิกรายการ",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deleteStockTransaction(r.id);
      if (res.ok) { toast.success("ยกเลิกรายการเบิกแล้ว — คืนยอดเข้าสต็อกเรียบร้อย"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  function exportXlsx() {
    downloadXlsxSingle(`stock-${todayISOInThailand()}.xlsx`, "คลังอุปกรณ์", rows.map((r) => ({
      SKU: r.sku ?? "",
      รายการ: r.name,
      ยี่ห้อ: r.brand ?? "",
      รุ่น: r.model ?? "",
      หมวดหมู่: r.categoryName ?? "",
      คงเหลือ: r.onHand,
      หน่วย: r.unit,
      จุดสั่งซื้อ: r.reorderLevel,
      ที่จัดเก็บ: r.location ?? "",
      "ราคา/หน่วย": r.unitPrice ?? "",
      มูลค่าคงคลัง: r.unitPrice != null ? r.onHand * r.unitPrice : "",
      ร้านที่ซื้อล่าสุด: r.latestVendor ?? "",
    })));
  }

  return (
    <div className="space-y-4">
      {/* KPI 5 ใบ — กริดคงที่ ใบสุดท้ายกินเต็มแถวตอนจอแคบ ไม่ให้เหลือช่องโหว่ท้ายแถวเหมือนเดิม */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatDetailDialog title="รายการทั้งหมดในคลัง" items={lists.all} footerHref="/stock" footerLabel="ไปหน้าคลัง">
          <StatCard icon={Boxes} label="รายการทั้งหมด" value={`${stats.totalItems}`} sub="ในคลัง" />
        </StatDetailDialog>
        <StatDetailDialog title="ใกล้หมด / หมด" items={lists.low} empty="ไม่มีรายการใกล้หมด">
          <StatCard icon={AlertTriangle} label="ใกล้หมด / หมด" value={`${stats.lowCount}`} sub="ต้องสั่งเพิ่ม" tone="amber" />
        </StatDetailDialog>
        <StatDetailDialog title="มูลค่าคงคลัง (เรียงมาก→น้อย)" items={lists.value}>
          <StatCard icon={Wallet} label="มูลค่าคงคลัง" value={formatCurrency(stats.inventoryValue)} tone="emerald" />
        </StatDetailDialog>
        <StatDetailDialog title="การเบิกจ่ายล่าสุด" items={lists.issues}>
          <StatCard icon={ArrowUpFromLine} label="เบิกออกเดือนนี้" value={`${stats.monthIssueCount}`}
            sub={`ในองค์กร ${stats.monthInternal} · ลูกค้า ${stats.monthCustomer}`} tone="violet" />
        </StatDetailDialog>
        <div className="sm:col-span-2 lg:col-span-1">
          <StatDetailDialog title="รายการค้างเบิก (ยังไม่ได้จ่าย)" items={lists.pending}
            footerHref="/procurement" footerLabel="ไปหน้าคำขอเบิก" empty="ไม่มีรายการค้างเบิก">
            <StatCard icon={ClipboardList} label="ค้างเบิก (รายชิ้น)" value={`${pendingTotal}`}
              sub={`พร้อมจ่าย ${stats.pendingIssueCount} · รอของเข้า ${stats.awaitingStockCount}`} tone="sky" />
          </StatDetailDialog>
        </div>
      </div>

      <Tabs defaultValue={initialTab ?? "items"}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="overview">ภาพรวม</TabsTrigger>
          <TabsTrigger value="items">รายการสต็อก</TabsTrigger>
          <TabsTrigger value="history">ประวัติเบิกจ่าย</TabsTrigger>
          <TabsTrigger value="low">
            ต้องสั่ง
            {reorder.rows.length > 0 && (
              <span className="rounded-full bg-warm/20 px-1.5 text-2xs font-semibold tabular-nums text-warm">{reorder.rows.length}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="reports">รายงาน</TabsTrigger>
        </TabsList>

        {/* ── ภาพรวม ─────────────────────────────────────────────── */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <CollapsibleCard title="การเบิกจ่ายล่าสุด" subtitle="10 รายการล่าสุด">
              <div className="divide-y divide-border">
                {stats.recentIssues.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกจ่าย</p>
                ) : (
                  stats.recentIssues.map((r) => <IssueRow key={r.id} r={r} onDelete={onDeleteIssue} />)
                )}
              </div>
            </CollapsibleCard>

            <CollapsibleCard title="เบิกบ่อยเดือนนี้" subtitle="5 รายการที่ถูกเบิกมากที่สุด">
              <div className="divide-y divide-border">
                {stats.topIssued.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกจ่ายเดือนนี้</p>
                ) : (
                  stats.topIssued.map((r, i) => (
                    <div key={r.name} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-violet/20 bg-violet/10 text-2xs font-bold text-violet">
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">{r.name}</p>
                          <p className="truncate text-xs text-muted-foreground">เบิก {r.times} ครั้ง</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-manrope text-sm font-bold tabular-nums text-foreground">{r.qty}</span>
                    </div>
                  ))
                )}
              </div>
            </CollapsibleCard>
          </div>

          <RestockBanner items={restockItems} vendorNames={vendorNames} />
        </TabsContent>

        {/* ── รายการสต็อก (ค่าตั้งต้น) ───────────────────────────── */}
        <TabsContent value="items">
          <StockTable data={rows} departments={departments} categories={categories} employees={employees}
            sites={sites} vendorNames={vendorNames} brands={brands} units={units} locations={locations} variantLabels={variantLabels} />
        </TabsContent>

        {/* ── ประวัติเบิกจ่าย ────────────────────────────────────── */}
        <TabsContent value="history">
          <div className="surface overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
              <div className="min-w-0">
                <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">ประวัติการเบิกจ่าย</p>
                <p className="text-xs tracking-tight text-muted-foreground">{issueHistory.length} รายการล่าสุด</p>
              </div>
              <Link href="/movements" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">
                ดูทั้งหมด <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <div className="divide-y divide-border">
              {issueHistory.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกจ่าย</p>
              ) : (
                issueHistory.map((r) => <IssueRow key={r.id} r={r} onDelete={onDeleteIssue} />)
              )}
            </div>
          </div>
        </TabsContent>

        {/* ── ต้องสั่ง (เดิม "ของใกล้หมด") — รวมคำขอที่รอของเข้าด้วย ใช้เขียน PR ส่งฝ่ายจัดซื้อ ── */}
        <TabsContent value="low">
          <ReorderTable rows={reorder.rows} unlinked={reorder.unlinked} vendorNames={vendorNames} />
        </TabsContent>

        {/* ── รายงาน ─────────────────────────────────────────────── */}
        <TabsContent value="reports">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Link href="/stock/report" className="surface group flex flex-col gap-2 p-5 transition-colors hover:border-primary/40">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.06] text-primary">
                <FileBarChart className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-manrope text-sm font-semibold text-foreground">รายงานคลัง (PDF)</span>
              <span className="text-xs text-muted-foreground">สรุปคงเหลือ มูลค่า และการเคลื่อนไหวตามช่วงเวลา พร้อมพิมพ์</span>
            </Link>
            <Link href="/stock/report/by-department" className="surface group flex flex-col gap-2 p-5 transition-colors hover:border-primary/40">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet/20 bg-violet/[0.06] text-violet">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-manrope text-sm font-semibold text-foreground">เบิกรายแผนก / รายคน</span>
              <span className="text-xs text-muted-foreground">ดูว่าแผนกไหน ใครเบิกอะไรไปเท่าไหร่ในช่วงที่เลือก</span>
            </Link>
            <Card className="flex flex-col items-start gap-2 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.06] text-primary">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-manrope text-sm font-semibold text-foreground">ส่งออก Excel</span>
              <span className="text-xs text-muted-foreground">รายการทั้งหมดในคลัง {rows.length} รายการ พร้อมคงเหลือ/ราคา/มูลค่า</span>
              <Button variant="outline" size="sm" className="mt-1 gap-1.5 text-xs" onClick={exportXlsx}>
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> ดาวน์โหลด .xlsx
              </Button>
            </Card>
            <Link href="/movements" className="surface group flex flex-col gap-2 p-5 transition-colors hover:border-primary/40 md:col-span-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet/20 bg-violet/[0.06] text-violet">
                <History className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-manrope text-sm font-semibold text-foreground">ประวัติการเคลื่อนไหวทั้งระบบ</span>
              <span className="text-xs text-muted-foreground">ทั้งอุปกรณ์และคลังวัสดุ ค้นหา/กรองได้เต็มรูปแบบ</span>
            </Link>
          </div>
        </TabsContent>
      </Tabs>

      {confirmDialog}
    </div>
  );
}
