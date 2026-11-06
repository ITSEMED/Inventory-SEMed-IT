/**
 * รายการรายงานทั้งหมดของระบบ — แหล่งเดียว ใช้ทั้งหน้า /reports และเทสต์ nav-coverage
 *
 * แยกออกมาจาก page.tsx เพราะเทสต์ต้อง import รายการนี้โดยไม่ลาก React/ไอคอนเข้ามาด้วย
 * (ไอคอนเก็บเป็นชื่อ แล้วให้หน้าเว็บ map เป็น component เอง)
 */
export type ReportLink = {
  href: string;
  label: string;
  desc: string;
  icon:
    | "BarChart3" | "Building2" | "Coins" | "FileBarChart" | "ClipboardCheck" | "PackagePlus"
    | "ShieldCheck" | "Timer" | "TrendingDown" | "Store" | "HeartPulse" | "Radar" | "Boxes"
    | "CalendarRange" | "KeyRound" | "Target" | "GanttChartSquare" | "Wallet" | "Lightbulb" | "Smile";
};

export const REPORT_SECTIONS: { title: string; desc: string; links: ReportLink[] }[] = [
  {
    title: "ผู้บริหาร & การเงิน",
    desc: "ภาพรวมต้นทุนและมูลค่าทรัพย์สินสำหรับใช้ตัดสินใจ/ตั้งงบ",
    links: [
      { href: "/reports/executive", label: "รายงานผู้บริหาร", desc: "ค่าเสื่อมราคา มูลค่าคงเหลือ และภาพรวมทั้งระบบ", icon: "BarChart3" },
      { href: "/reports/showback", label: "IT Showback", desc: "ต้นทุน IT รายแผนก — ใครใช้ทรัพยากรเท่าไร", icon: "Building2" },
      { href: "/reports/lifecycle", label: "ค่าเสื่อม & เปลี่ยนเครื่อง", desc: "เครื่องที่ถึงรอบเปลี่ยน พร้อมประมาณการงบ", icon: "Coins" },
      { href: "/reports/builder", label: "Custom Report Builder", desc: "เลือกคอลัมน์/เงื่อนไขเอง แล้วส่งออก Excel", icon: "FileBarChart" },
      { href: "/budget/projects", label: "โครงการงบประมาณ", desc: "รายการโครงการพัฒนา สถานะ ความคืบหน้า และ Gantt รวม", icon: "GanttChartSquare" },
      { href: "/budget/reports", label: "รายงานงบประมาณ IT", desc: "แผน vs จองแล้ว vs จ่ายจริงตามหมวด — PDF ยื่นบอร์ด/ISO + CSV/Excel", icon: "Wallet" },
    ],
  },
  {
    title: "งานบริการ & ซ่อมบำรุง",
    desc: "ประสิทธิภาพงานซ่อม งาน PM และคุณภาพร้านซ่อม",
    links: [
      { href: "/reports/repair-requests", label: "รายงานคำร้องแจ้งปัญหา", desc: "ปริมาณคำร้อง ประเภทปัญหา และเวลาตอบสนอง (เฉพาะงาน IT support)", icon: "FileBarChart" },
      { href: "/reports/his", label: "รายงานคำร้องระบบ HIS", desc: "ปริมาณ/สถานะคำร้อง HIS + %ตอบรับทัน SLA (KPI P1) — PDF ยื่น QMR ได้", icon: "FileBarChart" },
      { href: "/reports/crm", label: "รายงานคำร้องระบบ CRM", desc: "ปริมาณ/สถานะคำร้อง CRM + %ตอบรับทัน SLA (KPI P1) — PDF ยื่น QMR ได้", icon: "FileBarChart" },
      { href: "/reports/facility", label: "รายงานคำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ", desc: "ปริมาณ/สถานะคำร้อง + %ตอบรับทัน SLA ของระบบ รปภ/แม่บ้าน/ยานพาหนะ (KPI P1) — PDF ยื่น QMR ได้", icon: "FileBarChart" },
      { href: "/reports/ideas", label: "รายงานไอเดียปรับปรุงพัฒนาระบบ", desc: "ไอเดียรายปีงบ: สถานะ แผนก 10 อันดับที่คนเจอเหมือนกัน และโครงการที่มาจากไอเดีย — มีโหมดนำเสนอ", icon: "Lightbulb" },
      { href: "/reports/incidents", label: "เหตุขัดข้องระบบส่วนกลาง", desc: "ความถี่ · เวลาที่ผู้ใช้เดือดร้อน · เวลารอผู้ให้บริการ — กรองรายเจ้าแล้วพิมพ์ส่งได้", icon: "Radar" },
      { href: "/reports/mttr", label: "เวลาซ่อมเฉลี่ย (MTTR)", desc: "ซ่อมเสร็จเร็วแค่ไหน แยกตามประเภท/ร้าน", icon: "Timer" },
      { href: "/reports/maintenance", label: "Predictive Maintenance", desc: "เครื่องที่มีแนวโน้มจะเสีย จากสถิติซ่อมย้อนหลัง", icon: "TrendingDown" },
      { href: "/reports/vendors", label: "คะแนนร้านซ่อม (Vendor Scorecard)", desc: "เทียบร้านซ่อมด้วยเวลา ค่าใช้จ่าย และงานซ่อมซ้ำ", icon: "Store" },
      { href: "/reports/satisfaction", label: "ความพึงพอใจผู้แจ้ง", desc: "อัตราตอบกลับ คะแนนเฉลี่ย ความเห็น และใบคะแนนต่ำ แยกตามช่องรับงาน", icon: "Smile" },
      { href: "/reports/pm", label: "ผลตรวจ PM ประจำปี", desc: "สรุปผลบำรุงรักษาเชิงป้องกันตามปีงบ", icon: "ClipboardCheck" },
    ],
  },
  {
    title: "ทรัพย์สิน & คลัง",
    desc: "การรับเข้า เบิกจ่าย และการยืมอุปกรณ์",
    links: [
      { href: "/reports/acquisitions", label: "ครุภัณฑ์รับเข้า", desc: "อุปกรณ์ที่รับเข้าระบบในช่วงเวลาที่เลือก", icon: "PackagePlus" },
      { href: "/reports/vendor-spend", label: "ค่าใช้จ่ายตามร้านค้า", desc: "ซื้อของร้านไหนไปกี่ชิ้น อะไรบ้าง รวมเท่าไร (ครุภัณฑ์ + คลัง)", icon: "Store" },
      { href: "/stock/report", label: "รายงานคลังสิ้นเปลือง", desc: "รับเข้า เบิกออก คืน และปรับยอดของคลัง", icon: "Boxes" },
      { href: "/loans/report", label: "รายงานการยืม", desc: "ใบยืมทั้งหมด รวมรายการที่เกินกำหนดคืน", icon: "CalendarRange" },
    ],
  },
  {
    title: "ตรวจสอบ & คุณภาพข้อมูล",
    desc: "ใช้กับงาน ISO/Audit และการตรวจความครบถ้วนของทะเบียน",
    links: [
      { href: "/reports/compliance", label: "ตรวจสอบ & ISO", desc: "ชุดข้อมูลสำหรับผู้ตรวจ ISO 9001", icon: "ShieldCheck" },
      { href: "/reports/access-requests", label: "คำขอสิทธิ์ใช้งานระบบ", desc: "แดชบอร์ด+ประวัติคำขอ/แก้ไข/ยกเลิกสิทธิ์ทั้งหมด — ปริ้นรวมทุกใบต่อคนได้", icon: "KeyRound" },
      { href: "/health", label: "สุขภาพข้อมูล", desc: "ช่องข้อมูลที่ยังว่าง/ขัดกันเอง — จุดที่ต้องไล่กรอก", icon: "HeartPulse" },
      { href: "/kpi", label: "ตัวชี้วัด KPI (FM-MR-16-1)", desc: "ใบบันทึก KPI ตามแบบฟอร์ม ISO — กรอก คำนวณ ส่งออก Excel", icon: "Target" },
      { href: "/performance", label: "IT Performance Board", desc: "ตัวชี้วัดการทำงานของทีม IT", icon: "Radar" },
    ],
  },
];

/** ทุก href ในศูนย์รายงาน — ให้เทสต์ nav-coverage รวบไปตรวจว่าไม่มีลิงก์ตาย */
export const REPORT_HUB_HREFS = REPORT_SECTIONS.flatMap((s) => s.links.map((l) => l.href));
