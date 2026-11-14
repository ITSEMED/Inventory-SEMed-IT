/**
 * เกณฑ์ของ Agent ที่หลายหน้าใช้ร่วมกัน — แหล่งเดียว (client-safe ไม่มี Prisma)
 * ผู้ใช้กำหนด 2569-11-13: Agent เงียบเกิน 30 วัน = ไม่รายงานตัว · CPU ร้อนตั้งแต่ 90 °C = เตือน
 * (เดิม: แจ้งเตือน 3 วัน / ป้ายหน้าอุปกรณ์ 14 วัน · แผงฮาร์ดแวร์ 85 °C / PM auto-check 90 °C — ขัดกันเอง)
 */

/** เครื่องที่ผูก Agent แล้วไม่ส่ง heartbeat เกินกี่วัน = "Agent ไม่รายงานตัว" (ศูนย์แจ้งเตือน + หน้าอุปกรณ์) */
export const AGENT_SILENT_DAYS = 30;

/** อุณหภูมิ CPU ตั้งแต่ค่านี้ = สูงเกินไป (แผงฮาร์ดแวร์) และ PM auto-check ไม่ติ๊กสุขภาพฮาร์ดแวร์ให้ */
export const CPU_TEMP_WARN_C = 90;

/** SSD สึกหรอตั้งแต่ % นี้ = สูง (แผงฮาร์ดแวร์) และ PM auto-check ไม่ติ๊กสุขภาพฮาร์ดแวร์ให้ — ผู้ใช้กำหนด 2569-11-14 (เดิม 80 / 90 ขัดกัน) */
export const SSD_WEAR_WARN_PCT = 90;

/**
 * Agent ส่ง heartbeat ทุกกี่นาที — ส่งไปกับคำตอบ heartbeat ทุกครั้ง สคริปต์ปรับงานตั้งเวลาของตัวเองตาม (Sync-HeartbeatInterval)
 * ผู้ใช้อนุมัติ 2569-11-14: 20 → 30 นาที เพื่อลด CPU ของ Vercel (heartbeat เป็น route ที่กิน CPU มากที่สุดของระบบ)
 */
export const AGENT_HEARTBEAT_MINUTES = 30;

/** ส่ง heartbeat ภายในกี่นาที = ออนไลน์ (ขาดได้ 1 รอบ + เผื่อ 5 นาที) — ทั้งหน้า Agent และผังอาคาร (เดิม 45 ตอน heartbeat ทุก 20 นาที) */
export const ONLINE_THRESHOLD_MINUTES = AGENT_HEARTBEAT_MINUTES * 2 + 5;
