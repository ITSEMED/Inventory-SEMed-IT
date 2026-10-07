/**
 * "งานที่รอคุณอยู่" ของการ์ดต้อนรับหลังล็อกอิน — แปลงตัวนับดิบเป็นแถวที่จะแสดง (pure, มีเทสต์)
 * แบบที่อนุมัติ: docs/mockups/welcome-nx-minimal.html (2569-10-07)
 *
 * กติกา: กองที่เป็น 0 ไม่แสดง · กองที่มีของเลยกำหนดขึ้นก่อน แล้วกองที่ถึงกำหนดวันนี้ แล้วที่เหลือตามลำดับที่ส่งเข้ามา
 * ตัวนับมาจาก my-work.ts ซึ่งใช้กติกาเกินกำหนดตัวเดียวกับหน้าจริงของแต่ละโมดูล — ไฟล์นี้ห้ามตัดสินว่าอะไรเกินกำหนดเอง
 */

export type MyWorkIcon = "request" | "pm" | "approve" | "design";
export type MyWorkTone = "late" | "due" | "";
export type MyWorkRow = { key: string; icon: MyWorkIcon; label: string; note: string; tone: MyWorkTone; count: number; href: string };

export type MyWorkCounts = {
  /** คำร้องที่มอบหมายให้ผู้ใช้ แยกตามช่องรับงาน (ไม่รวมใบที่นาฬิกาหยุดแล้ว) */
  requests: { code: string; name: string; href: string; open: number; late: number }[];
  /** งาน PM ที่ผู้ใช้รับผิดชอบ: เลยกำหนด · ถึงกำหนดวันนี้ · ถึงกำหนดใน 7 วันข้างหน้า (ไม่รวมวันนี้) */
  pm: { late: number; today: number; soon: number };
  /** งานกราฟิกที่ยังไม่ส่ง: nearestDays = วันที่เหลือของงานที่ใกล้กำหนดสุด (null = ยังไม่มีงานไหนยืนยันวันส่ง) */
  design: { open: number; late: number; nearestDays: number | null };
  /** รอผู้ใช้อนุมัติ: ใบขอสิทธิ์ที่ขั้นปัจจุบันเป็นของผู้ใช้ · คำขอแก้โครงการ (เฉพาะผู้มีสิทธิ์อนุมัติงบ) */
  approvals: { access: number; change: number };
};

export type MyWork = { rows: MyWorkRow[]; total: number; teamTotal: number };

const TONE_RANK: Record<MyWorkTone, number> = { late: 0, due: 1, "": 2 };

export function buildMyWork(c: MyWorkCounts, teamTotal: number): MyWork {
  const rows: MyWorkRow[] = [];

  for (const s of c.requests) {
    if (s.open <= 0) continue;
    rows.push({
      key: `request:${s.code}`, icon: "request", label: s.name, count: s.open, href: s.href,
      // ชื่อช่องรับงานยาวได้ (เช่น "แจ้งปัญหา IT ทั่วไปภายในองค์กร") จึงใช้ชื่อช่องเป็นหัวแถวตรง ๆ แล้วบอกว่าเป็นของผู้ใช้ในหมายเหตุ
      note: s.late > 0 ? `คำร้องของคุณ · เลยกำหนด ${s.late} ใบ` : "คำร้องของคุณ · อยู่ในกำหนดทั้งหมด",
      tone: s.late > 0 ? "late" : "",
    });
  }

  const pmCount = c.pm.late + c.pm.today + c.pm.soon;
  if (pmCount > 0) {
    rows.push({
      key: "pm", icon: "pm", label: "งาน PM ที่คุณรับผิดชอบ", count: pmCount, href: "/pm",
      note: c.pm.late > 0 ? `เลยกำหนด ${c.pm.late} งาน` : c.pm.today > 0 ? `ถึงกำหนดวันนี้ ${c.pm.today} งาน` : "ถึงกำหนดภายใน 7 วัน",
      tone: c.pm.late > 0 ? "late" : c.pm.today > 0 ? "due" : "",
    });
  }

  const approveCount = c.approvals.access + c.approvals.change;
  if (approveCount > 0) {
    const parts = [c.approvals.access > 0 ? `ใบขอสิทธิ์ ${c.approvals.access}` : "", c.approvals.change > 0 ? `คำขอแก้โครงการ ${c.approvals.change}` : ""].filter(Boolean);
    rows.push({
      key: "approve", icon: "approve", label: "รอคุณอนุมัติ", count: approveCount, note: parts.join(" · "), tone: "",
      // มีกองเดียวพาไปหน้าของกองนั้น · มีทั้งสองกองพาไปใบขอสิทธิ์ก่อน (สายอนุมัติรอเป็นขั้น)
      href: c.approvals.access > 0 ? "/access-requests" : "/budget/projects/change-requests",
    });
  }

  if (c.design.open > 0) {
    const d = c.design.nearestDays;
    rows.push({
      key: "design", icon: "design", label: "งานกราฟิกของคุณ", count: c.design.open, href: "/design",
      note: c.design.late > 0 ? `เลยกำหนดส่ง ${c.design.late} ชิ้น` : d === null ? "ยังไม่ยืนยันวันส่ง" : d <= 0 ? "ส่งวันนี้" : `ส่งภายใน ${d} วัน`,
      tone: c.design.late > 0 ? "late" : d !== null && d <= 0 ? "due" : "",
    });
  }

  // sort ของ JS คงลำดับเดิมของแถวที่อันดับเท่ากัน (stable)
  rows.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);
  return { rows, total: rows.reduce((n, r) => n + r.count, 0), teamTotal: Math.max(0, teamTotal) };
}
