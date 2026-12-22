"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BatteryMedium, Plus, Search, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { addTablet } from "@/lib/actions/tablets";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { formatDateTime } from "@/lib/utils";
import { sortTablets, TABLET_STATUS_LABEL, type TabletSortKey, type TabletStatus } from "@/lib/tablet/status.pure";
import type { TabletCardRow } from "@/lib/tablet/view-types";
import { TabletDetailDialog } from "./tablet-detail-dialog";

const STATUS_BADGE: Record<TabletStatus, "active" | "repair" | "destructive"> = { AVAILABLE: "active", PENDING: "repair", WAIT: "destructive" };
const STATUS_BAR: Record<TabletStatus, string> = { AVAILABLE: "bg-primary", PENDING: "bg-warm", WAIT: "bg-destructive" };

function AddTabletDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isDirty = open && (serial !== "" || name !== "" || brand !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const reset = () => { setSerial(""); setName(""); setBrand(""); setErr(null); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!serial.trim()) { setErr("กรุณากรอก Serial Number"); return; }
    setPending(true);
    const r = await addTablet({ serialNumber: serial, deviceName: name, brand });
    setPending(false);
    if (!r.success) { setErr(r.error ?? "เพิ่มเครื่องไม่สำเร็จ"); return; }
    toast.success("เพิ่มเครื่องใหม่แล้ว (สถานะ ว่าง)");
    reset(); onOpenChange(false); router.refresh();
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { onOpenChange(v); if (!v) reset(); }); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>เพิ่มเครื่อง Tablet ใหม่</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label="Serial Number" required error={err ?? undefined} id="f-serial"><Input value={serial} onChange={(e) => { setSerial(e.target.value); setErr(null); }} autoComplete="off" /></Field>
            <Field label="ชื่อเรียก" hint="ไม่บังคับ"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="ยี่ห้อ" hint="ไม่บังคับ"><Input value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
            <p className="text-xs text-muted-foreground">เครื่องที่เปิดแอปควบคุมบนเครื่องครั้งแรกจะถูกเพิ่มเข้ามาเองอัตโนมัติ ไม่ต้องกรอกที่นี่</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { onOpenChange(v); reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>เพิ่มเครื่อง</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

export function TabletStatusGrid({ cards, canWrite, canCreate, isAdmin, fcmReady }: {
  cards: TabletCardRow[]; canWrite: boolean; canCreate: boolean; isAdmin: boolean; fcmReady: boolean;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | TabletStatus>("all");
  const [sort, setSort] = useState<TabletSortKey>("number_asc");
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const counts = useMemo(() => ({
    all: cards.length,
    AVAILABLE: cards.filter((c) => c.status === "AVAILABLE").length,
    PENDING: cards.filter((c) => c.status === "PENDING").length,
    WAIT: cards.filter((c) => c.status === "WAIT").length,
  }), [cards]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = cards.filter((c) => (filter === "all" || c.status === filter) && (!term || [c.number, c.name, c.serialNumber, c.borrower].some((v) => v?.toLowerCase().includes(term))));
    return sortTablets(list, sort);
  }, [cards, q, filter, sort]);

  const open = cards.find((c) => c.id === openId) ?? null;
  const chips: { key: "all" | TabletStatus; label: string }[] = [
    { key: "all", label: "ทั้งหมด" }, { key: "AVAILABLE", label: "ว่าง" }, { key: "PENDING", label: "ใช้งานอยู่" }, { key: "WAIT", label: "รอตรวจสอบ" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเลขเครื่อง ชื่อ S/N ผู้เบิก" className="pl-9" aria-label="ค้นหา Tablet" />
        </div>
        <Select value={sort} onChange={(e) => setSort(e.target.value as TabletSortKey)} aria-label="เรียงลำดับ" className="w-48">
          <option value="number_asc">หมายเลข น้อย → มาก</option>
          <option value="number_desc">หมายเลข มาก → น้อย</option>
          <option value="status">ตามสถานะ</option>
        </Select>
        {canCreate && <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" aria-hidden="true" />เพิ่มเครื่อง</Button>}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="กรองตามสถานะ">
        {chips.map((c) => (
          <button key={c.key} type="button" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}
            className={`neb-pill min-h-11 sm:min-h-0 ${filter === c.key ? "is-active" : ""}`}>
            {c.label} <span className="tabular-nums opacity-70">{counts[c.key]}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Smartphone className="h-8 w-8" />} title={cards.length === 0 ? "ยังไม่มีเครื่อง Tablet ในระบบ" : "ไม่พบเครื่องที่ตรงกับตัวกรอง"} description={cards.length === 0 ? "เพิ่มเครื่องด้วยปุ่ม “เพิ่มเครื่อง” หรือเปิดแอปควบคุมบนเครื่องเพื่อให้ลงทะเบียนเอง" : undefined} />
      ) : (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
          {rows.map((c) => (
            <li key={c.id} className="min-w-0">
              <button type="button" onClick={() => setOpenId(c.id)} className="surface relative block min-h-11 w-full overflow-hidden rounded-2xl p-4 pl-5 text-left transition-colors hover:bg-foreground/[0.03]" aria-label={`เปิดรายละเอียด Tablet ${c.number} สถานะ ${TABLET_STATUS_LABEL[c.status]}`}>
                <span className={`absolute inset-y-0 left-0 w-1.5 ${STATUS_BAR[c.status]}`} aria-hidden="true" />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-base font-semibold">{c.number}</div>
                    <div className="truncate text-xs text-muted-foreground">{c.name ?? c.serialNumber ?? "-"}</div>
                  </div>
                  <Badge variant={STATUS_BADGE[c.status]} className="shrink-0">{TABLET_STATUS_LABEL[c.status]}</Badge>
                </div>
                {c.status === "PENDING" && (
                  <p className="mt-2 min-w-0 break-words text-xs">
                    <span className="text-muted-foreground">ผู้เบิก: </span>{c.borrower}
                    {c.dueDate && <span className={c.overdue ? "ml-1 font-medium text-destructive" : "ml-1 text-muted-foreground"}>· คืน {c.dueDate}{c.overdue ? " (เลยกำหนด)" : ""}</span>}
                  </p>
                )}
                {c.status === "WAIT" && c.problem && <p className="mt-2 line-clamp-3 break-words text-xs text-destructive">ปัญหา: {c.problem}</p>}
                <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><BatteryMedium className="h-3.5 w-3.5" aria-hidden="true" />{c.device?.batteryLevel != null ? `${c.device.batteryLevel}%` : "-"}</span>
                  <span className="min-w-0 truncate">{c.device?.lastCheckinAt ? `เช็คอิน ${formatDateTime(c.device.lastCheckinAt)}` : "ยังไม่เคยเช็คอิน"}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <TabletDetailDialog key={open?.id ?? "none"} tablet={open} open={open != null} onOpenChange={(o) => { if (!o) setOpenId(null); }} canWrite={canWrite} isAdmin={isAdmin} fcmReady={fcmReady} />
      <AddTabletDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
