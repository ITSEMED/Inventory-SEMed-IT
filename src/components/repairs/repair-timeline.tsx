import type { LucideIcon } from "lucide-react";
import { ClipboardList, Truck, Wrench, PackageCheck, Ban } from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { REPAIR_STATUS_META as REPAIR_STATUS_META_TYPED } from "@/lib/repair-status";

export type RepairTicketFull = {
  id: number; ticketNo: string; type: string; status: string;
  assetId: string; assetName: string;
  assignedUser: string | null; serialNo: string | null; ipAddress: string | null;
  vendorName: string | null; symptom: string | null; resolution: string | null;
  cost: number | null; claimRef: string | null;
  sentDate: string | null; expectedReturn: string | null; returnedDate: string | null;
  technicianName: string | null; createdByEmail: string | null; createdByName: string | null; createdAt: string;
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
  /** ไม่ null = ใบนี้ซ่อมเฉพาะชิ้นส่วน ไม่ใช่ทั้งเครื่อง */
  componentLabel?: string | null;
};

// re-export แบบ Record<string,...> (ไม่ใช่ Record<RepairStatus,...>) เพราะผู้ใช้ (RepairTicketFull.status)
// เป็น string ล้วน ไม่ narrow เป็น RepairStatus — ยึด src/lib/repair-status.ts เป็นแหล่งเดียวจริง
export const REPAIR_STATUS_META: Record<string, { label: string; cls: string; dot: string }> = REPAIR_STATUS_META_TYPED;

// ── Tracking timeline ──
type Step = { key: string; label: string; date: string | null; hint?: string | null; Icon: LucideIcon };
function buildSteps(t: RepairTicketFull): { steps: Step[]; reached: number; done: boolean; cancelled: boolean } {
  const sentLabel = t.type === "claim" ? "ส่งเคลม" : t.type === "internal" ? "เริ่มซ่อม" : "ส่งซ่อม";
  if (t.status === "cancelled") {
    return {
      cancelled: true, done: false, reached: 1,
      steps: [
        { key: "open", label: "เปิดใบงาน", date: t.createdAt, Icon: ClipboardList },
        { key: "cancel", label: "ยกเลิกใบงาน", date: t.returnedDate ?? null, Icon: Ban },
      ],
    };
  }
  const steps: Step[] = [
    { key: "open", label: "เปิดใบงาน", date: t.createdAt, Icon: ClipboardList },
    { key: "sent", label: sentLabel, date: t.sentDate, hint: t.vendorName, Icon: Truck },
    { key: "progress", label: "กำลังดำเนินการ", date: null, hint: t.technicianName, Icon: Wrench },
    { key: "done", label: "รับคืน / เสร็จสิ้น", date: t.returnedDate, hint: t.returnedDate ? null : (t.expectedReturn ? `คาดว่าจะคืน ${formatDate(t.expectedReturn)}` : null), Icon: PackageCheck },
  ];
  const reached = t.status === "returned" ? 3 : t.status === "in_progress" ? 2 : t.sentDate ? 1 : 0;
  return { steps, reached, done: t.status === "returned", cancelled: false };
}

/** ไทม์ไลน์สถานะซ่อม + InfoTile — ไม่มี state/hook เลย จึงปล่อยให้เรนเดอร์ฝั่ง server ได้
 *  (แยกออกจาก repair-detail-dialog.tsx เพราะไฟล์นั้น "use client" — ส่ง Icon component
 *  ข้าม server→client boundary ไม่ได้ ทำให้หน้า /repairs/[ticketNo] (server component) พังตอนเรนเดอร์) */
export function RepairTimeline({ ticket }: { ticket: RepairTicketFull }) {
  const { steps, reached, done, cancelled } = buildSteps(ticket);
  return (
    <div className="surface hairline-top relative overflow-hidden p-4">
      <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <span className={`h-1.5 w-1.5 rounded-full ${done ? "bg-emerald-500" : cancelled ? "bg-red-500" : "bg-amber-500 animate-pulse"}`} />
        สถานะการซ่อม (Tracking)
      </p>
      <ol className="relative">
        {steps.map((s, i) => {
          const isDone = cancelled ? i === 0 : i < reached || (done && i <= reached);
          const isCurrent = !done && !cancelled && i === reached;
          const isCancelNode = cancelled && s.key === "cancel";
          const active = isDone || isCurrent || isCancelNode;
          const ring = isCancelNode ? "border-red-500 bg-red-500 text-white shadow-[0_0_14px_hsl(0_72%_50%/.7)]"
            : isDone ? "border-emerald-500 bg-emerald-500 text-white shadow-[0_0_14px_hsl(var(--primary)/var(--glow-strength))]"
            : isCurrent ? "border-amber-500 bg-amber-500 text-white shadow-[0_0_16px_hsl(38_92%_50%/.7)]"
            : "border-border bg-card text-muted-foreground/50";
          return (
            <li key={s.key} className="relative flex gap-3.5 pb-6 last:pb-0">
              {i < steps.length - 1 && (
                <span className={`absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-0.5 rounded ${isDone ? "bg-gradient-to-b from-emerald-500/70 to-emerald-500/20" : "bg-border"}`} />
              )}
              <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-all ${ring}`}>
                {isCurrent && <span className="absolute inset-0 animate-ping rounded-full bg-amber-400/50" />}
                <s.Icon className="relative h-4 w-4" strokeWidth={2.4} />
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-semibold ${active ? "text-foreground" : "text-muted-foreground/60"}`}>{s.label}</span>
                  {isCurrent && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-2xs font-bold uppercase tracking-wide text-amber-500">ตอนนี้</span>}
                  {isDone && !isCancelNode && <span className="text-emerald-500">✓</span>}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {s.date ? formatDateTime(s.date) : isCurrent ? "กำลังดำเนินการ…" : "—"}
                  {s.hint ? ` · ${s.hint}` : ""}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ── ชุดคอมโพเนนต์เลย์เอาต์รายละเอียดใบซ่อม (ไม่มี hook — render ฝั่ง server ได้เหมือน RepairTimeline) ──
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

export function FactGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{children}</div>;
}

/** ข้อความยาวไม่จำกัดความยาว (อาการที่แจ้ง/ผลการซ่อม) — ไม่ truncate เด็ดขาด แสดง emptyText เมื่อว่าง */
export function LongTextCard({ Icon, title, body, emptyText, accent = "border-l-border" }: {
  Icon: LucideIcon; title: string; body: string | null; emptyText: string; accent?: string;
}) {
  return (
    <div className={`rounded-xl border border-border border-l-4 ${accent} bg-foreground/[0.02] p-3.5`}>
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
