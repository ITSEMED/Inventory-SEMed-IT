import { prisma } from "@/lib/prisma";
import { Cpu, ShieldCheck } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { LoanRequestForm } from "./loan-request-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอยืมอุปกรณ์ IT ชั่วคราว (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function LoanRequestPage() {
  const [assets, departments] = await Promise.all([
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Cpu className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ขอยืมอุปกรณ์ IT ชั่วคราว</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">เลือกเครื่อง ระบุวันที่ใช้-คืน แล้วรอ IT อนุมัติ</p>
          </div>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <LoanRequestForm assets={assets} departments={departments} />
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
