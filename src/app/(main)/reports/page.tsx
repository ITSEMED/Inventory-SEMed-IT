import Link from "@/components/ui/link";
import { ReportPage } from "@/components/reports/nx-report-page";
import {
  BarChart3, Building2, Coins, FileBarChart, ClipboardCheck, PackagePlus, ShieldCheck,
  Timer, TrendingDown, Store, HeartPulse, Radar, Boxes, CalendarRange, KeyRound, Target,
  GanttChartSquare, Wallet, Lightbulb, Smile,
} from "lucide-react";
import { REPORT_SECTIONS } from "@/lib/report-hub";

// เดิม force-static — แต่ layout ของ (main) ต้องรู้ผู้ใช้ทุกคำขอ (ด่านบัญชีไม่ active) จึงเป็น static ไม่ได้

const ICONS = {
  BarChart3, Building2, Coins, FileBarChart, ClipboardCheck, PackagePlus, ShieldCheck,
  Timer, TrendingDown, Store, HeartPulse, Radar, Boxes, CalendarRange, KeyRound, Target,
  GanttChartSquare, Wallet, Lightbulb, Smile,
} as const;

/**
 * ศูนย์รายงาน — ทางเข้าเดียวของรายงานทั้ง 15 ตัว
 *
 * เดิมรายงานกระจายอยู่ 5 กลุ่มในเมนูข้าง (กลุ่ม "รายงาน" 7 ตัว + PM 3 ตัว + Ticket 1 ตัว +
 * คลัง 2 ตัว + ภาพรวม 2 ตัว) หาไม่เจอว่าตัวไหนอยู่กลุ่มไหน — ยุบมาเป็นลิงก์เดียวในเมนูข้าง
 * แล้วแยกหมวดบนหน้านี้แทน (แพตเทิร์นเดียวกับ SYSTEM_LINKS ของหน้า /settings)
 *
 * หน้า "รายงานผู้บริหาร / ค่าเสื่อม" เดิมอยู่ที่ /reports ตรง ๆ — ย้ายไป /reports/executive
 * เพื่อให้ /reports ว่างสำหรับเป็นหน้ารวม
 */
export default function ReportsHubPage() {
  const total = REPORT_SECTIONS.reduce((n, s) => n + s.links.length, 0);
  return (
    <ReportPage title="ศูนย์รายงาน" subtitle="รายงานทั้งหมดของระบบ แยกตามกลุ่มผู้ใช้งาน" sub={`รายงาน ${total} ตัว แยก ${REPORT_SECTIONS.length} กลุ่มตามผู้ใช้งาน`} back={null}>
      {REPORT_SECTIONS.map((section) => (
        <section key={section.title} className="nxdm-sec">
          <h2>{section.title}<span>{section.desc}</span></h2>
          <div className="nxrt-links">
            {section.links.map((l) => {
              const Icon = ICONS[l.icon];
              return (
                <Link key={l.href} href={l.href} className="nxrt-link">
                  <i><Icon aria-hidden="true" /></i>
                  <b>{l.label}</b>
                  <small>{l.desc}</small>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </ReportPage>
  );
}
