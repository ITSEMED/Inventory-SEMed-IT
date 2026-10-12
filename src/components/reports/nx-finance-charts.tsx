import { formatCurrency } from "@/lib/utils";
import { CHART_SLOT_COUNT, seriesSlots, slotOf, type ChartSlots } from "@/lib/chart-colors";

/**
 * กราฟของรายงานการเงินในธีม nx — วาดด้วย SVG/CSS ล้วน (ไม่โหลด recharts ไม่มี state) ใช้ได้ทั้ง server และ client component
 * สีตามชื่อ (lib/chart-colors.ts — 8 ช่องแรก ที่เหลือรวมเป็น "อื่น ๆ" สีเทา) และทุกชิ้นมีชื่อ + ตัวเลขกำกับ ไม่พึ่งสีอย่างเดียว
 * CSS: components/reports/nx-report-finance.css (.nxfn-ring*, .nxfn-leg*, .nxfn-rank*)
 */
export type FinanceDatum = { name: string; value: number };

const RING = 2 * Math.PI * 80;
const pctText = (v: number, total: number) => (total > 0 ? `${((v / total) * 100).toFixed(1)}%` : "-");

/**
 * วงแหวนสัดส่วน + รายการกำกับ (แทน PieReport เดิม)
 * ชิ้นที่เกิน 8 ช่องสีรวมเป็น "อื่น ๆ" ชิ้นเดียว — วงแหวนที่มีชิ้นเล็กเกิน 8 ชิ้นแยกด้วยตาไม่ออกอยู่แล้ว (รายชื่อครบอยู่ในตารางของหน้า)
 * ส่ง `slots` ชุดเดียวกับกราฟข้าง ๆ เพื่อให้ชื่อเดียวกันได้สีเดียวกัน
 */
export function NxShareRing({ data: all, totalLabel, slots: given, restUnit = "รายการ" }: {
  data: FinanceDatum[]; totalLabel: string; slots?: ChartSlots; restUnit?: string;
}) {
  const slots = given ?? seriesSlots(all.map((d) => d.name));
  const total = all.reduce((s, d) => s + d.value, 0);
  const head = all.slice(0, CHART_SLOT_COUNT);
  const tail = all.slice(CHART_SLOT_COUNT);
  const data: (FinanceDatum & { slot: number })[] = head.map((d) => ({ ...d, slot: slotOf(slots, d.name) }));
  if (tail.length) data.push({ name: `อื่น ๆ (${tail.length.toLocaleString("th-TH")} ${restUnit})`, value: tail.reduce((s, d) => s + d.value, 0), slot: 0 });
  let before = 0;
  return (
    <div className="nxfn-ringrow">
      <div className="nxfn-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx={100} cy={100} r={80} fill="none" strokeWidth={16} style={{ stroke: "rgb(var(--nx-w) / 0.05)" }} />
          {total > 0 && data.map((d) => {
            const len = (d.value / total) * RING;
            // เว้นช่อง 2 หน่วยระหว่างชิ้น (ชิ้นที่เล็กกว่าช่องวาดเต็มความยาวจริง)
            const dash = len > 4 ? len - 2 : len;
            const node = (
              <circle key={d.name} cx={100} cy={100} r={80} fill="none" strokeWidth={16}
                style={{ stroke: `var(--nx-c${d.slot})` }}
                strokeDasharray={`${dash} ${RING - dash}`} strokeDashoffset={-before} transform="rotate(-90 100 100)" />
            );
            before += len;
            return node;
          })}
        </svg>
        <div><b>{formatCurrency(total)}</b><span>{totalLabel}</span></div>
      </div>
      <div className="nxfn-legs">
        {data.map((d) => (
          <div key={d.name} className="nxfn-leg" data-c={d.slot}>
            <i aria-hidden="true" />
            <span>{d.name}</span>
            <b>{formatCurrency(d.value)}</b>
            <em>{pctText(d.value, total)}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

/** แถบจัดอันดับแนวนอน (แทน BarReport เดิม) — ความยาวเทียบกับค่าสูงสุดของชุด */
export function NxRankBars({ data, slots }: { data: FinanceDatum[]; slots?: ChartSlots }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="nxfn-ranks">
      {data.map((d) => (
        <div key={d.name} className="nxfn-rank" data-c={slots ? slotOf(slots, d.name) : undefined}>
          <span>{d.name}</span>
          <span className="t" aria-hidden="true"><i style={{ width: `${(d.value / max) * 100}%` }} /></span>
          <b>{formatCurrency(d.value)}</b>
        </div>
      ))}
    </div>
  );
}
