"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, X, Loader2, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { uploadRepairAttachment, removeRepairAttachment } from "@/lib/actions/media";

export type RepairTicketFull = {
  id: number; ticketNo: string; type: string; status: string;
  assetId: string; assetName: string;
  vendorName: string | null; symptom: string | null; resolution: string | null;
  cost: number | null; claimRef: string | null;
  sentDate: string | null; expectedReturn: string | null; returnedDate: string | null;
  technicianName: string | null; createdByEmail: string | null; createdAt: string;
  attachments: { id: number; fileName: string | null; contentType: string | null; url: string | null }[];
};

const STATUS_TH: Record<string, string> = { open: "รอส่ง", in_progress: "กำลังซ่อม", returned: "รับคืนแล้ว", cancelled: "ยกเลิก" };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-1 text-xs">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      <span className="text-foreground">{value ?? "-"}</span>
    </div>
  );
}

// ── Timeline การซ่อม (สไตล์ติดตามพัสดุ / ClickUp) ──
type Step = { key: string; label: string; date: string | null; hint?: string | null };
function buildSteps(t: RepairTicketFull): { steps: Step[]; reached: number; done: boolean; cancelled: boolean } {
  const isClaim = t.type === "claim";
  if (t.status === "cancelled") {
    return {
      cancelled: true, done: false, reached: 1,
      steps: [
        { key: "open", label: "เปิดใบงาน", date: t.createdAt },
        { key: "cancel", label: "ยกเลิกใบงาน", date: t.returnedDate ?? null },
      ],
    };
  }
  const steps: Step[] = [
    { key: "open", label: "เปิดใบงาน", date: t.createdAt },
    { key: "sent", label: isClaim ? "ส่งเคลม" : "ส่งซ่อม", date: t.sentDate, hint: t.vendorName },
    { key: "progress", label: "กำลังดำเนินการ", date: null, hint: t.technicianName },
    { key: "done", label: "รับคืน / เสร็จสิ้น", date: t.returnedDate, hint: t.returnedDate ? null : (t.expectedReturn ? `คาดว่าจะคืน ${formatDate(t.expectedReturn)}` : null) },
  ];
  const reached =
    t.status === "returned" ? 3 :
    t.status === "in_progress" ? 2 :
    t.sentDate ? 1 : 0;
  return { steps, reached, done: t.status === "returned", cancelled: false };
}

function RepairTimeline({ ticket }: { ticket: RepairTicketFull }) {
  const { steps, reached, done, cancelled } = buildSteps(ticket);
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="mb-3 text-xs font-semibold text-foreground">สถานะการซ่อม</p>
      <ol className="relative ml-1">
        {steps.map((s, i) => {
          const isDone = cancelled ? i === 0 : i < reached || (done && i <= reached);
          const isCurrent = !done && !cancelled && i === reached;
          const isCancelNode = cancelled && s.key === "cancel";
          const active = isDone || isCurrent || isCancelNode;
          const color = isCancelNode ? "bg-destructive border-destructive"
            : isDone ? "bg-emerald-500 border-emerald-500"
            : isCurrent ? "bg-amber-500 border-amber-500"
            : "bg-muted border-border";
          return (
            <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && (
                <span className={`absolute left-[7px] top-4 h-full w-0.5 ${isDone ? "bg-emerald-500/50" : "bg-border"}`} />
              )}
              <span className={`relative z-10 mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${color}`}>
                {isCurrent && <span className="absolute h-4 w-4 animate-ping rounded-full bg-amber-400/60" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</span>
                  {isCurrent && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-500">ตอนนี้</span>}
                </div>
                <div className="text-[10px] text-muted-foreground">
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
  function onRemove(id: number) {
    start(async () => {
      const r = await removeRepairAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1 text-[11px]" onClick={() => setOpen(true)}>
        <ScrollText className="h-3.5 w-3.5" /> รายละเอียด
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>ใบงาน {ticket.ticketNo} · {ticket.type === "claim" ? "เคลม" : "ซ่อม"}</DialogTitle></DialogHeader>

          <div className="rounded-xl border border-border p-3">
            <Row label="อุปกรณ์" value={`${ticket.assetId} · ${ticket.assetName}`} />
            <Row label="สถานะ" value={STATUS_TH[ticket.status] ?? ticket.status} />
            <Row label="ร้าน/ศูนย์" value={ticket.vendorName} />
            <Row label="อาการ" value={ticket.symptom} />
            <Row label="ผลการซ่อม" value={ticket.resolution} />
            <Row label="ค่าซ่อม" value={ticket.cost != null ? formatCurrency(ticket.cost) : "-"} />
            <Row label="เลขเคลม/RMA" value={ticket.claimRef} />
            <Row label="วันส่งซ่อม" value={ticket.sentDate ? formatDate(ticket.sentDate) : "-"} />
            <Row label="คาดว่าจะคืน" value={ticket.expectedReturn ? formatDate(ticket.expectedReturn) : "-"} />
            <Row label="วันรับคืน" value={ticket.returnedDate ? formatDate(ticket.returnedDate) : "-"} />
            <Row label="ช่างซ่อม" value={ticket.technicianName} />
            <Row label="เปิดใบงานโดย" value={`${ticket.createdByEmail ?? "-"} · ${formatDateTime(ticket.createdAt)}`} />
          </div>

          <RepairTimeline ticket={ticket} />

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">ไฟล์แนบ (ใบเสร็จ/รูปซ่อม) — {ticket.attachments.length}</p>
              <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
              <Button variant="outline" size="sm" className="gap-1 text-[11px]" disabled={pending} onClick={() => inputRef.current?.click()}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} แนบไฟล์
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ticket.attachments.length === 0 && <p className="text-[11px] text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
              {ticket.attachments.map((a) => {
                const isPdf = a.contentType === "application/pdf";
                return (
                  <div key={a.id} className="group relative">
                    <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                      {isPdf || !a.url
                        ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" /><span className="text-[8px]">{isPdf ? "PDF" : "ไฟล์"}</span></div>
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
        </DialogContent>
      </Dialog>
    </>
  );
}
