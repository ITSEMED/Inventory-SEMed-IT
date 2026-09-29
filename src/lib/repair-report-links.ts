import { FileBarChart, MonitorCheck, Cpu, CalendarDays } from "lucide-react";

/** ลิงก์รายงานของศูนย์งานซ่อม (/repairs) — แหล่งเดียว ใช้ทั้งปุ่มเรียงบนจอใหญ่ (หน้า server) และเมนู "รายงาน ▾"
 *  บนมือถือ (client) · อยู่ไฟล์ธรรมดาโดยตั้งใจ: ถ้าประกาศในไฟล์ "use client" แล้วให้หน้า server วนลูป
 *  จะพังตอนรันจริงทั้งที่ tsc/test ผ่าน (export ของไฟล์ client กลายเป็น client reference ฝั่ง server) */
export const REPAIR_REPORT_LINKS = [
  { href: "/repairs/device-report", label: "รายงานรายเครื่อง", icon: MonitorCheck },
  { href: "/repairs/report", label: "รายงาน PDF", icon: FileBarChart },
  { href: "/repairs/component-report", label: "รายงานอัพเกรด/เปลี่ยนชิ้นส่วน", icon: Cpu },
  { href: "/repairs/calendar", label: "ปฏิทินนัดซ่อม", icon: CalendarDays },
] as const;
