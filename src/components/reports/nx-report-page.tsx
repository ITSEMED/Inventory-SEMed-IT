import type { ReactNode } from "react";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage } from "@/components/settings/nx-data-parts";
import "./nx-reports.css";

/**
 * โครงหน้าของรายงานใต้ /reports/* ในธีม nx — TopBar + ราก .nasx + หัวเรื่อง + ปุ่มของหน้า + ปุ่มกลับศูนย์รายงาน
 * เนื้อหาใช้ชิ้นส่วนกลาง: การ์ด `nx-card nx-still` · หัวข้อ `nxdm-sec > h2` · การ์ดตัวเลข `nxdm-tiles > nxdm-tile` ·
 * ตาราง `nxrt-tbl` (nx-reports.css) · แถบช่วงเวลา/ปุ่ม PDF `NxReportToolbar` / `NxPdfActions` (nx-report-toolbar.tsx)
 * ใช้ได้ทั้งใน server และ client component (ไม่มี state)
 */
export function ReportPage({ title, subtitle, sub, actions, children, className, back }: {
  /** หัวเรื่อง (ทั้ง TopBar และหัวหน้า) */
  title: string;
  /** บรรทัดรองของ TopBar */
  subtitle?: string;
  /** บรรทัดใต้หัวเรื่องของหน้า — บอกขอบเขตของรายงาน (ช่วงเวลา จำนวนรายการ) */
  sub: string;
  actions?: ReactNode;
  children: ReactNode;
  /** คลาสเพิ่มของหน้านั้น (ตัวย่อของหน้า) */
  className?: string;
  /** ค่าเริ่มต้น = กลับศูนย์รายงาน · null = ไม่มีปุ่มกลับ */
  back?: { href: string; label: string } | null;
}) {
  return (
    <PageShell title={title} subtitle={subtitle}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage
            className={`nxrt${className ? ` ${className}` : ""}`}
            title={title} sub={sub} actions={actions}
            back={back === undefined ? { href: "/reports", label: "ศูนย์รายงาน" } : back}
          >
            {children}
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
