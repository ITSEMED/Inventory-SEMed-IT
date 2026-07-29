"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X, Circle, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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

// พรีเซ็ตขนาดสวิตช์ — 28 = 24 Gigabit + 4 SFP (เช่น Ruijie RG-NBS3100-24GT4SFP ที่ใช้งานจริงในองค์กร)
// ผังจะเว้นช่องว่างเล็กๆ ก่อนพอร์ต SFP 4 ตัวสุดท้าย ให้เหมือนหน้าตาสวิตช์จริง แยกจากพอร์ต RJ45 ชัดเจน
const PORT_PRESETS = [
  { value: 24, label: "24 พอร์ต" },
  { value: 28, label: "24 + 4 SFP" },
  { value: 48, label: "48 พอร์ต" },
];

export function PortPanel({
  switchAssetId, switchLabel, portCount, ports, assets,
}: {
  switchAssetId: number; switchLabel: string; portCount: number; ports: PortInfo[]; assets: AssetOption[];
}) {
  const router = useRouter();
  const [editingPort, setEditingPort] = useState<number | null>(null);
  const [gridSize, setGridSize] = useState(portCount);
  const [pending, start] = useTransition();

  const byNumber = new Map(ports.map((p) => [p.portNumber, p]));
  const cells = Array.from({ length: gridSize }, (_, i) => i + 1).map((n) => byNumber.get(n) ?? {
    portNumber: n, label: null, wallJack: null, roomLabel: null, connectedAssetId: null, connectedAssetLabel: null, status: "empty" as NetworkPortStatus, notes: null,
  });

  const sfpStartsAt = gridSize === 28 ? 25 : null;
  const editing = editingPort != null ? cells.find((c) => c.portNumber === editingPort) ?? null : null;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-sm">ผังพอร์ต — {switchLabel}</CardTitle>
        <div className="flex gap-1 text-2xs">
          {PORT_PRESETS.map((p) => (
            <button key={p.value} type="button" onClick={() => setGridSize(p.value)}
              className={`rounded-md border px-2 py-0.5 font-medium ${gridSize === p.value ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3 text-2xs text-muted-foreground">
          {Object.entries(STATUS_META).map(([k, m]) => (
            <span key={k} className="flex items-center gap-1"><m.Icon className="h-3 w-3" aria-hidden="true" /> {m.label}</span>
          ))}
        </div>

        {/* กริดเลียนแบบหน้าปัดสวิตช์จริง: แถวเดียว 12 คอลัมน์ (ห่อบรรทัดอัตโนมัติ) — พอร์ต SFP แยกกลุ่มด้วยเส้นคั่น */}
        <div className="flex flex-wrap gap-1.5">
          {cells.map((c) => {
            const isSfp = sfpStartsAt != null && c.portNumber >= sfpStartsAt;
            const isFirstSfp = isSfp && c.portNumber === sfpStartsAt;
            const meta = STATUS_META[c.status];
            return (
              <button
                key={c.portNumber}
                type="button"
                onClick={() => setEditingPort(c.portNumber)}
                title={c.roomLabel ? `${c.portNumber}: ${c.roomLabel}` : `พอร์ต ${c.portNumber}`}
                aria-label={`พอร์ต ${c.portNumber} — ${meta.label}${c.roomLabel ? ` · ${c.roomLabel}` : ""}`}
                style={isFirstSfp ? { marginLeft: "0.5rem" } : undefined}
                className={`relative flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-md border text-2xs font-medium transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${meta.cls} ${
                  isSfp ? "rounded-full" : ""
                } ${editingPort === c.portNumber ? "ring-2 ring-primary" : ""}`}
              >
                <meta.Icon className="h-3 w-3" aria-hidden="true" />
                {c.portNumber}
              </button>
            );
          })}
        </div>
        {sfpStartsAt != null && (
          <p className="-mt-2 text-2xs text-muted-foreground">พอร์ตกลม = SFP uplink (25-{gridSize})</p>
        )}

        {editing && (
          <div className="space-y-3 rounded-xl border border-border bg-foreground/[0.02] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">พอร์ตที่ {editing.portNumber}</p>
              <button type="button" onClick={() => setEditingPort(null)} aria-label="ปิด" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <PortEditForm
              key={editing.portNumber}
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

        {/* ตารางรายละเอียด — ใส่ข้อมูล wall jack/ห้อง/เครื่องปลายทางเต็มๆ ที่ยัดในกริดเล็กๆ ไม่ได้ */}
        <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="py-1.5 pl-3 pr-2">#</th>
                <th className="py-1.5 pr-2">ป้ายกำกับ</th>
                <th className="py-1.5 pr-2">Wall Jack</th>
                <th className="py-1.5 pr-2">ห้อง/สถานที่</th>
                <th className="py-1.5 pr-2">เครื่องปลายทาง</th>
                <th className="py-1.5 pr-3">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {cells.map((c) => (
                <tr
                  key={c.portNumber}
                  onClick={() => setEditingPort(c.portNumber)}
                  className={`cursor-pointer border-t border-border/50 hover:bg-muted/40 ${editingPort === c.portNumber ? "bg-primary/5" : ""}`}
                >
                  <td className="py-1.5 pl-3 pr-2 tabular-nums text-muted-foreground">{c.portNumber}</td>
                  <td className="py-1.5 pr-2">{c.label ?? "-"}</td>
                  <td className="py-1.5 pr-2">{c.wallJack ?? "-"}</td>
                  <td className="py-1.5 pr-2">{c.roomLabel ?? "-"}</td>
                  <td className="py-1.5 pr-2 text-muted-foreground">{c.connectedAssetLabel ?? "-"}</td>
                  <td className="py-1.5 pr-3">
                    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-2xs ${STATUS_META[c.status].cls}`}>
                      {(() => { const Icon = STATUS_META[c.status].Icon; return <Icon className="h-3 w-3" aria-hidden="true" />; })()}
                      {STATUS_META[c.status].label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function PortEditForm({ port, assets, pending, onSave }: {
  port: PortInfo; assets: AssetOption[]; pending: boolean;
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
