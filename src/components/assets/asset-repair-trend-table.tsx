import { formatCurrency } from "@/lib/utils";
import type { TrendPoint } from "@/lib/asset-repair-trend";

/**
 * ตาราง 12 เดือนของ "แนวโน้มงานซ่อมและค่าใช้จ่าย" — ใช้แทนกราฟตอนพิมพ์ (`.print-only`) และเป็น
 * มุมมองตัวเลขล้วนสำหรับคนที่อยากอ่านค่าตรงๆ แทนกราฟ (แทน `<ChartDataToggle>` ซึ่งไม่เหมาะกับข้อมูล
 * 2 หน่วยต่างกัน — ดูคอมเมนต์ใน asset-repair-trend-chart.tsx)
 *
 * ไม่ใช่ "use client" — เป็น server component ธรรมดา เรนเดอร์ได้ตรงในหน้าพิมพ์โดยไม่ต้องรอ JS
 */
export function AssetRepairTrendTable({ points }: { points: TrendPoint[] }) {
  const totalCount = points.reduce((s, p) => s + p.count, 0);
  const totalCost = points.reduce((s, p) => s + p.cost, 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">เดือน</th>
            <th className="py-1.5 pr-3 font-medium">จำนวนครั้ง</th>
            <th className="py-1.5 font-medium">ค่าใช้จ่าย</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key} className="border-b border-border/60">
              <td className="py-1 pr-3">{p.label}</td>
              <td className="py-1 pr-3 tabular-nums">{p.count}</td>
              <td className="py-1 tabular-nums">{formatCurrency(p.cost)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="pt-1.5 pr-3">รวม 12 เดือน</td>
            <td className="pt-1.5 pr-3 tabular-nums">{totalCount}</td>
            <td className="pt-1.5 tabular-nums">{formatCurrency(totalCost)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
