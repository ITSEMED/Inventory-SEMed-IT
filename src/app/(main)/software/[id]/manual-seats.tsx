"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Mailbox, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/ui/use-confirm";
import { addLicenseManualSeat, deleteLicenseManualSeat } from "@/lib/actions/software";

export type ManualSeatLite = { id: number; label: string; note: string | null };

/**
 * ที่นั่งที่ไม่ใช่พนักงานและไม่ใช่เครื่องคอม — เช่น mailbox ส่วนกลางของแผนกใน M365
 * นับ "บวกเพิ่ม" จากที่ seatSource นับได้ (ดู lib/software/seat-usage.ts) รายการที่เพิ่มตรงนี้
 * จึงโผล่ในลิสต์ "การใช้ seat" ด้านบนด้วยทันที
 */
export function ManualSeats({ licenseId, seats }: { licenseId: number; seats: ManualSeatLite[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const add = () => {
    if (!label.trim()) { toast.error("กรุณาระบุชื่อหรืออีเมลที่ถือ seat นี้"); return; }
    start(async () => {
      const r = await addLicenseManualSeat(licenseId, label, note);
      if (r.ok) { toast.success("เพิ่มที่นั่งแล้ว"); setLabel(""); setNote(""); setOpen(false); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  // ถาม confirm ให้จบก่อนค่อย start transition — React 19 หน่วง setState ที่เปิด dialog
  // ถ้าเรียกข้างใน startTransition ปุ่มจะเงียบไปเฉยๆ โดยไม่มี error
  const remove = async (id: number, name: string) => {
    if (!(await confirm({ title: `ลบ "${name}" ออกจากรายการ?`, description: "จำนวน seat ที่ใช้จะลดลง 1", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteLicenseManualSeat(id);
      if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  return (
    <div className="space-y-2 border-t border-border pt-3">
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Mailbox className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          ที่นั่งที่บันทึกมือ
          {seats.length > 0 && <span className="rounded bg-primary/15 px-1 text-2xs text-primary tabular-nums">{seats.length}</span>}
        </p>
        <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => setOpen((v) => !v)}>
          {open ? <><X className="h-3.5 w-3.5" aria-hidden="true" /> ปิด</> : <><Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่ม</>}
        </Button>
      </div>
      <p className="text-2xs text-muted-foreground">
        สำหรับ seat ที่ไม่ใช่พนักงานและไม่ใช่เครื่องคอม เช่น mailbox ส่วนกลางของแผนก (hr@ · purchase@ · xray@)
        ซึ่งกิน license จริงแต่ไม่มีทางนับจากทะเบียนพนักงานได้
      </p>

      {open && (
        <div className="space-y-2 rounded-xl border border-border p-3">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="อีเมลหรือชื่อที่ถือ seat เช่น hr@semed.co.th" aria-label="ชื่อหรืออีเมลที่ถือ seat" />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ (ไม่บังคับ) เช่น เมลกลางแผนกบุคคล" aria-label="หมายเหตุ" />
          <Button size="sm" className="h-8 gap-1 text-xs" onClick={add} disabled={pending}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> เพิ่มที่นั่ง
          </Button>
        </div>
      )}

      {seats.length > 0 && (
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {seats.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-1.5 text-xs">
              <span className="min-w-0 truncate text-foreground">{s.label}</span>
              <span className="flex shrink-0 items-center gap-2">
                {s.note && <span className="text-2xs text-muted-foreground">{s.note}</span>}
                <button onClick={() => remove(s.id, s.label)} disabled={pending}
                  className="text-muted-foreground transition-colors hover:text-destructive" aria-label={`ลบ ${s.label}`} title="ลบ">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
