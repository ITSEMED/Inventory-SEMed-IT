import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { AfterSubmit } from "@/components/public/after-submit";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";
import { ProcurementRequestForm } from "./procurement-request-form";
import { getDepartments } from "@/lib/lookups";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขออุปกรณ์ใหม่ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ระบบขอเบิก/จัดซื้ออุปกรณ์ IT ใหม่/ทดแทน สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.procurement;

export default async function ProcurementRequestPage() {
  const [departments, stockRows, employeeRows] = await Promise.all([
    getDepartments(),
    prisma.stockItem.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, onHand: true, category: { select: { nameTh: true } } },
    }),
    // ส่งเฉพาะ ชื่อ+แผนก (ไม่เผย asset/SN/ยอดคลัง) ให้ dropdown ผู้ขอบนฟอร์มสาธารณะ
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
  ]);
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));
  // ส่งแค่ boolean inStock — ไม่เผยยอดคงเหลือจริงบนฟอร์มสาธารณะ
  const stockItems = stockRows.map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category?.nameTh ?? null,
    inStock: s.onHand > 0,
  }));

  return (
    <PublicShell width="form" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="procurement"
        variant="form"
        title="แบบฟอร์มขอเบิกอุปกรณ์ IT"
        subtitle="กรอกขอเบิกอุปกรณ์ออนไลน์ ให้ฝ่าย IT ตรวจสอบและจ่ายให้"
      />

      <ServicePanel service="procurement" bare aside={<AfterSubmit steps={[
        <>ได้ <b>รหัสติดตาม 8 ตัว</b> ทันที ใช้ดูสถานะได้โดยไม่ต้องเข้าสู่ระบบ</>,
        <>ฝ่าย IT <b>ตรวจสอบรายการ</b> แล้วจ่ายให้</>,
        <>เปิดดูสถานะของแต่ละรายการได้ที่หน้าติดตาม</>,
      ]} />}>
        <ProcurementRequestForm departments={departments} stockItems={stockItems} employees={employees} />
      </ServicePanel>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" />
    </PublicShell>
  );
}
