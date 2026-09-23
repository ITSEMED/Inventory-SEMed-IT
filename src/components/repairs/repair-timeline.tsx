import type { LucideIcon } from "lucide-react";
import { ClipboardList, Truck, Wrench, PackageCheck, Ban } from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { REPAIR_STATUS_META as REPAIR_STATUS_META_TYPED } from "@/lib/repair-status";

export type RepairTicketFull = {
  id: number; ticketNo: string; type: string; status: string;
  assetId: string; assetName: string;
  assignedUser: string | null; serialNo: string | null; ipAddress: string | null;
  vendorName: string | null; symptom: string | null; resolution: string | null;
  /** ค่าใช้จ่ายจริง — มีความหมายเฉพาะ status="returned" เท่านั้น (null ตลอดตอนยังเปิดอยู่) */
  cost: number | null;
  /** ค่าประมาณการตอนเปิดใบ — ใช้แสดงแทน cost ตอนใบยังเปิดอยู่ (ดู CONTEXT.md "Estimated Cost vs Actual Cost") */
  estimatedCost: number | null;
  claimRef: string | null;
  sentDate: string | null; expectedReturn: string | null; returnedDate: string | null;
  technicianName: string | null; createdByEmail: string | null; createdByName: string | null; createdAt: string;
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
  /** ไม่ null = ใบนี้ซ่อมเฉพาะชิ้นส่วน ไม่ใช่ทั้งเครื่อง */
  componentLabel?: string | null;
};

// re-export แบบ Record<string,...> (ไม่ใช่ Record<RepairStatus,...>) เพราะผู้ใช้ (RepairTicketFull.status)
// เป็น string ล้วน ไม่ narrow เป็น RepairStatus — ยึด src/lib/repair-status.ts เป็นแหล่งเดียวจริง
export const REPAIR_STATUS_META: Record<string, { label: string; cls: string; dot: string }> = REPAIR_STATUS_META_TYPED;

// ── ชุดคอมโพเนนต์เลย์เอาต์รายละเอียดใบซ่อม (ไม่มี hook — render ฝั่ง server ได้) ──
// NB: ไทม์ไลน์แนวตั้งที่เคยอยู่ในไฟล์นี้ถูกถอดออกแล้ว — ทุกหน้าที่มีสถานะใช้ <FlowTracker> ตัวกลาง
// ผ่าน components/repairs/repair-tracker.tsx (ตรรกะขั้นตอนย้ายไป lib/repair-timeline-steps.ts พร้อมเทสต์)
// ปัญหาเดิมของ InfoTile: label 2xs + value ตัดคำ (truncate) ทำให้ช่อง "อาการ"/"ผลการซ่อม" ซึ่งเป็น
// ข้อความยาวถูกตัดจบบรรทัดเดียวจนอ่านไม่รู้เรื่อง — แยกเป็นสองแบบตามลักษณะข้อมูล: ค่าสั้น (Fact) vs ข้อความยาว (LongTextCard)

/** ค่าสั้นแบบ scalar เท่านั้น (ร้าน/ค่าซ่อม/เลขเคลม/ชื่อช่าง ฯลฯ) — ห้ามใช้กับข้อความยาวที่อาจตัดคำ */
export function Fact({ Icon, label, value, emphasize }: { Icon: LucideIcon; label: string; value: React.ReactNode; emphasize?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
      <p className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground"><Icon className="h-3.5 w-3.5" /> {label}</p>
      <p className={`mt-1 break-words font-medium text-foreground ${emphasize ? "text-lg tabular-nums text-primary" : "text-sm"}`}>{value ?? "-"}</p>
    </div>
  );
}

// cols เพิ่มมาให้หน้าที่มีฟิลด์ไม่ลงตัวกับ 4 คอลัมน์เลือกได้ (เช่น 6 ฟิลด์ = 3+3 พอดี แทนที่จะเป็น
// 4+2 มีช่องว่างลอย) ค่าเริ่มต้นยังเป็น 4 เท่าเดิมทุกจุดที่ไม่ได้ส่ง prop นี้มา
export function FactGrid({ children, cols = 4 }: { children: React.ReactNode; cols?: 3 | 4 }) {
  return <div className={cols === 3 ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3" : "grid grid-cols-2 gap-2.5 sm:grid-cols-4"}>{children}</div>;
}

/** ข้อความยาวไม่จำกัดความยาว (อาการที่แจ้ง/ผลการซ่อม) — ไม่ truncate เด็ดขาด แสดง emptyText เมื่อว่าง */
export function LongTextCard({ Icon, title, body, emptyText, accent = "border-l-border" }: {
  Icon: LucideIcon; title: string; body: string | null; emptyText: string; accent?: string;
}) {
  // border-l-2 ไม่ใช่ 4 — สียังทำหน้าที่แยกอาการที่แจ้ง (amber) จากผลการซ่อม (emerald) เหมือนเดิม
  // แค่เบาลงจากขอบหนา 4px ซึ่งเป็น pattern ที่ตัวตรวจจับ AI-slop ระบุว่าดูเหมือน generated UI ชัดเกินไป
  return (
    <div className={`rounded-xl border border-border border-l-2 ${accent} bg-foreground/[0.02] p-3.5`}>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground"><Icon className="h-3.5 w-3.5 text-muted-foreground" /> {title}</p>
      {body ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{body}</p>
      ) : (
        <p className="text-sm italic text-muted-foreground">{emptyText}</p>
      )}
    </div>
  );
}

/** แถบ "เปิดใบงานโดย ..." ท้ายรายละเอียด — hover ที่ชื่อเห็นอีเมลจริง (title attr) */
export function MetaFooter({ Icon, name, email, date }: { Icon: LucideIcon; name: string | null; email: string | null; date: string }) {
  return (
    <p className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-foreground/[0.015] px-3 py-2 text-xs text-muted-foreground">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      เปิดใบงานโดย <span className="font-medium text-foreground" title={email ?? undefined}>{name ?? "ไม่ทราบผู้เปิด"}</span>
      <span aria-hidden="true">·</span>
      {formatDateTime(date)}
    </p>
  );
}
