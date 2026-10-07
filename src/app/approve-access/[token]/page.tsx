import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { loadApprovalByToken } from "@/lib/actions/access-approval-public";
import { ApproveAccessView } from "./approve-access-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "อนุมัติคำขอสิทธิ์ใช้งานระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ลิงก์อนุมัติเฉพาะกิจ (ไม่ต้องเข้าสู่ระบบ)",
};

/** ลิงก์ใช้ไม่ได้: หัวเรื่องบอกว่าเกิดอะไร บรรทัดรองบอกว่าต้องทำอะไรต่อ */
const REASON_TH: Record<string, [string, string]> = {
  invalid: ["ลิงก์นี้ไม่ถูกต้อง", "ตรวจว่าเปิดลิงก์ครบทั้งบรรทัด หรือติดต่อฝ่าย IT ให้ส่งลิงก์ใหม่"],
  expired: ["ลิงก์นี้หมดอายุแล้ว", "ติดต่อฝ่าย IT ให้ออกลิงก์ใหม่"],
  used: ["ลิงก์นี้ถูกใช้ไปแล้ว", "ลิงก์อนุมัติใช้ได้ครั้งเดียว ผลการตัดสินถูกบันทึกไว้กับใบคำขอแล้ว"],
  revoked: ["ลิงก์นี้ถูกเพิกถอนแล้ว", "ติดต่อฝ่าย IT ถ้ายังต้องอนุมัติคำขอนี้"],
  not_your_turn: ["ยังไม่ถึงขั้นของคุณ", "ต้องรอขั้นก่อนหน้าอนุมัติก่อน เปิดลิงก์นี้อีกครั้งเมื่อได้รับแจ้ง"],
  closed: ["คำขอนี้ปิดแล้ว", "คำขอถูกตัดสินหรือยกเลิกไปแล้ว ไม่ต้องทำอะไรเพิ่ม"],
};

/**
 * หน้าอนุมัติผ่านลิงก์เฉพาะกิจ — ธีม nx · ตัวย่อ nxap- (CSS ท้าย components/public/nx-public.css)
 * แบบ: docs/mockups/public-approve-nx-minimal-b.html "เซ็นในสาย" (ผู้ใช้เลือกแบบ B 2569-10-07)
 */
export default async function ApproveAccessPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await loadApprovalByToken(token);
  const bad = result.ok ? null : (REASON_TH[result.reason] ?? ["ใช้ลิงก์นี้ไม่ได้", "กรุณาติดต่อฝ่าย IT"]);

  return (
    <PublicShell width="lg" service="access">
      {result.ok ? (
        <ApproveAccessView token={token} view={result.view} />
      ) : (
        <section className="nxap-end">
          <h1>{bad![0]}</h1>
          <p>{bad![1]}</p>
        </section>
      )}
      <PublicFooter note="ลิงก์นี้ส่งให้เฉพาะบุคคล กรุณาอย่าส่งต่อ" />
    </PublicShell>
  );
}
