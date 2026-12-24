"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BatteryMedium, Plus, Search, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { addTablet } from "@/lib/actions/tablets";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { nextTabletName, sortTablets, tabletDisplayName, TABLET_STATUS_LABEL, type TabletSortKey, type TabletStatus } from "@/lib/tablet/status.pure";
import type { TabletCardRow } from "@/lib/tablet/view-types";
import { TabletDetailDialog } from "./tablet-detail-dialog";

const STATUS_TONE: Record<TabletStatus, { dot: string; badge: string; card: string }> = {
  AVAILABLE: { dot: "bg-primary", badge: "border-primary/30 bg-primary/10 text-primary", card: "hover:border-primary/50" },
  PENDING: { dot: "bg-warm", badge: "border-warm/30 bg-warm/10 text-warm", card: "hover:border-warm/50" },
  WAIT: { dot: "bg-destructive", badge: "border-destructive/30 bg-destructive/10 text-destructive", card: "hover:border-destructive/50" },
};

/** "5 นาทีที่แล้ว" แบบสั้น — now รับจากผู้เรียก ห้ามเรียก Date.now() ตอน render (hydration) */
function ago(iso: string, nowMs: number): string {
  const m = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 60_000));
  if (m < 1) return "เมื่อครู่";
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 60 * 24) return `${Math.round(m / 60)} ชม.ที่แล้ว`;
  return `${Math.round(m / 1440)} วันที่แล้ว`;
}

function AddTabletDialog({ open, onOpenChange, suggestedName }: { open: boolean; onOpenChange: (o: boolean) => void; suggestedName: string }) {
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
            <Field label="Tablet Name" hint={`เว้นว่าง = ใช้ ${suggestedName} (เลขถัดไปที่ว่าง)`}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={suggestedName} maxLength={30} autoComplete="off" /></Field>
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

export function TabletStatusGrid({ cards, nowMs, canWrite, canCreate, isAdmin, fcmReady }: {
  /** เวลาปัจจุบันจาก server — ห้ามเรียก Date.now() ตอน render ฝั่ง client (hydration) */
  nowMs: number; cards: TabletCardRow[]; canWrite: boolean; canCreate: boolean; isAdmin: boolean; fcmReady: boolean;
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
    const list = cards.filter((c) => (filter === "all" || c.status === filter) && (!term || [c.number, c.name, c.serialNumber, c.borrower, c.brand].some((v) => v?.toLowerCase().includes(term))));
    return sortTablets(list, sort);
  }, [cards, q, filter, sort]);

  const open = cards.find((c) => c.id === openId) ?? null;
  const chips: { key: "all" | TabletStatus; label: string; dot?: string }[] = [
    { key: "all", label: "ทั้งหมด" },
    { key: "AVAILABLE", label: "ว่าง", dot: STATUS_TONE.AVAILABLE.dot },
    { key: "PENDING", label: "ใช้งานอยู่", dot: STATUS_TONE.PENDING.dot },
    { key: "WAIT", label: "รอตรวจสอบ", dot: STATUS_TONE.WAIT.dot },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา Tablet Name (เช่น 05) S/N ผู้เบิก" className="pl-9" aria-label="ค้นหา Tablet" />
        </div>
        <Select value={sort} onChange={(e) => setSort(e.target.value as TabletSortKey)} aria-label="เรียงลำดับ" className="w-48">
          <option value="number_asc">Tablet Name น้อย → มาก</option>
          <option value="number_desc">Tablet Name มาก → น้อย</option>
          <option value="status">ตามสถานะ</option>
        </Select>
        {canCreate && <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" aria-hidden="true" />เพิ่มเครื่อง</Button>}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="กรองตามสถานะ">
        {chips.map((c) => (
          <button key={c.key} type="button" aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}
            className={`flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-1.5 text-sm font-medium tracking-tight transition-colors sm:min-h-0 ${filter === c.key ? "neb-pill-active" : "neb-pill"}`}>
            {c.dot && <span className={`h-2 w-2 rounded-full ${c.dot}`} aria-hidden="true" />}
            {c.label}
            <span className={`rounded-md px-1.5 py-0.5 text-xs tabular-nums ${filter === c.key ? "bg-primary/20" : "bg-muted"}`}>{counts[c.key]}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<Smartphone className="h-8 w-8" />} title={cards.length === 0 ? "ยังไม่มีเครื่อง Tablet ในระบบ" : "ไม่พบเครื่องที่ตรงกับตัวกรอง"} description={cards.length === 0 ? "เพิ่มเครื่องด้วยปุ่ม “เพิ่มเครื่อง” หรือเปิดแอปควบคุมบนเครื่องเพื่อให้ลงทะเบียนเอง" : undefined} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))]">
          {rows.map((c) => {
            const tone = STATUS_TONE[c.status];
            const title = tabletDisplayName(c.name, c.number);
            const subtitle = [c.name?.trim() ? c.number : null, c.serialNumber].filter(Boolean).join(" · ");
            const online = c.device?.lastCheckinAt ?? null;
            return (
              <li key={c.id} className="min-w-0">
                <button type="button" onClick={() => setOpenId(c.id)}
                  className={`surface block min-h-11 w-full rounded-2xl p-4 text-left transition-colors hover:bg-foreground/[0.03] ${tone.card}`}
                  aria-label={`เปิดรายละเอียด Tablet ${title} สถานะ ${TABLET_STATUS_LABEL[c.status]}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-lg font-semibold leading-tight tracking-tight">{title}</div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle || "-"}</div>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${tone.badge}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
                      {TABLET_STATUS_LABEL[c.status]}
                    </span>
                  </div>
                  {c.status === "PENDING" && (
                    <p className="mt-3 min-w-0 break-words rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
                      <span className="text-muted-foreground">ผู้เบิก </span><span className="font-medium">{c.borrower}</span>
                      {c.dueDate && <span className={c.overdue ? "ml-1 font-medium text-destructive" : "ml-1 text-muted-foreground"}>· คืน {c.dueDate}{c.overdue ? " (เลยกำหนด)" : ""}</span>}
                    </p>
                  )}
                  {c.status === "WAIT" && c.problem && <p className="mt-3 line-clamp-2 break-words rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">ปัญหา: {c.problem}</p>}
                  {/* เครื่องที่ยังไม่เคยเชื่อมต่อแอปควบคุม ไม่ต้องมีบรรทัดนี้ (เดิมซ้ำเป็นสิบๆ ใบจนรก) — ดูได้ในหน้ารายละเอียด */}
                  {c.device && (
                    <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                      {c.device.batteryLevel != null && <span className="inline-flex items-center gap-1"><BatteryMedium className="h-3.5 w-3.5" aria-hidden="true" />{c.device.batteryLevel}%</span>}
                      <span className="min-w-0 truncate">{online ? `เช็คอิน ${ago(online, nowMs)}` : "ยังไม่เคยเช็คอิน"}</span>
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <TabletDetailDialog key={open?.id ?? "none"} tablet={open} open={open != null} onOpenChange={(o) => { if (!o) setOpenId(null); }} canWrite={canWrite} isAdmin={isAdmin} fcmReady={fcmReady} />
      <AddTabletDialog open={adding} onOpenChange={setAdding} suggestedName={nextTabletName(cards.map((c) => c.name))} />
    </div>
  );
}
