"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Network, X, Circle, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { upsertNetworkPort } from "@/lib/actions/racks";
import type { NetworkPortStatus } from "@prisma/client";

export type PortInfo = {
  portNumber: number;
  label: string | null;
  wallJack: string | null;
  roomLabel: string | null;
  connectedAssetId: number | null;
  connectedAssetLabel: string | null;
  status: NetworkPortStatus;
  notes: string | null;
};

type AssetOption = { id: number; assetId: string; label: string };

const STATUS_META: Record<NetworkPortStatus, { label: string; cls: string; Icon: typeof Circle }> = {
  empty: { label: "ว่าง", cls: "border-border bg-muted/40 text-muted-foreground", Icon: Circle },
  in_use: { label: "ใช้งานอยู่", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 },
  faulty: { label: "เสีย/มีปัญหา", cls: "border-red-500/40 bg-red-500/15 text-red-500", Icon: AlertTriangle },
};

export function PortGridDialog({
  switchAssetId, switchLabel, portCount, ports, assets, triggerLabel,
}: {
  switchAssetId: number; switchLabel: string; portCount: number; ports: PortInfo[]; assets: AssetOption[]; triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editingPort, setEditingPort] = useState<number | null>(null);
  const [gridSize, setGridSize] = useState(portCount);
  const [pending, start] = useTransition();

  const byNumber = new Map(ports.map((p) => [p.portNumber, p]));
  const cells = Array.from({ length: gridSize }, (_, i) => i + 1).map((n) => byNumber.get(n) ?? {
    portNumber: n, label: null, wallJack: null, roomLabel: null, connectedAssetId: null, connectedAssetLabel: null, status: "empty" as NetworkPortStatus, notes: null,
  });

  const editing = editingPort != null ? cells.find((c) => c.portNumber === editingPort) ?? null : null;

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Network className="h-3.5 w-3.5" aria-hidden="true" /> {triggerLabel ?? "ผังพอร์ต"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>ผังพอร์ต — {switchLabel}</DialogTitle></DialogHeader>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-3 text-2xs text-muted-foreground">
              {Object.entries(STATUS_META).map(([k, m]) => (
                <span key={k} className="flex items-center gap-1"><m.Icon className="h-3 w-3" aria-hidden="true" /> {m.label}</span>
              ))}
            </div>
            <div className="flex gap-1 text-2xs">
              {[24, 48].map((n) => (
                <button key={n} type="button" onClick={() => setGridSize(n)}
                  className={`rounded-md border px-2 py-0.5 font-medium ${gridSize === n ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
                  {n} พอร์ต
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
            {cells.map((c) => (
              <button
                key={c.portNumber}
                type="button"
                onClick={() => setEditingPort(c.portNumber)}
                title={c.roomLabel ? `${c.portNumber}: ${c.roomLabel}` : `พอร์ต ${c.portNumber}`}
                aria-label={`พอร์ต ${c.portNumber} — ${STATUS_META[c.status].label}${c.roomLabel ? ` · ${c.roomLabel}` : ""}`}
                className={`flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg border text-2xs font-medium transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${STATUS_META[c.status].cls}`}
              >
                {(() => { const Icon = STATUS_META[c.status].Icon; return <Icon className="h-3 w-3" aria-hidden="true" />; })()}
                {c.portNumber}
              </button>
            ))}
          </div>

          {editing && (
            <div className="mt-4 space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">พอร์ตที่ {editing.portNumber}</p>
                <button type="button" onClick={() => setEditingPort(null)} aria-label="ปิด" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>
              </div>
              <PortEditForm
                key={editing.portNumber}
                switchAssetId={switchAssetId}
                port={editing}
                assets={assets}
                pending={pending}
                onSave={(values) => {
                  start(async () => {
                    const r = await upsertNetworkPort({ switchAssetId, portNumber: editing.portNumber, ...values });
                    if (r.success) { toast.success("บันทึกแล้ว"); setEditingPort(null); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
                  });
                }}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PortEditForm({ port, assets, pending, onSave }: {
  switchAssetId: number; port: PortInfo; assets: AssetOption[]; pending: boolean;
  onSave: (v: { label: string | null; wallJack: string | null; roomLabel: string | null; connectedAssetId: number | null; status: NetworkPortStatus; notes: string | null }) => void;
}) {
  const [label, setLabel] = useState(port.label ?? "");
  const [wallJack, setWallJack] = useState(port.wallJack ?? "");
  const [roomLabel, setRoomLabel] = useState(port.roomLabel ?? "");
  const [status, setStatus] = useState<NetworkPortStatus>(port.status);
  const [notes, setNotes] = useState(port.notes ?? "");
  const [assetQuery, setAssetQuery] = useState(port.connectedAssetLabel ?? "");
  const [connectedAssetId, setConnectedAssetId] = useState<number | null>(port.connectedAssetId);

  const assetNames = assets.map((a) => `${a.assetId} · ${a.label}`);

  function onAssetQueryChange(v: string) {
    setAssetQuery(v);
    const match = assets.find((a) => `${a.assetId} · ${a.label}` === v);
    setConnectedAssetId(match?.id ?? null);
  }

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="ป้ายกำกับพอร์ต" hint="ไม่บังคับ"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        <Field label="สถานะ">
          <Select value={status} onChange={(e) => setStatus(e.target.value as NetworkPortStatus)}>
            <option value="empty">ว่าง</option>
            <option value="in_use">ใช้งานอยู่</option>
            <option value="faulty">เสีย/มีปัญหา</option>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Wall Jack" hint="เช่น ห้องตรวจ 3"><Input value={wallJack} onChange={(e) => setWallJack(e.target.value)} /></Field>
        <Field label="ห้อง/สถานที่" hint="ไม่บังคับ"><Input value={roomLabel} onChange={(e) => setRoomLabel(e.target.value)} /></Field>
      </div>
      <Field label="เครื่องปลายทาง" hint="ค้นหา Asset ID/ชื่อ — ไม่บังคับ">
        <Combobox value={assetQuery} onChange={onAssetQueryChange} options={assetNames} allowCreate={false} />
      </Field>
      <Field label="หมายเหตุ" hint="ไม่บังคับ"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex justify-end gap-2">
        <Button
          variant="primary" size="sm" loading={pending}
          onClick={() => onSave({ label: label || null, wallJack: wallJack || null, roomLabel: roomLabel || null, connectedAssetId, status, notes: notes || null })}
        >
          บันทึก
        </Button>
      </div>
    </div>
  );
}
