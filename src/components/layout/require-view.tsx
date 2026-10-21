import { LockKeyhole } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { hasCap } from "@/lib/actions/_session";
import type { Capability } from "@/lib/permissions";

/**
 * ด่านสิทธิ์ "ดู" ของโมดูล (ADR 0021 เฟส 2b) — ใช้ใน layout.tsx ของโมดูลนั้น ครอบทุกหน้าลูกในครั้งเดียว
 * ไม่มีสิทธิ์ = แสดงหน้าอธิบายตรง ๆ แทนจอ error ทั่วไป · action ฝั่ง server ยังมี requireCap ของตัวเองอยู่เสมอ
 * (ด่านนี้กันแค่การเปิดหน้า ไม่ใช่ที่เดียวที่กันข้อมูล)
 */
export async function RequireView({ cap, children }: { cap: Capability; children: React.ReactNode }) {
  if (await hasCap(cap)) return <>{children}</>;
  return <ViewDenied cap={cap} />;
}

/**
 * ด่านเดียวกับ <RequireView> แต่เรียกใน page.tsx — layout ไม่ re-render ตอนเปลี่ยนหน้าภายในโมดูล
 * (partial rendering ของ Next) และคำขอ RSC ระบุได้ว่ามี layout อยู่แล้ว จึงขอแค่ segment ของ page ได้
 * ด่านที่ layout อย่างเดียวจึงไม่พอ (ผลตรวจ 2569-10-20 P2) · คืนหน้าจอ "ไม่มีสิทธิ์" แทนการ throw
 * เพราะ page ถูกเรนเดอร์คู่กับ layout ตอนโหลดครั้งแรกด้วย (throw = error ใน log ทุกครั้งที่คนไม่มีสิทธิ์เปิด)
 *
 *   const denied = await viewGate("asset:view");
 *   if (denied) return denied;
 *
 * เทสต์ nav-view-caps บังคับให้ทุกหน้าใต้โมดูลใน VIEW_CAP_BY_PREFIX มีด่านนี้ (หรือ requireCap สิทธิ์เดียวกัน)
 */
export async function viewGate(cap: Capability): Promise<React.ReactElement | null> {
  return (await hasCap(cap)) ? null : <ViewDenied cap={cap} />;
}

function ViewDenied({ cap }: { cap: Capability }) {
  return (
    <PageShell title="ไม่มีสิทธิ์เข้าหน้านี้" subtitle="บัญชีของคุณยังไม่ได้รับสิทธิ์ดูข้อมูลส่วนนี้">
      <BackLink href="/dashboard" label="กลับหน้าหลัก" className="w-fit" />
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-12 text-center">
        <LockKeyhole className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
        <p className="max-w-md text-sm text-muted-foreground">
          หากต้องใช้งานส่วนนี้ ให้แจ้งผู้ดูแลระบบเพิ่มสิทธิ์ให้ (สิทธิ์ที่ต้องมี: <code className="font-mono text-xs">{cap}</code>)
        </p>
      </div>
    </PageShell>
  );
}
