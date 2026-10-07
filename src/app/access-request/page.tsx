import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { AfterSubmit } from "@/components/public/after-submit";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";
import { AccessRequestForm } from "./access-request-form";
import { getDepartments } from "@/lib/lookups";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอ/แก้ไขสิทธิ์ใช้งานระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอสิทธิ์ (FM-IT-01) หรือแก้ไขสิทธิ์ (FM-IT-09) การใช้งานระบบสารสนเทศและแอปพลิเคชัน — ไม่ต้องเข้าสู่ระบบ",
};

const SERVICE = PUBLIC_SERVICES.access;

export default async function AccessRequestPage() {
  const [departments, systemOptions, positions] = await Promise.all([
    getDepartments(),
    prisma.accessSystemOption.findMany({
      where: { isActive: true, OR: [{ forGrant: true }, { forModify: true }] },
      orderBy: { sortOrder: "asc" },
      select: { id: true, nameTh: true, isOther: true, forGrant: true, forModify: true },
    }),
    // แค่ชื่อ ไม่ผูก id — ใช้เป็น datalist กันพิมพ์ตำแหน่งผิดจากที่มีอยู่แล้วในระบบเฉยๆ ยังพิมพ์ใหม่ได้เสมอ
    // (Position เป็นทะเบียนอิสระ ไม่ผูก FK กับ jobTitle ที่เก็บเป็น string — ดู schema.prisma บรรทัด 307)
    prisma.position.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PublicShell width="form" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="access"
        variant="form"
        title="แบบฟอร์มขอ/แก้ไขสิทธิ์การใช้งานระบบสารสนเทศ"
        subtitle="FM-IT-01 / FM-IT-09 · ส่งให้ฝ่าย IT ตรวจสอบและดำเนินสายอนุมัติต่อ"
      />

      <ServicePanel service="access" bare aside={<AfterSubmit steps={[
        <>ได้ <b>รหัสติดตาม 8 ตัว</b> ทันที ใช้ดูสถานะได้โดยไม่ต้องเข้าสู่ระบบ</>,
        <>ฝ่าย IT ตรวจสอบแล้วส่งเข้า <b>สายอนุมัติ</b></>,
        <>เปิดดูว่าคำขออยู่ที่ขั้นไหนได้ที่หน้าติดตาม</>,
      ]} />}>
        <AccessRequestForm departments={departments} systemOptions={systemOptions} jobTitleOptions={positions.map((p) => p.name)} />
      </ServicePanel>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" />
    </PublicShell>
  );
}
