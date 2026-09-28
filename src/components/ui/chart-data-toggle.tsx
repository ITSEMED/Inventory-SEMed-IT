"use client";

import { useState, type ReactNode } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * สลับดูกราฟ ↔ ตาราง — ใช้กับกราฟที่ **ตัวเลขมีผลต่อการตัดสินใจ**
 *
 * กราฟวงกลม/แท่งสื่อสัดส่วนด้วยสีและขนาดเป็นหลัก คนตาบอดสีจึงอ่านไม่ออกว่าอันไหนคืออันไหน
 * และคนที่อยากรู้ตัวเลขเป๊ะ ๆ ต้องเอาเมาส์ไปจิ้มทีละชิ้น (บนมือถือทำไม่ได้เลย)
 * ไม่ต้องใส่ทุกกราฟ — เฉพาะตัวที่คนเอาตัวเลขไปใช้ต่อ (DESIGN.md §10)
 */
export function ChartDataToggle({ rows, valueLabel = "จำนวน", fill = false, children }: {
  /** แถวของตาราง — ชื่อ + ตัวเลข (+ สีของชิ้นนั้นถ้ามี ไว้จับคู่กับกราฟ) */
  rows: { name: string; value: number; color?: string }[];
  valueLabel?: string;
  /**
   * true = ให้ตัวกราฟยืดเต็มความสูงที่การ์ดได้รับมา (ใช้กับกราฟที่อยู่ในกริดร่วมกับการ์ดที่สูงกว่า
   * แล้วถูกยืดตาม — ไม่งั้นความสูงส่วนเกินจะไปกองเป็นที่ว่างใต้กราฟ) ตัวกราฟข้างในต้องตั้ง
   * `<ResponsiveContainer height="100%">` คู่กัน และมี min-height ของตัวเองเผื่อกรณีที่กริดไม่ได้ยืด
   */
  fill?: boolean;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const total = rows.reduce((s, r) => s + r.value, 0);

  return (
    // fill: การ์ดเป็น flex column → แถวปุ่มคงความสูงตัวเอง ที่เหลือยกให้กราฟทั้งหมด
    // (`min-h-0` จำเป็นเสมอกับลูก flex ที่ต้องหดได้ ไม่งั้น flex item จะไม่ยอมเล็กกว่าเนื้อหาตัวเอง)
    <div className={cn("space-y-3", fill && "flex h-full min-h-0 flex-col")}>
      <div className="flex shrink-0 justify-end">
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          className="tap-target inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {asTable ? <><BarChart3 className="h-3.5 w-3.5" aria-hidden="true" /> ดูเป็นกราฟ</> : <><Table2 className="h-3.5 w-3.5" aria-hidden="true" /> ดูเป็นตาราง</>}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-2xs uppercase tracking-wider text-muted-foreground">
                <th className="py-1.5 text-left font-medium">รายการ</th>
                <th className="py-1.5 text-right font-medium">{valueLabel}</th>
                <th className="py-1.5 text-right font-medium">สัดส่วน</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-b border-border/50 last:border-0">
                  <td className="py-1.5">
                    <span className="flex items-center gap-2 text-foreground">
                      {r.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.color }} aria-hidden="true" />}
                      <span className="min-w-0 truncate">{r.name}</span>
                    </span>
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums text-foreground">{r.value.toLocaleString()}</td>
                  <td className="py-1.5 text-right tabular-nums text-muted-foreground">
                    {total > 0 ? `${((r.value / total) * 100).toFixed(1)}%` : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border">
                <td className="py-1.5 font-medium text-muted-foreground">รวม</td>
                <td className="py-1.5 text-right font-bold tabular-nums text-foreground">{total.toLocaleString()}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className={cn("min-w-0", fill && "min-h-0 flex-1")}>{children}</div>
      )}
    </div>
  );
}
