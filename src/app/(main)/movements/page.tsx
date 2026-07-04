import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { ArrowRightLeft, Boxes } from "lucide-react";

export const dynamic = "force-dynamic";

const ASSET_LABEL: Record<string, string> = {
  receive: "รับเข้าคลัง", assign: "เบิก", return: "คืน", repair_out: "ส่งซ่อม",
  repair_in: "รับกลับจากซ่อม", retire: "จำหน่าย", transfer: "โอนย้าย", lost: "สูญหาย",
};
const STOCK_LABEL: Record<string, string> = {
  receive: "รับเข้า", issue: "เบิก", return: "คืน", adjust: "ปรับยอด",
};

type Entry = {
  key: string;
  date: Date;
  kind: "asset" | "stock";
  type: string;
  title: string;
  href: string;
  detail: string;
  documentNo: string | null;
  who: string | null;
};

export default async function MovementsPage() {
  const [assetMoves, stockTxns] = await Promise.all([
    prisma.assetMovement.findMany({
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        toEmployee: { select: { fullName: true } },
        fromEmployee: { select: { fullName: true } },
        toDepartment: { select: { name: true } },
      },
      orderBy: [{ movementDate: "desc" }, { id: "desc" }],
      take: 150,
    }),
    prisma.stockTransaction.findMany({
      include: {
        stockItem: { select: { id: true, name: true, unit: true } },
        employee: { select: { fullName: true } },
        department: { select: { name: true } },
      },
      orderBy: [{ txnDate: "desc" }, { id: "desc" }],
      take: 150,
    }),
  ]);

  const entries: Entry[] = [
    ...assetMoves.map((m): Entry => ({
      key: `a${m.id}`,
      date: m.movementDate,
      kind: "asset",
      type: m.movementType,
      title: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? ""}`,
      href: `/assets/item/${m.asset.assetId}`,
      detail: [
        m.movementType === "assign" && m.toEmployee ? `→ ${m.toEmployee.fullName}` : "",
        m.movementType === "return" && m.fromEmployee ? `คืนจาก ${m.fromEmployee.fullName}` : "",
        m.toDepartment?.name ?? "",
      ].filter(Boolean).join(" · "),
      documentNo: m.documentNo,
      who: m.performedByEmail,
    })),
    ...stockTxns.map((t): Entry => ({
      key: `s${t.id}`,
      date: t.txnDate,
      kind: "stock",
      type: t.txnType,
      title: `${t.stockItem.name} · ${t.quantity} ${t.stockItem.unit}`,
      href: `/stock/${t.stockItem.id}`,
      detail: [t.employee?.fullName ?? "", t.department?.name ?? ""].filter(Boolean).join(" · "),
      documentNo: t.documentNo,
      who: t.performedByEmail,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติเบิก-จ่าย" subtitle={`รวมทั้งอุปกรณ์รายชิ้นและสต๊อกสิ้นเปลือง · ${entries.length} รายการล่าสุด`} />
      <div className="flex-1 p-6">
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-foreground/[0.03] text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5 text-left">วันที่</th>
                <th className="px-4 py-2.5 text-left">ประเภท</th>
                <th className="px-4 py-2.5 text-left">รายการ</th>
                <th className="px-4 py-2.5 text-left">รายละเอียด</th>
                <th className="px-4 py-2.5 text-left">เอกสาร</th>
                <th className="px-4 py-2.5 text-left">ผู้ทำรายการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {entries.map((e) => (
                <tr key={e.key} className="hover:bg-foreground/[0.02]">
                  <td className="px-4 py-2.5 text-[11px] text-muted-foreground whitespace-nowrap">{formatDate(e.date)}</td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                      {e.kind === "asset" ? <ArrowRightLeft className="h-3.5 w-3.5 text-primary" /> : <Boxes className="h-3.5 w-3.5 text-primary" />}
                      {e.kind === "asset" ? ASSET_LABEL[e.type] ?? e.type : STOCK_LABEL[e.type] ?? e.type}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <Link href={e.href} className="text-xs text-foreground hover:text-primary hover:underline">{e.title}</Link>
                  </td>
                  <td className="px-4 py-2.5 text-[11px] text-muted-foreground">{e.detail || "-"}</td>
                  <td className="px-4 py-2.5">{e.documentNo ? <Badge variant="secondary">{e.documentNo}</Badge> : <span className="text-[11px] text-muted-foreground">-</span>}</td>
                  <td className="px-4 py-2.5 text-[10px] text-muted-foreground">{e.who ?? "-"}</td>
                </tr>
              ))}
              {entries.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-muted-foreground">ยังไม่มีประวัติ</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
