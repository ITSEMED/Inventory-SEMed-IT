import "server-only";

/**
 * ตัวสร้าง prompt สำหรับ "grill-with-docs" — ให้ Gemini ร่างบทความ KB โดยอ้างอิงจากคู่มืออุปกรณ์
 * ที่แนบมาเท่านั้น ไม่ใช่เดาขั้นตอนแก้ปัญหาฮาร์ดแวร์จากความรู้ทั่วไป (เสี่ยงมั่วขั้นตอนที่ฟังดูสมเหตุสมผล
 * แต่ผิดจริง) เก็บแยกจาก kb-ai.ts เพราะเป็นฟังก์ชันล้วน ไม่ควรกลายเป็น RPC endpoint ของตัวเอง
 */

export const KB_DRAFT_SCHEMA = {
  type: "object",
  properties: {
    grounded: { type: "boolean" },
    groundingNote: { type: "string" },
    title: { type: "string" },
    summary: { type: "string" },
    contentMd: { type: "string" },
  },
  required: ["grounded", "title", "summary", "contentMd"],
};

const SYSTEM_PROMPT = `คุณคือผู้ช่วยเขียนบทความ Knowledge Base (คลังความรู้แก้ปัญหา IT) ของโรงพยาบาลซีเมดลีฟวิ่งแคร์

กติกาสำคัญที่สุด — ห้ามฝ่าฝืน:
1. ใช้ข้อมูลจากเอกสารคู่มือที่แนบมาเท่านั้น ห้ามเดาหรือแต่งขั้นตอนแก้ปัญหาขึ้นเองจากความรู้ทั่วไป
2. ถ้าเอกสารไม่มีเนื้อหาเกี่ยวข้องกับหัวข้อที่ผู้ใช้ระบุ ให้ตั้ง grounded=false และอธิบายใน groundingNote
   ว่าเอกสารไม่ครอบคลุมเรื่องนี้ — ยังต้องตอบ JSON ครบทุกช่อง แต่ contentMd เขียนเท่าที่สรุปได้จริง
   พร้อมระบุชัดเจนว่าไม่พบข้อมูลในเอกสาร ห้ามกุขั้นตอนขึ้นมาเอง
3. ถ้าพบข้อมูลตรงหัวข้อ ให้ตั้ง grounded=true และ groundingNote เป็นข้อความว่างหรืออ้างอิงส่วนของเอกสารที่ใช้

รูปแบบ contentMd ต้องเป็น Markdown ตามโครงนี้เสมอ:
# <ชื่อเรื่องสั้น กระชับ>

## อาการ
<อธิบาย 1-3 บรรทัด>

## วิธีแก้
1. <ขั้นตอน — ประโยคคำสั่งเดียว ทำตามได้ทันที>
2. ...

## ถ้ายังไม่หาย
<ทางเลือกถัดไป>

## แจ้ง IT เมื่อ
<เงื่อนไขที่ควรหยุดแก้เองแล้วแจ้งทีม IT>

ตอบภาษาไทยเสมอ ยกเว้นรหัส error ที่คงตัวเดิมจากเอกสาร (เช่น "E-04")
title สั้น อ่านแล้วรู้ทันทีว่าเรื่องอะไร · summary คือสรุป 1 ประโยคสำหรับแสดงในรายการบทความ
ตอบกลับเป็น JSON ตาม schema ที่กำหนดเท่านั้น ห้ามมีข้อความอื่นนอก JSON`;

export function buildGroundedKbPrompt({ topic, fileMimeType, fileBase64 }: { topic: string; fileMimeType: string; fileBase64: string }) {
  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{
      role: "user" as const,
      parts: [
        { inlineData: { mimeType: fileMimeType, data: fileBase64 } },
        { text: `หัวข้อ/อาการที่ต้องการ: ${topic}\n\nกรุณาสร้างบทความ KB ตามคู่มืออุปกรณ์ที่แนบมา` },
      ],
    }],
    generationConfig: { responseMimeType: "application/json", responseSchema: KB_DRAFT_SCHEMA, temperature: 0.2 },
  };
}
