"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import { FileText, Paperclip, X, Loader2, ScrollText, ClipboardList, Truck, Wrench, PackageCheck, Ban, Store, Stethoscope, Receipt, ShieldCheck, User2, Hash, UserRound, Network, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { uploadRepairAttachment, removeRepairAttachment } from "@/lib/actions/media";
import { deleteRepairTicket } from "@/lib/actions/repairs";
import { Trash2 } from "lucide-react";
import { REPAIR_TYPE_LABEL, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import type { RepairType } from "@prisma/client";

export type RepairTicketFull = {
  id: number; ticketNo: string; type: string; status: string;
  assetId: string; assetName: string;
  assignedUser: string | null; serialNo: string | null; ipAddress: string | null;
  vendorName: string | null; symptom: string | null; resolution: string | null;
  cost: number | null; claimRef: string | null;
  sentDate: string | null; expectedReturn: string | null; returnedDate: string | null;
  technicianName: string | null; createdByEmail: string | null; createdAt: string;
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
  /** ไม่ null = ใบนี้ซ่อมเฉพาะชิ้นส่วน ไม่ใช่ทั้งเครื่อง */
  componentLabel?: string | null;
};

export const REPAIR_STATUS_META: Record<string, { label: string; cls: string; dot: string }> = {
  open:        { label: "รอส่งซ่อม",  cls: "border-slate-500/30 bg-slate-500/15 text-slate-300", dot: "bg-slate-400" },
  in_progress: { label: "กำลังซ่อม",  cls: "border-amber-500/30 bg-amber-500/15 text-amber-500", dot: "bg-amber-500" },
  returned:    { label: "รับคืนแล้ว", cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-500", dot: "bg-emerald-500" },
  cancelled:   { label: "ยกเลิก",     cls: "border-red-500/30 bg-red-500/15 text-red-500", dot: "bg-red-500" },
};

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

export function InfoTile({ Icon, label, value }: { Icon: LucideIcon; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-foreground/[0.02] p-2.5">
      <p className="flex items-center gap-1.5 text-2xs uppercase tracking-wider text-muted-foreground"><Icon className="h-3 w-3" /> {label}</p>
      <p className="mt-0.5 truncate text-xs font-medium text-foreground">{value ?? "-"}</p>
    </div>
  );
}

export function RepairDetailDialog({ ticket }: { ticket: RepairTicketFull }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadRepairAttachment(ticket.id, fd, "receipt");
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  function onDeleteTicket() {
    if (!confirm(`ลบใบงานซ่อม ${ticket.ticketNo} ถาวร?\nประวัติซ่อมนี้จะหายจากระบบและกู้คืนไม่ได้`)) return;
    start(async () => {
      const r = await deleteRepairTicket({ id: ticket.id });
      if (r.ok) { toast.success("ลบประวัติซ่อมแล้ว"); setOpen(false); router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }
  function onRemove(id: number) {
    start(async () => {
      const r = await removeRepairAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <ScrollText className="h-3.5 w-3.5" /> รายละเอียด
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto p-0">
          {/* Header band */}
          <div className="relative overflow-hidden border-b border-border bg-gradient-to-br from-primary/12 via-card to-card px-6 pb-4 pt-5">
            <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg tracking-tight text-primary">{ticket.ticketNo}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_TYPE_BADGE_CLASS[ticket.type as RepairType] ?? "border-border bg-muted text-muted-foreground"}`}>
                  {REPAIR_TYPE_LABEL[ticket.type as RepairType] ?? ticket.type}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold ${REPAIR_STATUS_META[ticket.status]?.cls ?? ""}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${REPAIR_STATUS_META[ticket.status]?.dot ?? "bg-muted"}`} />
                  {REPAIR_STATUS_META[ticket.status]?.label ?? ticket.status}
                </span>
                <Link href={`/repairs/${ticket.ticketNo}`} className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-primary hover:underline">
                  เปิดเต็มหน้า <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </DialogTitle>
            </DialogHeader>
            <p className="mt-1 text-sm text-foreground">
              <span className="font-mono text-primary/90">{ticket.assetId}</span>
              <span className="mx-1.5 text-muted-foreground">·</span>
              <span className="text-muted-foreground">{ticket.assetName}</span>
            </p>
            {(ticket.assignedUser || ticket.serialNo || ticket.ipAddress) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {ticket.assignedUser && (
                  <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" aria-hidden="true" /> {ticket.assignedUser}</span>
                )}
                {ticket.serialNo && (
                  <span className="inline-flex items-center gap-1"><Hash className="h-3 w-3" aria-hidden="true" /> SN: <span className="font-mono text-foreground/80">{ticket.serialNo}</span></span>
                )}
                {ticket.ipAddress && (
                  <span className="inline-flex items-center gap-1"><Network className="h-3 w-3" aria-hidden="true" /> <span className="font-mono text-foreground/80">{ticket.ipAddress}</span></span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 p-6 pt-4">
            {/* info tiles */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <InfoTile Icon={Store} label="ร้าน/ศูนย์" value={ticket.vendorName} />
              <InfoTile Icon={Receipt} label="ค่าซ่อม" value={ticket.cost != null ? formatCurrency(ticket.cost) : "-"} />
              <InfoTile Icon={ShieldCheck} label="เลขเคลม/RMA" value={ticket.claimRef} />
              <InfoTile Icon={Stethoscope} label="อาการ" value={ticket.symptom} />
              <InfoTile Icon={Wrench} label="ผลการซ่อม" value={ticket.resolution} />
              <InfoTile Icon={User2} label="ช่างซ่อม" value={ticket.technicianName} />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Hash className="h-3 w-3" /> เปิดใบงานโดย {ticket.createdByEmail ?? "-"} · {formatDateTime(ticket.createdAt)}
            </p>

            <RepairTimeline ticket={ticket} />

            <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">ไฟล์แนบ (ใบเสร็จ/รูปซ่อม) — {ticket.attachments.length}</p>
              <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
              <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} แนบไฟล์
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ticket.attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
              {ticket.attachments.map((a) => {
                const isPdf = a.contentType === "application/pdf";
                return (
                  <div key={a.id} className="group relative">
                    <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                      {isPdf || !a.url
                        ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
                    </a>
                    <button onClick={() => onRemove(a.id)} disabled={pending}
                      className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100">
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            </div>

            {/* ลบประวัติซ่อมถาวร */}
            <div className="flex justify-end border-t border-border pt-3">
              <button onClick={onDeleteTicket} disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" /> ลบประวัติซ่อมนี้ถาวร
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
