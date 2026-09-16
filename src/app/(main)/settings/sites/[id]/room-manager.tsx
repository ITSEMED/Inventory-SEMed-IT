"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { createRoomForSite } from "@/lib/actions/site-rooms";
import { createFloor, updateRoom, deleteRoom } from "@/lib/actions/floorplan";
import { ROOM_KIND_OPTIONS, ROOM_ACCENT_OPTIONS } from "@/app/(main)/network/floorplan/floor-config";

export type RoomManagerRoom = { id: number; label: string | null; kind: string | null; accent: string | null; assignable: boolean; assetCount: number };
export type RoomManagerFloor = { id: number; floorNo: number; name: string; rooms: RoomManagerRoom[] };

const NEW_FLOOR = "__new__";

/**
 * จัดการห้อง (FloorRoom) จากหน้า Settings > Sites — ทางเลือกที่ง่ายกว่าการวาดผังกราฟิกที่
 * /network/floorplan (พิมพ์ชื่อ เลือกชั้น กด "เพิ่ม") ห้องที่เพิ่มจากที่นี่ยังเป็นตาราง FloorRoom
 * เดียวกัน จึงไปโผล่ในตัวแก้ผังกราฟิกด้วย (เป็นกล่อง placeholder ตำแหน่งกริดอัตโนมัติ — ลากปรับ
 * ตำแหน่งจริงทีหลังได้ที่ /network/floorplan) และดึงมาใช้อัตโนมัติในทุกจุดที่อ้างอิงห้อง (เช่น
 * ตัวเลือกห้องตอนกำหนดที่อยู่ให้อุปกรณ์ — src/lib/actions/asset-room.ts)
 */
export function RoomManager({ siteId, floors }: { siteId: number; floors: RoomManagerFloor[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const [label, setLabel] = useState("");
  const [kind, setKind] = useState("room");
  const [accent, setAccent] = useState("");
  const [assignable, setAssignable] = useState(true);
  const [floorId, setFloorId] = useState(floors[0] ? String(floors[0].id) : "");
  const [newFloorName, setNewFloorName] = useState("");
  // ชนิด/สี มีผลแค่กับตัวแก้ผังกราฟิกที่ /network/floorplan (หน้าตา/ไอคอนบนแผนที่) ไม่เกี่ยวกับตอนเลือก
  // ห้องในฟอร์มอุปกรณ์เลย — ซ่อนไว้เป็นค่าเริ่มต้นกันช่องที่ไม่เกี่ยวข้องกับ 90% ของการใช้งานจริงมาถ่วง
  // เวลาเพิ่มห้องทีละหลายห้อง (ผู้ใช้แจ้งว่าฟีเจอร์นี้ใช้งานยาก 2569-09-02)
  const [showGraphics, setShowGraphics] = useState(false);

  useEffect(() => {
    if (floors.length && !floors.some((f) => String(f.id) === floorId)) setFloorId(String(floors[0].id));
  }, [floors, floorId]);

  function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) { toast.error("กรุณากรอกชื่อห้อง"); return; }
    if (floorId === NEW_FLOOR && !newFloorName.trim()) { toast.error("กรุณากรอกชื่อชั้นใหม่"); return; }
    start(async () => {
      let targetFloorId: number | null = floors.length ? Number(floorId) : null;
      if (floorId === NEW_FLOOR) {
        const f = await createFloor(siteId, newFloorName);
        if (!f.success || !f.id) { toast.error(f.error ?? "สร้างชั้นไม่สำเร็จ"); return; }
        targetFloorId = f.id;
      }
      const r = await createRoomForSite({ siteId, floorId: targetFloorId, label, kind, accent: accent || null, assignable });
      if (!r.success) { toast.error(r.error ?? "เพิ่มห้องไม่สำเร็จ"); return; }
      toast.success(`เพิ่มห้อง "${label.trim()}" แล้ว`);
      setLabel(""); setNewFloorName("");
      router.refresh();
    });
  }

  function renameRoom(id: number, next: string, prev: string | null) {
    if (next === (prev ?? "")) return;
    start(async () => {
      const r = await updateRoom(id, { label: next });
      if (!r.success) toast.error(r.error ?? "แก้ไขไม่สำเร็จ"); else router.refresh();
    });
  }
  function changeRoom(id: number, patch: { kind?: string; accent?: string; assignable?: boolean }) {
    start(async () => {
      const r = await updateRoom(id, patch);
      if (!r.success) toast.error(r.error ?? "แก้ไขไม่สำเร็จ"); else router.refresh();
    });
  }

  async function removeRoom(room: RoomManagerRoom) {
    const ok = await confirm({
      title: `ลบห้อง "${room.label ?? "-"}"?`,
      description: room.assetCount > 0
        ? `ห้องนี้มีอุปกรณ์ ${room.assetCount} ชิ้นผูกอยู่ — เมื่อลบแล้วอุปกรณ์เหล่านี้จะกลายเป็น "ยังไม่ระบุห้อง" (ตัวอุปกรณ์เองไม่ถูกลบ)`
        : "การลบนี้ไม่สามารถย้อนกลับได้",
      tone: "destructive",
      confirmLabel: "ลบห้อง",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteRoom(room.id);
      if (!r.success) toast.error(r.error ?? "ลบไม่สำเร็จ"); else { toast.success("ลบห้องแล้ว"); router.refresh(); }
    });
  }

  return (
    <div className="space-y-4">
      {floors.length === 0 && (
        <p className="text-xs text-muted-foreground">ยังไม่มีชั้น — ห้องแรกที่เพิ่มจะสร้าง "ชั้น 1" ให้อัตโนมัติ</p>
      )}

      {floors.length === 0 ? null : (
        <div className="space-y-3">
          {floors.map((floor) => (
            <div key={floor.id} className="space-y-1.5">
              <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                ชั้น {floor.floorNo} · {floor.name} ({floor.rooms.length} ห้อง)
              </p>
              {floor.rooms.length === 0 ? (
                <p className="text-xs text-muted-foreground">ยังไม่มีห้องในชั้นนี้</p>
              ) : (
                <div className="space-y-1">
                  {floor.rooms.map((room) => (
                    <RoomRow key={room.id} room={room} pending={pending} showGraphics={showGraphics}
                      onRename={(next) => renameRoom(room.id, next, room.label)}
                      onChange={(patch) => changeRoom(room.id, patch)}
                      onDelete={() => removeRoom(room)} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* จำนวนช่องในแถวแปรผัน (ชั้น/ชื่อชั้นใหม่โผล่แค่บางเงื่อนไข) — ใช้ grid แบบ auto-fit แทน column
          template ตายตัว กันช่อง checkbox/ปุ่มกระเด็นไปอยู่แถวใหม่แบบเยื้องไม่ตรงคอลัมน์เดิม (บั๊กที่เจอ
          ตอนรีวิว UI 2569-09-01: template 5 คอลัมน์ แต่บางทีมีถึง 6-7 ช่อง) */}
      <form onSubmit={submitAdd} className="space-y-2 rounded-xl border border-dashed border-border p-3">
        <p className="text-2xs text-muted-foreground">
          พิมพ์ชื่อห้องแล้วกด &quot;เพิ่มห้อง&quot; ได้เลย — ห้องที่เพิ่มจะไปโผล่เป็นตัวเลือกในฟอร์มเพิ่ม/แก้ไขอุปกรณ์ทันที
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="ชื่อห้อง"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="เช่น ห้องเซิร์ฟเวอร์" /></Field>
          {floors.length > 0 && (
            <Field label="ชั้น">
              <Select value={floorId} onChange={(e) => setFloorId(e.target.value)}>
                {floors.map((f) => <option key={f.id} value={f.id}>ชั้น {f.floorNo} · {f.name}</option>)}
                <option value={NEW_FLOOR}>+ เพิ่มชั้นใหม่…</option>
              </Select>
            </Field>
          )}
          {floorId === NEW_FLOOR && floors.length > 0 && (
            <Field label="ชื่อชั้นใหม่"><Input value={newFloorName} onChange={(e) => setNewFloorName(e.target.value)} placeholder="เช่น ชั้น 3" /></Field>
          )}
        </div>

        {/* ชนิด/สี มีผลแค่กับหน้าตาบนตัวแก้ผังกราฟิก (/network/floorplan) ซ่อนไว้เป็นค่าเริ่มต้นเพื่อไม่ให้
            ช่องที่ไม่เกี่ยวกับการเลือกห้องในฟอร์มอุปกรณ์มาถ่วงเวลาตอนเพิ่มห้องทีละหลายห้อง */}
        {showGraphics && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="ชนิด (ผังกราฟิก)">
              <Select value={kind} onChange={(e) => setKind(e.target.value)}>
                {ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
              </Select>
            </Field>
            <Field label="สี/ป้าย (ผังกราฟิก)">
              <Select value={accent} onChange={(e) => setAccent(e.target.value)}>
                {ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
              </Select>
            </Field>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={assignable} onChange={(e) => setAssignable(e.target.checked)} />
              เก็บอุปกรณ์ได้
            </label>
            <button type="button" onClick={() => setShowGraphics((v) => !v)}
              className="flex items-center gap-1 text-2xs text-muted-foreground underline decoration-dotted underline-offset-2 hover:text-foreground">
              <Settings2 className="h-3 w-3" />
              {showGraphics ? "ซ่อนตัวเลือกผังกราฟิก" : "ตัวเลือกผังกราฟิก (ไม่บังคับ)"}
            </button>
          </div>
          <Button type="submit" variant="primary" size="sm" loading={pending} className="gap-1.5"><Plus className="h-3.5 w-3.5" /> เพิ่มห้อง</Button>
        </div>
      </form>

      {confirmDialog}
    </div>
  );
}

function RoomRow({ room, pending, showGraphics, onRename, onChange, onDelete }: {
  room: RoomManagerRoom;
  pending: boolean;
  showGraphics: boolean;
  onRename: (next: string) => void;
  onChange: (patch: { kind?: string; accent?: string; assignable?: boolean }) => void;
  onDelete: () => void;
}) {
  const [label, setLabel] = useState(room.label ?? "");
  useEffect(() => { setLabel(room.label ?? ""); }, [room.label]);

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 p-2">
      <Input value={label} aria-label="ชื่อห้อง" onChange={(e) => setLabel(e.target.value)}
        onBlur={() => onRename(label)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="h-8 min-w-0 flex-1 text-xs" />
      {showGraphics && (
        <>
          <Select value={room.kind ?? "room"} aria-label="ชนิดห้อง" onChange={(e) => onChange({ kind: e.target.value })} className="h-8 w-32 text-xs">
            {ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
          </Select>
          <Select value={room.accent ?? ""} aria-label="สีห้อง" onChange={(e) => onChange({ accent: e.target.value })} className="h-8 w-28 text-xs">
            {ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
          </Select>
        </>
      )}
      <label className="flex shrink-0 items-center gap-1 text-2xs text-muted-foreground">
        <input type="checkbox" checked={room.assignable} onChange={(e) => onChange({ assignable: e.target.checked })} />
        เก็บอุปกรณ์ได้
      </label>
      <span className="shrink-0 text-2xs text-muted-foreground">{room.assetCount} อุปกรณ์</span>
      <button type="button" onClick={onDelete} disabled={pending} aria-label={`ลบห้อง ${room.label ?? ""}`} title="ลบห้องนี้"
        className="shrink-0 rounded-md p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-50">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
