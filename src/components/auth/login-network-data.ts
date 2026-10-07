/**
 * ข้อมูลของโครงข่ายในหน้าเข้าสู่ระบบ: โมดูล ตำแหน่ง และชุดไอคอนของหน้า
 * สร้างจาก docs/mockups/login-nx-minimal.src.html (แบบที่อนุมัติ 2569-10-07) — แก้ที่นี่ได้โดยตรง
 *
 * ไอคอน: เส้นบาง 1.3 ปลายมน บนตาราง 24 · จุดทึบ (class "d") เป็นจุดเน้น — ภาษาเดียวกับโครงข่าย (จุด + เส้นบาง)
 * เก็บเป็นข้อความ SVG ด้านใน (ค่าคงที่ในโค้ด ไม่ใช่ข้อมูลจากผู้ใช้) แล้วใส่ด้วย dangerouslySetInnerHTML
 * ตำแหน่ง x/y เป็น % ของกล่องโครงข่าย (.nxlg-map) — โมดูลหลักอยู่วงใน โมดูลย่อยอยู่ขอบนอก
 * ระยะห่างถูกวัดด้วยสคริปต์แล้วว่าไม่ทับกันและไม่ทับตัวหนังสือที่ 1024–1920px ถ้าขยับต้องวัดใหม่
 */
export type NetNode = { x: number; y: number; label: string; icon: string };
export type NetSubNode = NetNode & { /** ลำดับของโมดูลหลักที่ต่ออยู่ */ parent: number };

export const NET_HUB: [number, number] = [50,50];
export const NET_CORE_ICON = "<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"2.8\"/><circle class=\"d\" cx=\"12\" cy=\"12\" r=\"1.7\"/><path d=\"M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21\"/>";

export const NET_MAIN: NetNode[] = [
  { x: 27, y: 31, label: "อุปกรณ์", icon: "<rect x=\"4\" y=\"5\" width=\"16\" height=\"11\" rx=\"2.6\"/><path d=\"M9 20h6\"/><circle class=\"d\" cx=\"12\" cy=\"10.5\" r=\"1.25\"/>" },
  { x: 72, y: 29, label: "งานซ่อม", icon: "<circle cx=\"16\" cy=\"8\" r=\"3.7\"/><path d=\"M13.3 10.7 5 19\"/><circle class=\"d\" cx=\"16\" cy=\"8\" r=\"1.25\"/>" },
  { x: 80, y: 63, label: "งบประมาณ", icon: "<ellipse cx=\"12\" cy=\"7.5\" rx=\"6.5\" ry=\"2.8\"/><path d=\"M5.5 7.5v4.5c0 1.55 2.9 2.8 6.5 2.8s6.5-1.25 6.5-2.8V7.5M5.5 12v4.5c0 1.55 2.9 2.8 6.5 2.8s6.5-1.25 6.5-2.8V12\"/>" },
  { x: 58, y: 81, label: "จัดซื้อ", icon: "<path d=\"M6 8.5h12l-.9 11H6.9z\"/><path d=\"M9 8.5V7a3 3 0 0 1 6 0v1.5\"/><circle class=\"d\" cx=\"12\" cy=\"13.5\" r=\"1.25\"/>" },
];

export const NET_SUB: NetSubNode[] = [
  { x: 6, y: 19, label: "ยืม-คืน", parent: 0, icon: "<path d=\"M5 11.2a7 7 0 0 1 12.6-3.4M19 12.8a7 7 0 0 1-12.6 3.4\"/><path d=\"M17.9 4.3v3.6h-3.6M6.1 19.7v-3.6h3.6\"/>" },
  { x: 5, y: 49, label: "ซอฟต์แวร์", parent: 0, icon: "<rect x=\"4\" y=\"5\" width=\"16\" height=\"14\" rx=\"2.6\"/><path d=\"M4 9.6h16\"/><circle class=\"d\" cx=\"7.1\" cy=\"7.3\" r=\".95\"/>" },
  { x: 33, y: 12, label: "เครือข่าย", parent: 0, icon: "<circle cx=\"12\" cy=\"6\" r=\"2.1\"/><circle cx=\"6\" cy=\"17.5\" r=\"2.1\"/><circle cx=\"18\" cy=\"17.5\" r=\"2.1\"/><path d=\"M10.9 7.9 7.1 15.6M13.1 7.9l3.8 7.7M8.1 17.5h7.8\"/>" },
  { x: 57, y: 12, label: "คำร้อง", parent: 1, icon: "<path d=\"M5 6.5h14v9.6h-7.4L8 19.6v-3.5H5z\"/><path d=\"M9 11.3h6\"/>" },
  { x: 94, y: 15, label: "PM", parent: 1, icon: "<rect x=\"4.5\" y=\"5.5\" width=\"15\" height=\"14\" rx=\"2.6\"/><path d=\"M4.5 10h15M8.5 3.5v3.2M15.5 3.5v3.2M9.4 14.7l1.8 1.8 3.5-3.5\"/>" },
  { x: 96, y: 42, label: "KPI", parent: 2, icon: "<path d=\"M5 19.5h14M8 16v-3.8M12 16V8M16 16v-6\"/><circle class=\"d\" cx=\"12\" cy=\"5\" r=\"1.1\"/>" },
  { x: 96, y: 78, label: "โครงการ", parent: 2, icon: "<path d=\"M6.5 20V4.5\"/><path d=\"M6.5 5.5h10.2l-2.3 3.3 2.3 3.2H6.5\"/>" },
  { x: 81, y: 92, label: "คลัง", parent: 3, icon: "<path d=\"M12 3.8 19 7.6v8.8l-7 3.8-7-3.8V7.6z\"/><path d=\"m5 7.6 7 3.8 7-3.8M12 11.4v8.8\"/>" },
];

/** ทางลัดสำหรับคนที่ไม่ใช่เจ้าหน้าที่ IT — หน้าสาธารณะที่เปิดได้โดยไม่ต้องล็อกอิน (อยู่ใน allowlist ของ src/proxy.ts) */
export const PUBLIC_SHORTCUTS: { href: string; label: string; icon: string }[] = [
  { href: "/report-issue", label: "แจ้งปัญหา", icon: "<circle cx=\"16\" cy=\"8\" r=\"3.7\"/><path d=\"M13.3 10.7 5 19\"/><circle class=\"d\" cx=\"16\" cy=\"8\" r=\"1.25\"/>" },
  { href: "/loan-request", label: "ยืมอุปกรณ์", icon: "<rect x=\"4\" y=\"5\" width=\"16\" height=\"11\" rx=\"2.6\"/><path d=\"M9 20h6\"/><circle class=\"d\" cx=\"12\" cy=\"10.5\" r=\"1.25\"/>" },
  { href: "/procurement-request", label: "ขอเบิก / จัดซื้อ", icon: "<path d=\"M6 8.5h12l-.9 11H6.9z\"/><path d=\"M9 8.5V7a3 3 0 0 1 6 0v1.5\"/><circle class=\"d\" cx=\"12\" cy=\"13.5\" r=\"1.25\"/>" },
  { href: "/track", label: "ติดตามคำขอ", icon: "<circle cx=\"11\" cy=\"11\" r=\"6.2\"/><path d=\"m15.6 15.6 4.4 4.4\"/><circle class=\"d\" cx=\"11\" cy=\"11\" r=\"1.25\"/>" },
];
