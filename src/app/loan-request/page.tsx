import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { AfterSubmit } from "@/components/public/after-submit";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { LoanRequestForm } from "./loan-request-form";
import { getSignedUrls } from "@/lib/media";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "./loan-device-picker";
import { getDepartments } from "@/lib/lookups";
import { todayISOInThailand } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอยืมอุปกรณ์ IT ชั่วคราว (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.loan;

export default async function LoanRequestPage() {
  const [rawAssets, departments, employeeRows] = await Promise.all([
    getLoanableAssetsWithBookings(),
    getDepartments(),
    // ชื่อ+แผนกเท่านั้น (รูปแบบเดียวกับ procurement-request/page.tsx) — ให้ dropdown "ชื่อผู้ขอ"
    // เลือกจากทะเบียนพนักงานได้เหมือนหน้าอื่น แทนที่จะพิมพ์เองล้วนแบบเดิม
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
  ]);
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  // sign เฉพาะรูปของเครื่องที่เปิดให้ยืม — หน้านี้ไม่ต้องล็อกอิน จึงจำกัดขอบเขตให้แคบที่สุด
  const signed = await getSignedUrls(rawAssets.map((a) => a.imagePath).filter((p): p is string => !!p));

  // แปลงเป็นข้อความ/คีย์ไอคอนฝั่ง server แล้วส่งลงไปเป็น string ล้วน
  // (ห้ามส่ง component ของ lucide ข้าม boundary — client เป็นคน map คีย์เป็นไอคอนเอง)
  const assets: LoanableAsset[] = rawAssets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: loanDeviceLabel(a),
    deviceName: a.deviceName,
    sublabel: a.sublabel,
    iconKey: loanDeviceIconKey(a),
    imageUrl: a.imagePath ? (signed[a.imagePath] ?? null) : null,
    bookedUntil: a.bookedUntil,
    bookings: a.bookings,
  }));

  return (
    <PublicShell width="form" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="loan"
        variant="form"
        title="ขอยืมอุปกรณ์ IT ชั่วคราว"
        subtitle="เลือกเครื่อง ระบุวันที่ใช้-คืน แล้วรอ IT อนุมัติ"
      />

      <ServicePanel service="loan" bare aside={<AfterSubmit steps={[
        <>ได้ <b>รหัสติดตาม 8 ตัว</b> ทันที ใช้ดูสถานะได้โดยไม่ต้องเข้าสู่ระบบ</>,
        <>รอฝ่าย IT <b>ตรวจสอบและอนุมัติ</b></>,
        <>เปิดดูสถานะของทุกเครื่องในคำขอได้ที่หน้าติดตาม</>,
      ]} />}>
        <LoanRequestForm assets={assets} departments={departments} employees={employees} today={todayISOInThailand()} />
      </ServicePanel>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" />
    </PublicShell>
  );
}
