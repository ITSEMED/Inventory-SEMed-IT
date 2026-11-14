import Link from "@/components/ui/link";
import { Wallet, ArrowUpRight } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, formatDate } from "@/lib/utils";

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
 * ⚠️ ไม่รวมยอดทั้งสามเป็นตัวเลขเดียว เพราะบางรายการถูกบันทึกทั้งใน Asset และ Expense = นับซ้ำ
 *
 * วางเป็นตารางเดียว (แหล่งข้อมูล / จำนวน / ยอด) คอลัมน์ตัวเลขชิดขวา tabular-nums ให้กวาดตาเทียบได้ —
 * เดิมเป็นกล่องลอย 2 ใบ + รายการปีงบอีกชุดที่ตัวเลขวางคนละตำแหน่งกัน (2569-09-23)
 */
export function VendorSpendCard({ spend, procurements }: { spend: VendorSpend; procurements: VendorProcurement[] }) {
  const rows: { key: string; label: string; count: string; amount: number }[] = [];
  if (spend.assetCount > 0) rows.push({ key: "asset", label: "ซื้ออุปกรณ์", count: `${spend.assetCount.toLocaleString("th-TH")} เครื่อง`, amount: spend.assetTotal });
  if (spend.stockReceiptCount > 0) rows.push({ key: "stock", label: "รับของเข้าคลัง (50 ครั้งล่าสุด)", count: `${spend.stockReceiptCount.toLocaleString("th-TH")} ครั้ง`, amount: spend.stockTotal });
  for (const y of spend.spendByYear) {
    rows.push({ key: `fy${y.fiscalYearBE}`, label: `เบิกจ่ายตามงบ ปีงบ ${y.fiscalYearBE}`, count: `${y.count.toLocaleString("th-TH")} รายการ`, amount: y.net });
  }
  const hasAny = rows.length > 0 || procurements.length > 0;

  return (
    <SectionCard
      title="ยอดซื้อ / ประวัติจัดซื้อ"
      icon={<Wallet className="h-4 w-4 text-muted-foreground" />}
      contentClassName="space-y-4"
    >
      {!hasAny && (
        <EmptyState icon={<Wallet className="h-8 w-8" />} title="ยังไม่มีประวัติซื้อจากร้านนี้" description="ยอดจะขึ้นเมื่อมีอุปกรณ์/ของเข้าคลัง/เบิกจ่ายที่ผูกกับร้านนี้" />
      )}

      {rows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <caption className="caption-bottom px-3.5 py-2 text-left text-xs text-muted-foreground">
              แต่ละแถวมาจากคนละแหล่งข้อมูล — ไม่รวมกันเป็นยอดเดียว เพราะบางรายการถูกบันทึกซ้ำในสองแหล่ง
            </caption>
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3.5 py-2 text-left font-medium">แหล่งข้อมูล</th>
                <th scope="col" className="px-3.5 py-2 text-right font-medium">จำนวน</th>
                <th scope="col" className="px-3.5 py-2 text-right font-medium">ยอด (บาท)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="px-3.5 py-2.5 text-foreground">{r.label}</td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-muted-foreground">{r.count}</td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-semibold tabular-nums text-foreground">{formatCurrency(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {procurements.length > 0 && (
        <div>
          {/* ข้อมูลเดิม — ตั้งแต่ 2569-09-23 IT ไม่บันทึก PO/ผู้ขายในคำขอเบิกแล้ว (สั่งซื้ออยู่นอกระบบ) รายการนี้จึงไม่เพิ่มอีก
              ประวัติการซื้อจริงต่อร้านดูที่ยอดรับเข้าคลัง (StockTransaction) ด้านบน */}
          <p className="mb-2 text-xs font-medium text-muted-foreground">คำขอจัดซื้อที่บันทึก PO ไว้ (ข้อมูลเดิม)</p>
          <ul className="space-y-2">
            {procurements.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/procurement/${p.requestNo}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card/60 px-3.5 py-3 text-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <span className="min-w-0">
                    <span className="font-mono text-xs text-primary">{p.requestNo}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.poNumber ? `PO ${p.poNumber} · ` : ""}{formatDate(p.orderedAt)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {PROCUREMENT_STATUS_LABEL[p.status] ?? p.status}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
