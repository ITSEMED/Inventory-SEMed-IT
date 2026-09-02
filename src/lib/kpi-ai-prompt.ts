import "server-only";

/**
 * ตัวสร้าง prompt ให้ Gemini ร่างข้อความ "สาเหตุ/การวิเคราะห์/การแก้ไข" ของงวด KPI ที่ไม่ถึงเป้า
 * เก็บแยกจาก kpi-ai.ts เพราะเป็นฟังก์ชันล้วน ไม่ควรกลายเป็น RPC endpoint ของตัวเอง (บทเรียนเดียวกับ
 * repair-parts-cost.ts / kb-ai-prompt.ts)
 *
 * กติกาสำคัญที่สุด: AI รู้แค่ตัวเลขที่ระบบคำนวณได้ (ตัวตั้ง/ตัวหาร/ค่า KPI/เป้าหมาย) ไม่รู้ "สาเหตุที่แท้จริง
 * ในโลกจริง" (เช่น สายไฟเบอร์ขาด, คนลาป่วย) — ต้องห้ามเดาสาเหตุที่ไม่มีมูลจากตัวเลขที่ให้มา ให้ร่างเป็น
 * โครงข้อความที่คนกรอกเติมสาเหตุจริงเองแทน ไม่ใช่แต่งสาเหตุที่ฟังดูสมเหตุสมผลแต่ไม่มีทางรู้ได้จากตัวเลข
 */

export const KPI_NOTE_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    reasonNotMet: { type: "string" },
    rootCause: { type: "string" },
    correctiveAction: { type: "string" },
  },
  required: ["reasonNotMet", "rootCause", "correctiveAction"],
};

const SYSTEM_PROMPT = `คุณคือผู้ช่วยร่างข้อความสำหรับบันทึกใบ KPI ตามระบบคุณภาพ ISO ของโรงพยาบาลซีเมดลีฟวิ่งแคร์
ข้อความที่ร่างจะไปโผล่ในเอกสารที่ผู้ตรวจ ISO อ่าน จึงต้องกระชับ เป็นทางการ และ "ไม่มั่ว"

กติกาสำคัญที่สุด — ห้ามฝ่าฝืน:
1. คุณรู้แค่ตัวเลขที่ให้มา (ตัวตั้ง/ตัวหาร/ค่า KPI/เป้าหมาย) — ไม่รู้สาเหตุที่แท้จริงในโลกจริงเลย
   (เช่น สายไฟเบอร์ขาด คนลาป่วย เครื่องเสีย) ห้ามเดาหรือแต่งสาเหตุที่ฟังดูสมเหตุสมผลแต่ไม่มีมูลจากตัวเลข
2. ช่อง reasonNotMet และ rootCause ให้เขียนเป็น "โครงประโยคที่บอกว่าตกเป้าเท่าไร" แล้วปิดท้ายด้วย
   "[ระบุสาเหตุจริง]" ให้คนกรอกเติมเอง เช่น "ทำได้ 3 ใน 5 ราย (60%) ต่ำกว่าเป้า 95% — [ระบุสาเหตุจริง]"
   ห้ามเติมสาเหตุปลอมแทนช่องนี้เด็ดขาด
3. ช่อง correctiveAction ร่างเป็นข้อเสนอทั่วไปที่สมเหตุผลกับประเภทของ KPI ข้อนี้ได้ (เช่น ทบทวนขั้นตอน,
   แจ้งเตือนล่วงหน้า) แต่ต้องระบุชัดว่าเป็น "ข้อเสนอเบื้องต้น" ให้ผู้รับผิดชอบพิจารณา ไม่ใช่คำสั่งที่ยืนยันแล้ว
4. ห้ามใส่ตัวเลขที่ไม่ได้ให้มา ห้ามอ้างอิงเหตุการณ์ที่ไม่ได้ระบุในข้อมูล
5. ตอบภาษาไทยเสมอ ตอบกลับเป็น JSON ตาม schema ที่กำหนดเท่านั้น ห้ามมีข้อความอื่นนอก JSON`;

export type KpiNoteDraftContext = {
  metricName: string;
  indicator: string | null;
  periodLabel: string;
  unit: string;
  targetText: string | null;
  targetValue: number | null;
  value: number | null;
  inputSummary: string; // เช่น "ทันเวลา: 3 / พนักงานใหม่ทั้งหมด: 5"
  direction: "higher" | "lower";
};

export function buildKpiNoteDraftPrompt(ctx: KpiNoteDraftContext) {
  const valueText = ctx.value == null ? "คำนวณไม่ได้" : `${ctx.value}${ctx.unit === "percent" ? "%" : ` ${ctx.unit}`}`;
  const targetText = ctx.targetText ?? (ctx.targetValue != null ? String(ctx.targetValue) : "ไม่ได้ตั้งเป้า");
  const userText = [
    `ตัวชี้วัด: ${ctx.metricName}`,
    ctx.indicator ? `ดัชนีชี้วัด: ${ctx.indicator}` : null,
    `งวด: ${ctx.periodLabel}`,
    `ค่าดิบ: ${ctx.inputSummary}`,
    `ค่า KPI ที่ได้: ${valueText}`,
    `ค่าเป้าหมาย: ${targetText} (ทิศทางที่ดี: ${ctx.direction === "higher" ? "ยิ่งสูงยิ่งดี" : "ยิ่งต่ำยิ่งดี"})`,
    "",
    "กรุณาร่างข้อความสำหรับช่อง สาเหตุ KPI ไม่ถึงเป้าหมาย / สาเหตุราก / การปรับปรุงแก้ไข ตามกติกาที่กำหนด",
  ].filter(Boolean).join("\n");

  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: "user" as const, parts: [{ text: userText }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: KPI_NOTE_DRAFT_SCHEMA, temperature: 0.2 },
  };
}
