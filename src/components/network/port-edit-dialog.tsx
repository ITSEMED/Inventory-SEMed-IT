"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { AssetPicker, assetHitWhere } from "@/components/assets/asset-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { upsertNetworkPort } from "@/lib/actions/racks";
import { listPortRoomLabels } from "@/lib/actions/lookups";
import type { PortMode, PortStatus, RackPort } from "@/lib/racks/rack-view.pure";

/**
 * แก้ไขพอร์ตของสวิตช์ 1 พอร์ต — เปิดจากปุ่ม "แก้ไขพอร์ตนี้" / "บันทึกพอร์ต N" ในหน้าตู้ (nx-rack-detail.tsx)
 * เป็นหน้าต่าง ไม่ใช่ฟอร์มในหน้า: ช่องกรอกกลาง (Field/Select/Combobox/AssetPicker) ใช้ token ของธีมกลาง จึงต้องอยู่นอก .nasx
 * สถานะกับเครื่องปลายทางต้องสอดคล้องกัน — ฝั่ง server ล้างเครื่องปลายทางเองเมื่อสถานะไม่ใช่ "ใช้งานอยู่" (upsertNetworkPort)
 */
export function PortEditDialog({
  switchAssetPk, switchLabel, port, portKind, onClose,
}: {
  switchAssetPk: number; switchLabel: string; port: RackPort; portKind: string; onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [label, setLabel] = useState(port.label ?? "");
  const [wallJack, setWallJack] = useState(port.wallJack ?? "");
  const [roomLabel, setRoomLabel] = useState(port.roomLabel ?? "");
  const [status, setStatus] = useState<PortStatus>(port.status);
  const [portMode, setPortMode] = useState<PortMode | "">(port.portMode ?? "");
  const [vlanIds, setVlanIds] = useState(port.vlanIds ?? "");
  const [notes, setNotes] = useState(port.notes ?? "");
  // เครื่องปลายทาง: เก็บป้ายที่จะแสดงคู่กับ id (ค่าเดิมมาจาก port ค่าใหม่มาจากแถวที่เลือก ซึ่งมีสถานที่/แผนกให้ยืนยันว่าถูกเครื่อง)
  const initialConnected = port.connectedAssetId != null ? { id: port.connectedAssetId, text: port.connectedAssetLabel ?? String(port.connectedAssetId) } : null;
  const [connected, setConnected] = useState<{ id: number; text: string; where?: string } | null>(initialConnected);
  const [error, setError] = useState<string | null>(null);
  const [roomLabels, setRoomLabels] = useState<string[]>([]);
  useEffect(() => { listPortRoomLabels().then(setRoomLabels).catch(() => {}); }, []);

  const isDirty =
    label !== (port.label ?? "") || wallJack !== (port.wallJack ?? "") || roomLabel !== (port.roomLabel ?? "") || status !== port.status ||
    portMode !== (port.portMode ?? "") || vlanIds !== (port.vlanIds ?? "") || notes !== (port.notes ?? "") || (connected?.id ?? null) !== port.connectedAssetId;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const close = () => { if (!pending) void guardClose(false, onClose); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await upsertNetworkPort({
        switchAssetId: switchAssetPk, portNumber: port.portNumber,
        label: label || null, wallJack: wallJack || null, roomLabel: roomLabel || null, connectedAssetId: connected?.id ?? null,
        status, portMode: portMode || null, vlanIds: vlanIds || null, notes: notes || null,
      });
      if (!r.success) { setError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`บันทึกพอร์ต ${port.portNumber} แล้ว`);
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!v) close(); }}>
        <DialogContent className={NX_DIALOG}>
          <form onSubmit={submit} className="grid gap-3" noValidate>
            <DialogHeader>
              <DialogTitle>แก้ไขพอร์ต {port.portNumber}</DialogTitle>
              <DialogDescription>{portKind} · {switchLabel}</DialogDescription>
            </DialogHeader>
            {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            {/* จัดช่องเป็นสองคอลัมน์ให้หน้าต่างเตี้ยพอสำหรับจอสูง ~700px — ปุ่มบันทึกต้องเห็นโดยไม่ต้องเลื่อน */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Wall Jack" hint="เช่น ห้องตรวจ 3"><Input value={wallJack} onChange={(e) => setWallJack(e.target.value)} autoFocus /></Field>
              <Field label="ห้อง/สถานที่" hint="ไม่บังคับ"><Combobox value={roomLabel} onChange={setRoomLabel} options={roomLabels} placeholder="เลือก/พิมพ์ห้อง" /></Field>
              <Field label="สถานะ">
                <Select value={status} onChange={(e) => setStatus(e.target.value as PortStatus)}>
                  <option value="empty">ว่าง</option>
                  <option value="in_use">ใช้งานอยู่</option>
                  <option value="faulty">เสีย/มีปัญหา</option>
                </Select>
              </Field>
              <Field label="โหมดพอร์ต">
                <Select value={portMode} onChange={(e) => setPortMode(e.target.value as PortMode | "")}>
                  <option value="">ไม่ระบุ</option>
                  <option value="access">Access</option>
                  <option value="trunk">Trunk</option>
                  <option value="uplink">Uplink</option>
                  <option value="other">อื่นๆ</option>
                </Select>
              </Field>
            </div>
            <Field label="เครื่องปลายทาง" hint={connected ? undefined : status === "in_use" ? "ค้นหา Asset ID, ชื่อ, สถานที่, แผนก — ไม่บังคับ" : "บันทึกได้เฉพาะสถานะ “ใช้งานอยู่” — เลือกเครื่องแล้วสถานะจะเปลี่ยนให้เอง"}>
              {connected ? (
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground">{connected.text}</p>
                    {connected.where && <p className="mt-0.5 text-xs text-muted-foreground">{connected.where}</p>}
                  </div>
                  <button type="button" onClick={() => setConnected(null)} className="tap-target shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน/เอาออก</button>
                </div>
              ) : (
                <AssetPicker onPick={(a) => { setConnected({ id: a.id, text: `${a.assetId} · ${a.label}`, where: assetHitWhere(a) }); if (status === "empty") setStatus("in_use"); }} />
              )}
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="VLAN ID" hint={portMode === "trunk" ? "คั่นด้วยจุลภาค เช่น 10,20,30" : "เช่น 20"}>
                <Input value={vlanIds} onChange={(e) => setVlanIds(e.target.value)} />
              </Field>
              <Field label="ป้ายกำกับพอร์ต" hint="ไม่บังคับ"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
            </div>
            <Field label="หมายเหตุ"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ไม่บังคับ" /></Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึกพอร์ต {port.portNumber}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
