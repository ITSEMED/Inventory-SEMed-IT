import { prisma } from "@/lib/prisma";
import { ShoppingCart, ShieldCheck, Search, ArrowRight } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { BackLink } from "@/components/ui/back-link";
import { ProcurementRequestForm } from "./procurement-request-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขออุปกรณ์ใหม่ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ระบบขอเบิก/จัดซื้ออุปกรณ์ IT ใหม่/ทดแทน สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function ProcurementRequestPage() {
  const [departments, stockRows, employeeRows] = await Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />

      <div className="relative z-10 w-full max-w-2xl">
        {/* ทางออกกลับพอร์ทัล — คนที่สแกน QR แล้วกดผิดการ์ดต้องกลับได้โดยไม่ต้องสแกนใหม่ */}
        <div className="mb-4">
          <BackLink href="/service" label="กลับหน้าบริการ" />
        </div>

        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShoppingCart className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">แบบฟอร์มขอเบิกอุปกรณ์ IT</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">กรอกขอเบิกอุปกรณ์ออนไลน์ ให้ฝ่าย IT ตรวจสอบและจ่ายให้</p>
          </div>

          {/* ทางเข้าเช็คคำร้องเดิม — ชี้ /service ที่ค้นหาได้ทั้งซ่อม/เบิก/ยืมในช่องเดียว ผู้แจ้งไม่ต้องรู้ว่าเรื่องตัวเองประเภทไหน */}
          <a
            href="/service"
            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12]"
          >
            <Search className="h-3.5 w-3.5" />
            มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <ProcurementRequestForm departments={departments} stockItems={stockItems} employees={employees} />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
            โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department
          </div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT</p>
        </div>
      </div>
    </div>
  );
}
