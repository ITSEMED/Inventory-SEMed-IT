import { formatCurrency } from "@/lib/utils";

/**
 * กราฟของรายงานการเงินในธีม nx — วาดด้วย SVG/CSS ล้วน (ไม่โหลด recharts ไม่มี state) ใช้ได้ทั้ง server และ client component
 * สีมาจาก token ของธีมทั้งหมด (เฉดของ --nx-w) และทุกชิ้นมีชื่อ + ตัวเลขกำกับ ไม่พึ่งสีอย่างเดียว
 * CSS: components/reports/nx-report-finance.css (.nxfn-ring*, .nxfn-leg*, .nxfn-rank*)
 */
export type FinanceDatum = { name: string; value: number };

const RING = 2 * Math.PI * 80;
/** ความทึบของชิ้นที่ i จาก n ชิ้น — ชิ้นใหญ่สุดเข้มสุด ไล่จางลง */
function shade(i: number, n: number): number {
  if (n <= 1) return 0.85;
  return Math.round((0.9 - (0.76 * i) / (n - 1)) * 100) / 100;
}
const pctText = (v: number, total: number) => (total > 0 ? `${((v / total) * 100).toFixed(1)}%` : "-");

/** วงแหวนสัดส่วน + รายการกำกับครบทุกชิ้น (แทน PieReport เดิม) */
export function NxShareRing({ data, totalLabel }: { data: FinanceDatum[]; totalLabel: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  let before = 0;
  return (
    <div className="nxfn-ringrow">
      <div className="nxfn-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx={100} cy={100} r={80} fill="none" strokeWidth={16} style={{ stroke: "rgb(var(--nx-w) / 0.05)" }} />
          {total > 0 && data.map((d, i) => {
            const len = (d.value / total) * RING;
            // เว้นช่อง 1.5 หน่วยระหว่างชิ้น (ชิ้นที่เล็กกว่าช่องวาดเต็มความยาวจริง)
            const dash = len > 3 ? len - 1.5 : len;
            const node = (
              <circle key={d.name} cx={100} cy={100} r={80} fill="none" strokeWidth={16}
                style={{ stroke: `rgb(var(--nx-w) / ${shade(i, data.length)})` }}
                strokeDasharray={`${dash} ${RING - dash}`} strokeDashoffset={-before} transform="rotate(-90 100 100)" />
            );
            before += len;
            return node;
          })}
        </svg>
        <div><b>{formatCurrency(total)}</b><span>{totalLabel}</span></div>
      </div>
      <div className="nxfn-legs">
        {data.map((d, i) => (
          <div key={d.name} className="nxfn-leg">
            <i style={{ ["--o" as string]: shade(i, data.length) }} aria-hidden="true" />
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
export function NxRankBars({ data }: { data: FinanceDatum[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="nxfn-ranks">
      {data.map((d) => (
        <div key={d.name} className="nxfn-rank">
          <span>{d.name}</span>
          <span className="t" aria-hidden="true"><i style={{ width: `${(d.value / max) * 100}%` }} /></span>
          <b>{formatCurrency(d.value)}</b>
        </div>
      ))}
    </div>
  );
}
