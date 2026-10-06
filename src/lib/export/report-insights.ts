/**
 * กฎ "แปลตัวเลขเป็นภาษาคน" ที่ใช้ร่วมกันระหว่างหน้าเว็บกับ PDF — pure function ล้วน ไม่มี Prisma/IO
 * (รูปแบบเดียวกับ src/lib/utils/mttr.ts) เทสได้โดยไม่ต้องเรนเดอร์ทั้งหน้า
 *
 * ที่มา: เดิมกฎพวกนี้เขียนอยู่ตรง ๆ ใน JSX ของแต่ละหน้า (เช่น mttr/page.tsx) ทำให้ PDF ที่สร้างจาก
 * spec แยกต่างหากไม่เห็นข้อสังเกตเดียวกันเลย — ย้ายมาไว้ที่นี่แล้วให้ทั้งสองฝั่งเรียกใช้ร่วมกัน
 * เพื่อไม่ให้เว็บกับ PDF บอกคนละเรื่อง
 */

export type Tone = "ok" | "warn" | "critical";
export type Insight = { tone: Tone; text: string };

/**
 * ค่าเฉลี่ย (mean) สูงกว่าค่ากลาง (median) เกินเท่าตัว = มีเคสไม่กี่เคสค้างนานผิดปกติกำลังลากตัวเลขรวม
 * ไม่ใช่ว่าทั้งระบบช้า — ใช้ได้กับตัวเลขที่มีหางยาวได้ทุกชนิด (MTTR, ค่าซ่อม, ระยะเวลารออนุมัติ ฯลฯ)
 * ย้ายมาจาก mttr/page.tsx (เดิมเขียนเฉพาะหน้านั้น เว็บเห็นแต่ PDF ไม่เห็น)
 */
export function meanMedianSkewInsight(mean: number | null, median: number | null, opts?: { unit?: string; subject?: string }): Insight[] {
  if (mean == null || median == null || median <= 0) return [];
  if (mean <= median * 2) return [];
  const unit = opts?.unit ?? "วัน";
  const subject = opts?.subject ?? "ค่าเฉลี่ย";
  return [{
    tone: "warn",
    text: `${subject}สูงกว่าค่ากลางเกินเท่าตัว (เฉลี่ย ${mean.toFixed(1)} ${unit} vs กลาง ${median.toFixed(1)} ${unit}) — มีรายการไม่กี่รายการที่ค้างนานผิดปกติกำลังลากตัวเลขรวม ไม่ใช่ว่าทั้งระบบช้า ควรดูรายการที่ช้าที่สุดเพื่อหาสาเหตุเฉพาะจุด`,
  }];
}

/** สัดส่วนที่ยัง "ค้าง" อยู่สูงเกินเกณฑ์ — เช่น ยังไม่ตรวจประจำปี, ยังไม่คืนของยืม, ยังไม่ตรวจ PM */
export function pendingShareInsight(pendingCount: number, totalCount: number, opts: { subject: string; warnPct?: number; criticalPct?: number }): Insight[] {
  if (totalCount <= 0 || pendingCount <= 0) return [];
  const pct = Math.round((pendingCount / totalCount) * 100);
  const warnPct = opts.warnPct ?? 20;
  const criticalPct = opts.criticalPct ?? 50;
  if (pct < warnPct) return [];
  const tone: Tone = pct >= criticalPct ? "critical" : "warn";
  return [{ tone, text: `${opts.subject}ค้างอยู่ ${pendingCount} จาก ${totalCount} รายการ (${pct}%) — ${tone === "critical" ? "เกินครึ่ง ควรจัดลำดับความสำคัญเร่งด่วน" : "ควรติดตามให้ครบก่อนครบกำหนด"}`}];
}

/** คะแนนสุขภาพ/compliance ต่ำกว่าเกณฑ์ — ใช้กับ Health Score, %ตรวจประจำปี, %license compliance ฯลฯ */
export function scoreThresholdInsight(score: number, opts: { subject: string; warnBelow?: number; criticalBelow?: number }): Insight[] {
  const warnBelow = opts.warnBelow ?? 80;
  const criticalBelow = opts.criticalBelow ?? 60;
  if (score >= warnBelow) return [{ tone: "ok", text: `${opts.subject}อยู่ในเกณฑ์ดี (${score}%)` }];
  const tone: Tone = score < criticalBelow ? "critical" : "warn";
  return [{ tone, text: `${opts.subject}ต่ำกว่าเกณฑ์ (${score}%) — ${tone === "critical" ? "ต้องแก้ไขเร่งด่วน" : "ควรวางแผนแก้ไข"}`}];
}

/** จำนวนครั้งถึงเกณฑ์ที่ควรเตือน — เช่น ซ่อมซ้ำ N ครั้ง ควรพิจารณาเปลี่ยนทดแทน */
export function thresholdCountInsight(count: number, threshold: number, opts: { subject: string }): Insight[] {
  if (count < threshold) return [];
  return [{ tone: "warn", text: `${opts.subject}มาแล้ว ${count} ครั้ง — ควรพิจารณาเปลี่ยนทดแทน` }];
}

/** ตัวเลขในข้อความสรุป — ทศนิยมยาวไม่เกิน 1 ตำแหน่ง + จุลภาคหลักพัน (เดิมพิมพ์ดิบ "19.081635219907405 วัน" ในรายงาน MTTR) */
function fmtInsightNum(v: number): string {
  return v.toLocaleString("th-TH", { maximumFractionDigits: 1 });
}

/**
 * รายการที่โดดเด่นผิดปกติจากกลุ่ม (เช่น ร้านซ่อมที่ช้าที่สุด, แผนกที่เบิกถี่ผิดปกติ) — บอกชื่อ ไม่ใช่แค่ตัวเลข
 * `subject` ต้องบอกเองว่าจัดอันดับด้วยอะไร (เช่น "หมวดที่มีค่าซ่อมสูงสุด") ข้อความต่อท้ายด้วย "คือ …" เท่านั้น
 * (เดิมเติม "สูงสุดคือ" ให้ทุกครั้ง รายงานจึงพิมพ์ว่า "ค่าซ่อมสูงสุดสูงสุดคือ")
 */
export function topOutlierInsight(items: { name: string; value: number }[], opts: { subject: string; unit?: string; minRatioToAvg?: number }): Insight[] {
  if (items.length < 2) return [];
  const avg = items.reduce((s, i) => s + i.value, 0) / items.length;
  if (avg <= 0) return [];
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const top = sorted[0];
  const ratio = top.value / avg;
  const minRatio = opts.minRatioToAvg ?? 1.5;
  if (ratio < minRatio) return [];
  const unit = opts.unit ?? "";
  return [{
    tone: "warn",
    text: `${opts.subject}คือ "${top.name}" (${fmtInsightNum(top.value)}${unit ? ` ${unit}` : ""}) — สูงกว่าค่าเฉลี่ยกลุ่ม ${ratio.toFixed(1)} เท่า`,
  }];
}
