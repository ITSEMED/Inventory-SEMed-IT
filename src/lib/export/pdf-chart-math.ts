/**
 * คณิตศาสตร์ล้วนของกราฟใน PDF (pdf-charts.tsx) — แยกออกมาจาก JSX เพื่อเทสได้โดยไม่ต้องเรนเดอร์ react-pdf
 * (แบบเดียวกับ pm-label-layout.ts ที่แยก layout ออกจาก PmLabelDoc)
 */

export type NamedValue = { name: string; count: number };

/**
 * รวมรายการเกิน topN เป็น "อื่น ๆ" — ใช้กับ Donut/RankedBars ที่มีหลายสิบรายการ
 * ไม่รวมถ้าจำนวนรายการ <= topN อยู่แล้ว (กัน "อื่น ๆ" โผล่ทั้งที่ไม่มีอะไรถูกรวบ)
 */
export function topNWithOther(items: NamedValue[], topN: number, otherLabel = "อื่น ๆ"): NamedValue[] {
  if (items.length <= topN) return items;
  const head = items.slice(0, topN);
  const restSum = items.slice(topN).reduce((sum, i) => sum + i.count, 0);
  return restSum > 0 ? [...head, { name: otherLabel, count: restSum }] : head;
}

/** ร้อยละของค่าต่อผลรวม — ปัดเป็นจำนวนเต็ม ผลรวม 0 คืน 0 ทุกตัว (กันหารด้วยศูนย์) */
export function percentOf(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

export type DonutSegment = { name: string; count: number; pct: number; startAngle: number; endAngle: number; path: string };

/**
 * มุมเริ่มที่ 12 นาฬิกา (-90°) ไล่ตามเข็มนาฬิกา ตามสัดส่วนค่าแต่ละรายการ
 * คืน path เป็น SVG arc (โดนัท มี innerR) พร้อมใช้กับ <Path> ของ react-pdf ตรง ๆ
 */
export function computeDonutSegments(items: NamedValue[], cx: number, cy: number, rOuter: number, rInner: number): DonutSegment[] {
  const total = items.reduce((s, i) => s + i.count, 0);
  if (total <= 0) return [];
  let angle = -Math.PI / 2;
  const segments: DonutSegment[] = [];
  for (const item of items) {
    if (item.count <= 0) continue;
    const sweep = (item.count / total) * Math.PI * 2;
    const startAngle = angle;
    // เว้นช่องว่างเล็กน้อยระหว่างชิ้น (99.4% ของ sweep) ให้แยกชิ้นออกจากกันด้วยสายตา ไม่ต้องพึ่ง stroke
    const endAngle = angle + sweep * 0.994;
    segments.push({
      name: item.name,
      count: item.count,
      pct: percentOf(item.count, total),
      startAngle,
      endAngle,
      path: donutArcPath(cx, cy, rOuter, rInner, startAngle, endAngle),
    });
    angle += sweep;
  }
  return segments;
}

function polar(cx: number, cy: number, r: number, angle: number) {
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

/** path ของชิ้นโดนัทหนึ่งชิ้น (วงแหวน ไม่ใช่พาย) — ใช้ two-arc technique ผ่านจุด 4 มุม */
export function donutArcPath(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number): string {
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  const p1 = polar(cx, cy, rOuter, startAngle);
  const p2 = polar(cx, cy, rOuter, endAngle);
  const p3 = polar(cx, cy, rInner, endAngle);
  const p4 = polar(cx, cy, rInner, startAngle);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    "Z",
  ].join(" ");
}

/**
 * ค่าขีดแกนกลม ๆ สำหรับ ColumnChart/Gauge — เช่น max จริง 87 → ขีดที่ 0/25/50/75/100
 * step ปัดขึ้นเป็น 1/2/5×10^n ตัวใดตัวหนึ่ง (นับเป็น "nice number" มาตรฐาน)
 */
export function niceTicks(max: number, tickCount = 4): number[] {
  if (max <= 0) return [0];
  const rawStep = max / tickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

/** สเกลค่า → ตำแหน่งพิกเซลในความสูง/กว้างที่กำหนด (เชิงเส้น 0..domainMax → 0..rangeMax) */
export function scaleLinear(value: number, domainMax: number, rangeMax: number): number {
  if (domainMax <= 0) return 0;
  return Math.max(0, Math.min(rangeMax, (value / domainMax) * rangeMax));
}
