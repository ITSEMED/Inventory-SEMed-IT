/**
 * การลงทะเบียนเครื่อง Agent (ผลตรวจ 2569-10-20 ช่วง 9)
 *
 * เดิม heartbeat/full-scan สร้างแถว AgentDevice ใหม่ทันทีที่ยืนยันด้วย secret กลางได้ — secret กลางอยู่ในไฟล์ .ps1
 * ที่ทุกเครื่องที่ติดตั้งแล้วอ่านได้ ใครได้ไปก็ปั้นเครื่องปลอมเข้าภาพรวม/BOM/รายงานได้
 * ตอนนี้เครื่องใหม่เข้ามาเป็น pending: เก็บแค่ข้อมูลระบุตัวเครื่อง (ให้แอดมินตัดสินใจ) ไม่เก็บสเปก ซอฟต์แวร์ การเปลี่ยนแปลง
 * ไม่นับในกราฟออนไลน์ และผูกทะเบียนไม่ได้ จนกว่าจะกดอนุมัติที่ /agent-computers/devices
 *
 * ทุก query ที่แสดงเครื่องให้คนดู ต้องกรองด้วย APPROVED_AGENT (ตาราง ipam/ผังอาคาร/PM อ่านเฉพาะเครื่องที่ผูกทะเบียนแล้ว
 * ซึ่งต้องอนุมัติก่อนเสมอ จึงไม่ต้องกรองซ้ำ)
 */
export const AGENT_ENROLLMENT = { pending: "pending", approved: "approved", rejected: "rejected" } as const;
export type AgentEnrollmentStatus = (typeof AGENT_ENROLLMENT)[keyof typeof AGENT_ENROLLMENT];

export const APPROVED_AGENT = { enrollmentStatus: AGENT_ENROLLMENT.approved };

/**
 * เพดานคิวรออนุมัติ — คนที่ได้ secret กลางไปยิง deviceUid สุ่มได้ไม่จำกัด ถ้าไม่มีเพดานตารางนี้จะบวมไม่หยุด
 * (เครื่องจริงทั้งองค์กร ~200 เครื่อง ติดตั้งทีละชุดไม่เกินหลักสิบ) · เต็ม = เครื่องใหม่ได้ 429 จนกว่าจะอนุมัติ/ปฏิเสธในคิว
 */
export const MAX_PENDING_AGENT_DEVICES = 50;
