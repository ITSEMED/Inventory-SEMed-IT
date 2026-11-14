"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { FileText, Paperclip, X, Loader2, ScrollText, Store, Stethoscope, Receipt, ShieldCheck, User2, Hash, UserRound, Network, ExternalLink, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { formatCurrency } from "@/lib/utils";
import { uploadRepairAttachment, removeRepairAttachment } from "@/lib/actions/media";
import { deleteRepairTicket } from "@/lib/actions/repairs";
import { Trash2 } from "lucide-react";
import { REPAIR_TYPE_LABEL, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import type { RepairType } from "@prisma/client";
import { REPAIR_STATUS_META, FactGrid, Fact, LongTextCard, MetaFooter, type RepairTicketFull } from "@/components/repairs/repair-timeline";
import { RepairTracker } from "@/components/repairs/repair-tracker";
import { NX_DLG } from "@/styles/nx-fonts";

export type { RepairTicketFull };

export function RepairDetailDialog({ ticket }: { ticket: RepairTicketFull }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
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
  async function onDeleteTicket() {
    if (!(await confirm({ title: `ลบใบงานซ่อม ${ticket.ticketNo} ถาวร?`, description: "ประวัติซ่อมนี้จะหายจากระบบและกู้คืนไม่ได้", confirmLabel: "ลบถาวร", tone: "destructive" }))) return;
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
      {confirmDialog}
      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <ScrollText className="h-3.5 w-3.5" /> รายละเอียด
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${NX_DLG} max-h-[88dvh] max-w-xl overflow-y-auto p-0`}>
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
            <FactGrid>
              <Fact Icon={Store} label="ร้าน/ศูนย์" value={ticket.vendorName} />
              {ticket.status === "returned" ? (
                <Fact Icon={Receipt} label="ค่าซ่อม" value={ticket.cost != null ? formatCurrency(ticket.cost) : "-"} emphasize />
              ) : (
                <Fact Icon={Receipt} label="ค่าประมาณการ" value={ticket.estimatedCost != null ? formatCurrency(ticket.estimatedCost) : "-"} />
              )}
              <Fact Icon={ShieldCheck} label="เลขเคลม/RMA" value={ticket.claimRef} />
              <Fact Icon={User2} label="ช่างซ่อม" value={ticket.technicianName} />
            </FactGrid>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <LongTextCard Icon={Stethoscope} title="อาการที่แจ้ง" body={ticket.symptom} emptyText="ไม่ได้ระบุอาการ" accent="border-l-amber-500/60" />
              <LongTextCard Icon={Wrench} title="ผลการซ่อม / สิ่งที่ทำ" body={ticket.resolution} emptyText="ยังไม่ได้บันทึกผลการซ่อม" accent="border-l-emerald-500/60" />
            </div>

            <RepairTracker ticket={ticket} />
            <MetaFooter Icon={Hash} name={ticket.createdByName} email={ticket.createdByEmail} date={ticket.createdAt} />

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
                    <ImagePopupLink href={a.url} images={viewerImages(ticket.attachments)} className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                      {isPdf || !a.url
                        ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                        // eslint-disable-next-line @next/next/no-img-element
                        : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
                    </ImagePopupLink>
                    <button onClick={() => onRemove(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                      className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                      <X className="h-3 w-3" />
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
