"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Settings2, Trash2 } from "lucide-react";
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
  const [errors, setErrors] = useState<{ label?: string; floor?: string; form?: string }>({});
  // ชนิด/สี มีผลแค่กับตัวแก้ผังกราฟิกที่ /network/floorplan (หน้าตา/ไอคอนบนแผนที่) ไม่เกี่ยวกับตอนเลือก
  // ห้องในฟอร์มอุปกรณ์เลย — ซ่อนไว้เป็นค่าเริ่มต้นกันช่องที่ไม่เกี่ยวข้องกับ 90% ของการใช้งานจริงมาถ่วง
  // เวลาเพิ่มห้องทีละหลายห้อง (ผู้ใช้แจ้งว่าฟีเจอร์นี้ใช้งานยาก 2569-09-02)
  const [showGraphics, setShowGraphics] = useState(false);

  useEffect(() => {
    if (floors.length && floorId !== NEW_FLOOR && !floors.some((f) => String(f.id) === floorId)) setFloorId(String(floors[0].id));
  }, [floors, floorId]);

  function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!label.trim()) errs.label = "กรุณากรอกชื่อห้อง";
    if (floorId === NEW_FLOOR && !newFloorName.trim()) errs.floor = "กรุณากรอกชื่อชั้นใหม่";
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    start(async () => {
      let targetFloorId: number | null = floors.length ? Number(floorId) : null;
      if (floorId === NEW_FLOOR) {
        const f = await createFloor(siteId, newFloorName);
        if (!f.success || !f.id) { setErrors({ floor: f.error ?? "สร้างชั้นไม่สำเร็จ" }); return; }
        targetFloorId = f.id;
      }
      const r = await createRoomForSite({ siteId, floorId: targetFloorId, label, kind, accent: accent || null, assignable });
      if (!r.success) { setErrors({ form: r.error ?? "เพิ่มห้องไม่สำเร็จ" }); router.refresh(); return; }
      toast.success(`เพิ่มห้อง "${label.trim()}" แล้ว`);
      setLabel(""); setNewFloorName("");
      if (floorId === NEW_FLOOR && targetFloorId != null) setFloorId(String(targetFloorId));
      router.refresh();
    });
  }

  function renameRoom(id: number, next: string, prev: string | null) {
    if (next === (prev ?? "")) return;
    start(async () => {
      const r = await updateRoom(id, { label: next });
      if (!r.success) toast.error(r.error ?? "แก้ไขไม่สำเร็จ"); else { toast.success("แก้ชื่อห้องแล้ว"); router.refresh(); }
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
    <>
      <div className="nxloc-acts">
        <p className="nxdm-note" style={{ flex: "1 1 280px" }}>
          แก้ชื่อห้องในช่องแล้วกด Enter หรือคลิกออกนอกช่อง = บันทึกทันที · ห้องที่เพิ่มจะเป็นตัวเลือกในฟอร์มอุปกรณ์ทันที
        </p>
        <button type="button" className="nxr-btn" aria-pressed={showGraphics} onClick={() => setShowGraphics((v) => !v)}>
          <Settings2 aria-hidden="true" />{showGraphics ? "ซ่อนชนิดและสีของผัง" : "แสดงชนิดและสีของผัง"}
        </button>
      </div>

      {floors.length === 0 && <p className="nxdm-note">ยังไม่มีชั้น — ห้องแรกที่เพิ่มจะสร้าง “ชั้น 1” ให้อัตโนมัติ</p>}

      {floors.map((floor) => (
        <div key={floor.id} className="nxloc-floor">
          <h3>ชั้น {floor.floorNo} · {floor.name} · {floor.rooms.length} ห้อง</h3>
          {floor.rooms.length === 0 ? (
            <p className="nxdm-note" style={{ padding: "8px 0", borderTop: "1px solid var(--nx-line)" }}>ยังไม่มีห้องในชั้นนี้</p>
          ) : floor.rooms.map((room) => (
            <RoomRow key={room.id} room={room} pending={pending} showGraphics={showGraphics}
              onRename={(next) => renameRoom(room.id, next, room.label)}
              onChange={(patch) => changeRoom(room.id, patch)}
              onDelete={() => removeRoom(room)} />
          ))}
        </div>
      ))}

      <form onSubmit={submitAdd} className="nxloc-add" noValidate>
        <div className="nxloc-grid c3">
          <label className="nxdm-fld" htmlFor="rm-label">ชื่อห้องใหม่
            <input id="rm-label" className="nxdm-in" value={label} onChange={(e) => { setLabel(e.target.value); if (errors.label) setErrors((p) => ({ ...p, label: undefined })); }} placeholder="เช่น ห้องเซิร์ฟเวอร์" aria-invalid={!!errors.label} aria-describedby={errors.label ? "rm-label-e" : undefined} />
            {errors.label && <span className="nxdm-err" id="rm-label-e">{errors.label}</span>}
          </label>
          {floors.length > 0 && (
            <label className="nxdm-fld" htmlFor="rm-floor">ชั้น
              <Select aria-label="ชั้น" id="rm-floor" className="nxdm-in" value={floorId} onChange={(e) => setFloorId(e.target.value)}>
                {floors.map((f) => <option key={f.id} value={f.id}>ชั้น {f.floorNo} · {f.name}</option>)}
                <option value={NEW_FLOOR}>+ เพิ่มชั้นใหม่…</option>
              </Select>
            </label>
          )}
          {floorId === NEW_FLOOR && floors.length > 0 && (
            <label className="nxdm-fld" htmlFor="rm-newfloor">ชื่อชั้นใหม่
              <input id="rm-newfloor" className="nxdm-in" value={newFloorName} onChange={(e) => { setNewFloorName(e.target.value); if (errors.floor) setErrors((p) => ({ ...p, floor: undefined })); }} placeholder="เช่น ชั้น 3" aria-invalid={!!errors.floor} aria-describedby={errors.floor ? "rm-newfloor-e" : undefined} />
              {errors.floor && <span className="nxdm-err" id="rm-newfloor-e">{errors.floor}</span>}
            </label>
          )}
          {/* ชนิด/สี มีผลแค่กับหน้าตาบนตัวแก้ผังกราฟิก (/network/floorplan) ซ่อนไว้เป็นค่าเริ่มต้น */}
          {showGraphics && (
            <>
              <label className="nxdm-fld" htmlFor="rm-kind">ชนิด (ผังกราฟิก)
                <Select aria-label="ชนิด (ผังกราฟิก)" id="rm-kind" className="nxdm-in" value={kind} onChange={(e) => setKind(e.target.value)}>
                  {ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
                </Select>
              </label>
              <label className="nxdm-fld" htmlFor="rm-accent">สี/ป้าย (ผังกราฟิก)
                <Select aria-label="สี/ป้าย (ผังกราฟิก)" id="rm-accent" className="nxdm-in" value={accent} onChange={(e) => setAccent(e.target.value)}>
                  {ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
                </Select>
              </label>
            </>
          )}
        </div>
        {errors.form && <p className="nxdm-err" role="alert">{errors.form}</p>}
        <div className="nxloc-acts">
          <label className="nxloc-ckl">
            <input type="checkbox" checked={assignable} onChange={(e) => setAssignable(e.target.checked)} />เก็บอุปกรณ์ได้
          </label>
          <button type="submit" className="nxr-btn pri sp" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}เพิ่มห้อง
          </button>
        </div>
      </form>

      {confirmDialog}
    </>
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
  const roomName = room.label ?? "(ไม่มีชื่อ)";

  return (
    <div className={`nxloc-room${showGraphics ? " g" : ""}`}>
      <input className="nxdm-in" value={label} aria-label={`ชื่อห้อง ${roomName}`} onChange={(e) => setLabel(e.target.value)}
        onBlur={() => onRename(label)}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setLabel(room.label ?? ""); }} />
      {showGraphics && (
        <>
          <Select className="nxdm-in" value={room.kind ?? "room"} aria-label={`ชนิดของห้อง ${roomName}`} onChange={(e) => onChange({ kind: e.target.value })}>
            {ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
          </Select>
          <Select className="nxdm-in" value={room.accent ?? ""} aria-label={`สีของห้อง ${roomName}`} onChange={(e) => onChange({ accent: e.target.value })}>
            {ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
          </Select>
        </>
      )}
      <label className="nxloc-ckl">
        <input type="checkbox" checked={room.assignable} disabled={pending} onChange={(e) => onChange({ assignable: e.target.checked })} />เก็บอุปกรณ์ได้
      </label>
      <span className="nxloc-cnt">{room.assetCount.toLocaleString()} อุปกรณ์</span>
      <button type="button" className="nxr-btn ico dng" onClick={onDelete} disabled={pending} aria-label={`ลบห้อง ${roomName}`} title="ลบห้องนี้">
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}
