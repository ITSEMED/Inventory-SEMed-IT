import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { loadChangeApprovalByToken } from "@/lib/actions/change-approval-public";
import { ApproveChangeView } from "./approve-change-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "อนุมัติการเปลี่ยนแปลงระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ลิงก์อนุมัติเฉพาะกิจ (ไม่ต้องเข้าสู่ระบบ)",
};

const REASON_TH: Record<string, [string, string]> = {
  invalid: ["ลิงก์นี้ไม่ถูกต้อง หรือใช้ไปแล้ว", "ลิงก์อนุมัติใช้ได้ครั้งเดียว ถ้ายังต้องอนุมัติ ติดต่อฝ่าย IT ให้ส่งใหม่"],
  expired: ["ลิงก์นี้หมดอายุแล้ว", "ติดต่อฝ่าย IT ให้ส่งลิงก์ใหม่"],
  not_your_turn: ["ยังไม่ถึงขั้นของคุณ", "ต้องรอขั้นก่อนหน้าอนุมัติก่อน ระบบจะส่ง LINE มาเมื่อถึงคิว"],
  closed: ["ใบนี้ตัดสินแล้วหรือปิดแล้ว", "ไม่ต้องทำอะไรเพิ่ม"],
  self: ["คุณเป็นผู้ลงมือของใบนี้", "ผู้ลงมืออนุมัติใบของตัวเองไม่ได้ ผู้ดูแลระบบจะอนุมัติขั้นนี้แทนในระบบ"],
};

/**
 * หน้าอนุมัติใบขอเปลี่ยนแปลงผ่านลิงก์เฉพาะกิจ — ใช้หน้าตาเดียวกับ /approve-access ("เซ็นในสาย", ตัวย่อ nxap-)
 * เจ้าของระบบ/ผู้อำนวยการส่วนใหญ่ไม่มีบัญชี เปิดจากการ์ด LINE ได้เลย
 */
export default async function ApproveChangePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await loadChangeApprovalByToken(token);
  const bad = result.ok ? null : (REASON_TH[result.reason] ?? ["ใช้ลิงก์นี้ไม่ได้", "กรุณาติดต่อฝ่าย IT"]);
  return (
    <PublicShell width="lg" service="access">
      {result.ok ? (
        <ApproveChangeView token={token} view={result.view} />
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
