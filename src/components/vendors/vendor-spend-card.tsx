import Link from "next/link";
import { Wallet, ArrowUpRight, Info } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { formatCurrency } from "@/lib/utils";

export type VendorSpend = {
  assetCount: number;
  assetTotal: number;
  stockReceiptCount: number;
  stockTotal: number;
  spendByYear: { fiscalYearBE: number; count: number; net: number }[];
};

export type VendorProcurement = {
  id: number; requestNo: string; poNumber: string | null; status: string; orderedAt: string;
};

const PROCUREMENT_STATUS_LABEL: Record<string, string> = {
  requested: "ขอมา", verified: "ตรวจแล้ว", approved: "อนุมัติแล้ว",
  ordered: "สั่งซื้อแล้ว", received: "ของถึงแล้ว", issued: "จ่ายแล้ว",
  rejected: "ไม่อนุมัติ", cancelled: "ยกเลิก", closed: "ปิดงาน",
};

/**
 * ยอดซื้อสะสมจากร้านนี้ — รวมจาก 3 แหล่งที่ระบบเก็บไว้คนละที่แต่หมายถึง "เงินที่จ่ายให้ร้านนี้" เหมือนกัน:
 * Asset.purchasePrice (ซื้อเครื่อง) · StockTransaction receive (ซื้อของเข้าคลัง) · Expense (เบิกจ่ายตามงบ)
 * ไม่รวมยอดทั้งสามเป็นตัวเลขเดียว เพราะบางรายการถูกบันทึกทั้งใน Asset และ Expense = นับซ้ำ
 */
export function VendorSpendCard({ spend, procurements }: { spend: VendorSpend; procurements: VendorProcurement[] }) {
  const hasAny = spend.assetCount > 0 || spend.stockReceiptCount > 0 || spend.spendByYear.length > 0 || procurements.length > 0;
  // มีมากกว่าหนึ่งก้อนพร้อมกัน ต้องกันคนเข้าใจผิดว่าบวกได้ — เหตุผลตัวจริงอยู่ในคอมเมนต์ด้านบน
  // (นับซ้ำถ้ารวม) แต่คอมเมนต์ในโค้ดไม่มีใครเห็นตอนใช้งานจริง ต้องพิมพ์บอกบนจอด้วย
  const multipleSources = [spend.assetCount > 0, spend.stockReceiptCount > 0, spend.spendByYear.length > 0].filter(Boolean).length > 1;

  return (
    <SectionCard
      title="ยอดซื้อ / ประวัติจัดซื้อ"
      icon={<Wallet className="h-4 w-4 text-muted-foreground" />}
      contentClassName="space-y-4"
    >
      {!hasAny && (
        <p className="py-4 text-center text-xs text-muted-foreground">
          ยังไม่มีประวัติซื้อจากร้านนี้
        </p>
      )}

      {multipleSources && (
        <p className="flex items-start gap-1.5 rounded-lg border border-border bg-card/40 px-3 py-2 text-2xs text-muted-foreground">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          ยอดแต่ละก้อนด้านล่างมาจากคนละแหล่งข้อมูล (ซื้อเครื่อง / รับเข้าคลัง / เบิกจ่ายตามงบ) — ไม่รวมกันเป็นยอดเดียว เพราะบางรายการถูกบันทึกซ้ำในสองแหล่ง
        </p>
      )}

      {(spend.assetCount > 0 || spend.stockReceiptCount > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {spend.assetCount > 0 && (
            <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">มูลค่าอุปกรณ์ที่ซื้อ</p>
              <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums text-foreground">{formatCurrency(spend.assetTotal)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{spend.assetCount.toLocaleString("th-TH")} เครื่อง</p>
            </div>
          )}
          {spend.stockReceiptCount > 0 && (
            <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">ของเข้าคลัง (50 ครั้งล่าสุด)</p>
              <p className="mt-0.5 font-manrope text-lg font-bold tabular-nums text-foreground">{formatCurrency(spend.stockTotal)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">รับเข้าทั้งหมด {spend.stockReceiptCount.toLocaleString("th-TH")} ครั้ง</p>
            </div>
          )}
        </div>
      )}

      {spend.spendByYear.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">เบิกจ่ายตามงบ (สุทธิ) ต่อปีงบ</p>
          <div className="space-y-1.5">
            {spend.spendByYear.map((y) => (
              <div key={y.fiscalYearBE} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card/60 px-3 py-2 text-xs">
                <span className="text-muted-foreground">ปีงบ {y.fiscalYearBE}</span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">{y.count} รายการ</span>
                  <span className="font-manrope font-bold tabular-nums text-foreground">{formatCurrency(y.net)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {procurements.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">คำขอจัดซื้อล่าสุด</p>
          <div className="space-y-1.5">
            {procurements.map((p) => (
              <Link
                key={p.id}
                href={`/procurement/${p.requestNo}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card/60 px-3 py-2 text-xs transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="min-w-0">
                  <span className="font-mono text-primary">{p.requestNo}</span>
                  {p.poNumber && <span className="ml-2 truncate text-muted-foreground">PO {p.poNumber}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {PROCUREMENT_STATUS_LABEL[p.status] ?? p.status}
                  <ArrowUpRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
