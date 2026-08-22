import { KeyRound, SearchX } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { loadApprovalByToken } from "@/lib/actions/access-approval-public";
import { ApproveAccessView } from "./approve-access-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "อนุมัติคำขอสิทธิ์ใช้งานระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ลิงก์อนุมัติเฉพาะกิจ (ไม่ต้องเข้าสู่ระบบ)",
};

const REASON_TH: Record<string, string> = {
  invalid: "ลิงก์นี้ไม่ถูกต้อง",
  expired: "ลิงก์นี้หมดอายุแล้ว — ติดต่อฝ่าย IT ให้ออกลิงก์ใหม่",
  used: "ลิงก์นี้ถูกใช้ไปแล้ว",
  revoked: "ลิงก์นี้ถูกเพิกถอนแล้ว",
  not_your_turn: "ยังไม่ถึงคิวของขั้นนี้ — ต้องรอขั้นก่อนหน้าอนุมัติก่อน",
  closed: "คำขอนี้ปิดแล้ว (ถูกตัดสินใจ/ยกเลิกไปแล้ว)",
};

export default async function ApproveAccessPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await loadApprovalByToken(token);

  return (
    <PublicShell width="2xl">
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-sky/25 bg-sky/10">
          <div className="absolute inset-0 rounded-2xl bg-sky/15 blur-md" />
          <KeyRound className="relative z-10 h-8 w-8 text-sky" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">อนุมัติคำขอสิทธิ์ใช้งานระบบ</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">ลิงก์อนุมัติเฉพาะกิจ — ใช้ได้ครั้งเดียว</p>
        </div>
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-sky/10 blur-3xl" />
        {result.ok ? (
          <ApproveAccessView token={token} view={result.view} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
              <SearchX className="h-8 w-8 text-destructive" />
            </div>
            <div>
              <h2 className="font-manrope text-lg font-semibold text-foreground">ใช้ลิงก์นี้ไม่ได้</h2>
              <p className="mt-1 text-sm text-muted-foreground">{REASON_TH[result.reason] ?? "กรุณาติดต่อฝ่าย IT"}</p>
            </div>
          </div>
        )}
      </div>

      <PublicFooter note="ลิงก์นี้ส่งให้เฉพาะบุคคล กรุณาอย่าส่งต่อ" />
    </PublicShell>
  );
}
