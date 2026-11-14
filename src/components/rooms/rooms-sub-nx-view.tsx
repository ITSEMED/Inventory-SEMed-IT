"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { assignAssetsToRoom, setAssetRoom } from "@/lib/actions/asset-room";
import { CLUE_KINDS, CLUE_LABEL, NO_DEPARTMENT, type ClueKind } from "@/lib/rooms/room-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-rooms.css";

/**
 * หน้าย่อยของ "อุปกรณ์ตามห้อง" ในธีม nx — /rooms/unassigned และ /rooms/[roomId]
 * แบบ: docs/mockups/rooms-sub-nx-minimal.html · กลุ่มเบาะแสของแต่ละแถวมาจาก placeAsset (lib/rooms/room-view.pure.ts)
 * ที่หน้า server คำนวณมาให้แล้ว ไฟล์นี้ไม่อ่านช่องสถานที่เอง
 */

export type RoomAssetRow = {
  /** id ในฐานข้อมูล (ใช้กับ setAssetRoom) */
  id: number;
  assetId: string;
  deviceName: string | null;
  /** ยี่ห้อ + รุ่น */
  model: string;
  category: string;
  serialNo: string | null;
  department: string | null;
  owner: string | null;
  location: string | null;
  /** ป้ายสถานะเมื่อไม่ใช่ "ใช้งาน" เช่น สำรอง */
  tag: string | null;
  kind: ClueKind;
  floorId: number | null;
  building: string | null;
};
export type RoomPick = { id: number; label: string; group: string };
export type FloorLabel = { id: number; label: string };

const PER_PAGE = 25;
const blank = (v: string | null) => !v || v.trim() === "" || v.trim() === "-";
/** 653 จาก 869 เครื่องไม่มีชื่อเครื่อง — ตัวตนของแถวจึงตกไปที่ ยี่ห้อ/รุ่น แล้วจึงหมวด */
const rowTitle = (r: RoomAssetRow) => (!blank(r.deviceName) ? r.deviceName! : r.model || r.category);
const rowSub = (r: RoomAssetRow) => (!blank(r.deviceName) ? [r.category, r.model].filter(Boolean).join(" · ") : r.model ? r.category : "");

const BackIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
);

function Head({ check, action }: { check?: ReactNode; action?: boolean }) {
  return (
    <thead>
      <tr>
        {check !== undefined && <th className="c-ck">{check}</th>}
        <th>รหัส</th><th>อุปกรณ์</th><th>แผนก / ผู้ถือครอง</th><th>ช่องสถานที่เดิม</th><th className="c-sn">S/N</th>
        {action && <th className="c-act"><span className="nx-sr">การทำรายการ</span></th>}
      </tr>
    </thead>
  );
}

function Row({ r, selected, onToggle, action }: { r: RoomAssetRow; selected?: boolean; onToggle?: () => void; action?: ReactNode }) {
  const sub = rowSub(r);
  return (
    <tr aria-selected={onToggle ? !!selected : undefined} style={onToggle ? undefined : { cursor: "default" }}
      onClick={onToggle ? (e) => { if (!(e.target as Element).closest("a, label, button, input")) onToggle(); } : undefined}>
      {onToggle && (
        <td className="c-ck">
          <label className="nxrm-box">
            <input type="checkbox" checked={!!selected} onChange={onToggle} aria-label={`เลือก ${r.assetId} ${rowTitle(r)}`} />
          </label>
        </td>
      )}
      <td className="c-id"><Link className="nxrm-id" href={`/assets/item/${r.assetId}`}>{r.assetId}</Link></td>
      <td className="c-dv nxrm-dv">
        <b>{rowTitle(r)}{r.tag && <span className="nxrm-sp">{r.tag}</span>}</b>
        {sub && <small>{sub}</small>}
      </td>
      <td className="c-who nxrm-who">
        <span>{r.department ?? <span className="nxrm-dim">{NO_DEPARTMENT}</span>}</span>
        {r.owner && <small>{r.owner}</small>}
      </td>
      <td className="c-loc">{blank(r.location) ? <span className="nxrm-dim">ไม่ได้กรอก</span> : r.location}</td>
      <td className="c-sn">{blank(r.serialNo) ? "" : r.serialNo}</td>
      {action && <td className="c-act">{action}</td>}
    </tr>
  );
}

function Pager({ page, pages, from, to, total, onPage, extra }: { page: number; pages: number; from: number; to: number; total: number; onPage: (p: number) => void; extra?: ReactNode }) {
  return (
    <div className="nxrm-tfoot">
      <span>{total ? `${from}–${to} จาก ${total} เครื่อง` : "0 เครื่อง"}{extra}</span>
      <span className="nxrm-pager">
        <button type="button" className="nxrm-pb" aria-disabled={page === 0} onClick={() => page > 0 && onPage(page - 1)}>ก่อนหน้า</button>
        <span>หน้า {page + 1} / {pages}</span>
        <button type="button" className="nxrm-pb" aria-disabled={page >= pages - 1} onClick={() => page < pages - 1 && onPage(page + 1)}>ถัดไป</button>
      </span>
    </div>
  );
}

function paged<T>(list: T[], page: number) {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const p = Math.min(page, pages - 1);
  return { pages, page: p, shown: list.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE), from: p * PER_PAGE + 1 };
}

const deptName = (r: RoomAssetRow) => r.department ?? NO_DEPARTMENT;

function toggle(set: Set<string>, id: string) {
  const next = new Set(set);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

/* ───────────── /rooms/unassigned ───────────── */

export function UnassignedNxView({ rows, floors, rooms, canAssign, initial }: {
  rows: RoomAssetRow[];
  floors: FloorLabel[];
  rooms: RoomPick[];
  canAssign: boolean;
  initial: { kind: ClueKind | null; floorId: number | null; building: string | null };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<ClueKind | "all">(initial.kind ?? "all");
  const [floorId, setFloorId] = useState<number | null>(initial.floorId);
  const [building, setBuilding] = useState<string | null>(initial.building);
  const [dept, setDept] = useState("");
  const [q, setQ] = useState("");
  const [pageNo, setPageNo] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [room, setRoom] = useState("");
  const [roomErr, setRoomErr] = useState("");

  const kindCount = useMemo(() => {
    const c = Object.fromEntries(CLUE_KINDS.map((k) => [k, 0])) as Record<ClueKind, number>;
    for (const r of rows) c[r.kind]++;
    return c;
  }, [rows]);
  const floorChips = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of rows) if (r.kind === "floor" && r.floorId != null) m.set(r.floorId, (m.get(r.floorId) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const buildingChips = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.kind === "building" && r.building) m.set(r.building, (m.get(r.building) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const depts = useMemo(() => [...new Set(rows.map((r) => r.department).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b, "th")), [rows]);
  const floorLabel = (id: number) => floors.find((f) => f.id === id)?.label ?? `ชั้น #${id}`;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) =>
      (kind === "all" || r.kind === kind)
      && (kind !== "floor" || floorId == null || r.floorId === floorId)
      && (kind !== "building" || !building || r.building === building)
      && (!dept || r.department === dept)
      && (!s || [r.assetId, r.deviceName, r.model, r.serialNo, r.owner, r.location].some((v) => v?.toLowerCase().includes(s))));
  }, [rows, kind, floorId, building, dept, q]);
  const { pages, page, shown, from } = paged(list, pageNo);
  const pageAll = shown.length > 0 && shown.every((r) => picked.has(r.assetId));
  const listAll = list.every((r) => picked.has(r.assetId));
  // นับเฉพาะเครื่องที่ยังอยู่ในรายการ (หลังระบุแล้วแถวหายไปจากข้อมูล)
  const pickedIds = useMemo(() => rows.filter((r) => picked.has(r.assetId)).map((r) => r.assetId), [rows, picked]);

  const filterLabel = kind === "all" ? null
    : kind === "floor" && floorId != null ? floorLabel(floorId)
    : kind === "building" && building ? `${CLUE_LABEL.building} · อาคาร ${building}`
    : CLUE_LABEL[kind];
  const narrowed = kind !== "all" || !!dept || !!q.trim();

  function pickKind(k: ClueKind | "all") { setKind(k); setFloorId(null); setBuilding(null); setPageNo(0); }
  function togglePage(on: boolean) {
    setPicked((prev) => { const next = new Set(prev); for (const r of shown) { if (on) next.add(r.assetId); else next.delete(r.assetId); } return next; });
  }
  function submit() {
    if (!room) { setRoomErr("เลือกห้องก่อน"); return; }
    if (pending) return;
    start(async () => {
      const res = await assignAssetsToRoom(pickedIds, Number(room));
      if (res.success) {
        toast.success(`ระบุห้องให้อุปกรณ์ ${res.count ?? 0} เครื่องแล้ว`);
        setPicked(new Set());
        router.refresh();
      } else toast.error(res.error ?? "ระบุห้องไม่สำเร็จ");
    });
  }

  const groups = [...new Set(rooms.map((r) => r.group))];

  return (
    <div className="nxr nxrm">
      <div className="nxr-wrap nx-enter">
        <Link className="nxrm-back" href="/rooms"><BackIcon />อุปกรณ์ตามห้อง</Link>
        <header className="nxrm-top">
          <div className="nxrm-hero">
            <b>{list.length}</b>
            <div>
              <h1>อุปกรณ์ที่ยังไม่ระบุห้อง</h1>
              <span>{narrowed ? `${filterLabel ? `${filterLabel} · ` : ""}จากทั้งหมด ${rows.length} เครื่อง` : "เครื่องยังไม่ระบุห้อง"}</span>
            </div>
          </div>
        </header>

        <div className="nxrm-flt" role="group" aria-label="กลุ่มเบาะแสจากช่องสถานที่เดิม">
          <button type="button" className="nxrm-fb" aria-pressed={kind === "all"} onClick={() => pickKind("all")}>ทั้งหมด<em>{rows.length}</em></button>
          {CLUE_KINDS.map((k) => (
            <button key={k} type="button" className="nxrm-fb" aria-pressed={kind === k} onClick={() => pickKind(k)}>{CLUE_LABEL[k]}<em>{kindCount[k]}</em></button>
          ))}
        </div>
        {kind === "floor" && floorChips.length > 0 && (
          <div className="nxrm-flt sub" role="group" aria-label="ชั้น">
            <button type="button" className="nxrm-fb" aria-pressed={floorId == null} onClick={() => { setFloorId(null); setPageNo(0); }}>ทุกชั้น</button>
            {floorChips.map(([id, n]) => (
              <button key={id} type="button" className="nxrm-fb" aria-pressed={floorId === id} onClick={() => { setFloorId(id); setPageNo(0); }}>{floorLabel(id)}<em>{n}</em></button>
            ))}
          </div>
        )}
        {kind === "building" && buildingChips.length > 0 && (
          <div className="nxrm-flt sub" role="group" aria-label="อาคาร">
            <button type="button" className="nxrm-fb" aria-pressed={!building} onClick={() => { setBuilding(null); setPageNo(0); }}>ทุกอาคาร</button>
            {buildingChips.map(([code, n]) => (
              <button key={code} type="button" className="nxrm-fb" aria-pressed={building === code} onClick={() => { setBuilding(code); setPageNo(0); }}>อาคาร {code}<em>{n}</em></button>
            ))}
          </div>
        )}

        <div className="nxrm-tools">
          <input className="nxrm-in" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPageNo(0); }}
            placeholder="ค้นรหัส ชื่อเครื่อง ยี่ห้อ S/N ผู้ถือครอง" aria-label="ค้นหาเครื่อง" />
          <Select className="nxrm-in" value={dept} onChange={(e) => { setDept(e.target.value); setPageNo(0); }} aria-label="แผนก">
            <option value="">ทุกแผนก</option>
            {depts.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>

        <section className="nx-card nxrm-tc" aria-label="รายการเครื่อง">
          {list.length > 0 ? (
            <table className={`nxrm-tbl${canAssign ? "" : " noc"}`}>
              <Head check={canAssign ? (
                <label className="nxrm-box"><input type="checkbox" checked={pageAll} onChange={(e) => togglePage(e.target.checked)} aria-label="เลือกทั้งหน้านี้" /></label>
              ) : undefined} />
              <tbody>
                {shown.map((r) => (
                  <Row key={r.assetId} r={r} selected={picked.has(r.assetId)}
                    onToggle={canAssign ? () => setPicked((p) => toggle(p, r.assetId)) : undefined} />
                ))}
              </tbody>
            </table>
          ) : <p className="nxrm-empty">{rows.length === 0 ? "ทุกเครื่องระบุห้องแล้ว" : "ไม่มีเครื่องที่ตรงกับตัวกรองนี้"}</p>}
          <Pager page={page} pages={pages} from={from} to={from + shown.length - 1} total={list.length} onPage={setPageNo}
            extra={canAssign && pageAll && list.length > shown.length && !listAll ? (
              <> · <button type="button" className="nxrm-all" onClick={() => setPicked((p) => new Set([...p, ...list.map((r) => r.assetId)]))}>เลือกทั้ง {list.length} เครื่องที่กรองอยู่</button></>
            ) : null} />
        </section>

        {canAssign && pickedIds.length > 0 && (
          <div className="nxrm-dock" role="region" aria-label="เครื่องที่เลือก">
            <b>เลือก {pickedIds.length} เครื่อง</b>
            <button type="button" className="nxrm-clr" onClick={() => { setPicked(new Set()); setRoomErr(""); }}>ล้างที่เลือก</button>
            <div className="nxrm-dsel">
              <Select className="nxrm-in" value={room} aria-label="ห้องปลายทาง" aria-invalid={roomErr ? true : undefined} aria-describedby={roomErr ? "nxrm-room-pick-err" : undefined}
                onChange={(e) => { setRoom(e.target.value); setRoomErr(""); }}>
                <option value="">{rooms.length ? "เลือกห้อง" : "ยังไม่มีห้องในผังชั้น"}</option>
                {groups.map((g) => (
                  <optgroup key={g} label={g}>
                    {rooms.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </optgroup>
                ))}
              </Select>
              {roomErr && <span className="nxrm-err" id="nxrm-room-pick-err" role="alert">{roomErr}</span>}
            </div>
            <button type="button" className="nxrm-go" onClick={submit} aria-busy={pending || undefined}>
              {pending ? "กำลังระบุห้อง…" : `ระบุห้องให้ ${pickedIds.length} เครื่อง`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────── /rooms/[roomId] ───────────── */

export function RoomNxView({ room, inRoom, candidates, canAssign }: {
  room: { id: number; label: string; place: string; order: number; total: number; prev: { id: number; label: string } | null; next: { id: number; label: string } | null };
  inRoom: RoomAssetRow[];
  /** เครื่องที่ยังไม่ระบุห้อง และช่องสถานที่เดิมชี้มาชั้นของห้องนี้ */
  candidates: RoomAssetRow[];
  canAssign: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dept, setDept] = useState<string | null>(null);
  const [pageNo, setPageNo] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const deptChips = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of candidates) m.set(deptName(r), (m.get(deptName(r)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [candidates]);
  const list = useMemo(() => candidates.filter((r) => !dept || deptName(r) === dept), [candidates, dept]);
  const { pages, page, shown, from } = paged(list, pageNo);
  const listAll = list.length > 0 && list.every((r) => picked.has(r.assetId));
  const pickedIds = useMemo(() => candidates.filter((r) => picked.has(r.assetId)).map((r) => r.assetId), [candidates, picked]);

  function moveIn() {
    if (pending || pickedIds.length === 0) return;
    start(async () => {
      const res = await assignAssetsToRoom(pickedIds, room.id);
      if (res.success) {
        toast.success(`ย้ายอุปกรณ์ ${res.count ?? 0} เครื่องเข้า${room.label}แล้ว`);
        setPicked(new Set());
        router.refresh();
      } else toast.error(res.error ?? "ย้ายเข้าห้องไม่สำเร็จ");
    });
  }
  function takeOut(r: RoomAssetRow) {
    if (pending) return;
    start(async () => {
      const res = await setAssetRoom(r.id, null);
      if (res.success) { toast.success(`นำ ${r.assetId} ออกจาก${room.label}แล้ว`); router.refresh(); }
      else toast.error(res.error ?? "นำออกจากห้องไม่สำเร็จ");
    });
  }

  return (
    <div className="nxr nxrm nxrm-noprint">
      <div className="nxr-wrap nx-enter">
        <Link className="nxrm-back" href="/rooms"><BackIcon />อุปกรณ์ตามห้อง</Link>
        <header className="nxrm-top">
          <div className="nxrm-hero">
            <b>{inRoom.length}</b>
            <div><h1>{room.label}</h1><span>{room.place} · เครื่องในห้องนี้</span></div>
          </div>
          {(room.prev || room.next) && (
            <nav className="nxrm-walk" aria-label="ห้องตามลำดับเดินตรวจ">
              {room.prev && <Link className="nxrm-lk" href={`/rooms/${room.prev.id}`}>← {room.prev.label}</Link>}
              {room.next && <Link className="nxrm-lk" href={`/rooms/${room.next.id}`}>{room.next.label} →</Link>}
            </nav>
          )}
        </header>

        <section className="nx-card nxrm-tc" aria-labelledby="nxrm-h-in">
          <div className="nxrm-sec">
            <div>
              <h2 id="nxrm-h-in">เครื่องในห้องนี้</h2>
              <p>ห้องที่ {room.order} จาก {room.total} ตามลำดับเดินตรวจของชั้น</p>
            </div>
            {inRoom.length > 0 && (
              <div className="nxrm-secr">
                <button type="button" className="nxrm-out" onClick={() => window.print()}>พิมพ์ใบตรวจนับ</button>
              </div>
            )}
          </div>
          {inRoom.length > 0 ? (
            <table className="nxrm-tbl noc">
              <Head action={canAssign} />
              <tbody>
                {inRoom.map((r) => (
                  <Row key={r.assetId} r={r} action={canAssign ? (
                    <button type="button" className="nxrm-out" onClick={() => takeOut(r)} aria-label={`นำ ${r.assetId} ออกจากห้อง`}>นำออกจากห้อง</button>
                  ) : undefined} />
                ))}
              </tbody>
            </table>
          ) : (
            <p className="nxrm-empty">
              ยังไม่มีเครื่องในห้องนี้{canAssign && candidates.length > 0 ? " เลือกจากรายการข้างล่างเพื่อย้ายเข้า" : ""}
            </p>
          )}
        </section>

        {candidates.length > 0 && (
          <section className="nx-card nxrm-tc" aria-labelledby="nxrm-h-cand">
            <div className="nxrm-sec">
              <div>
                <h2 id="nxrm-h-cand">เครื่องที่ช่องสถานที่เดิมบอกว่าอยู่ชั้นนี้ · {candidates.length} เครื่อง</h2>
                {canAssign && <p>ติ๊กเครื่องที่อยู่ในห้องนี้จริง แล้วย้ายเข้า</p>}
              </div>
              <div className="nxrm-secr">
                <Link className="nxrm-lk" href="/rooms/unassigned">ค้นจากทุกเครื่องที่ยังไม่ระบุห้อง</Link>
              </div>
            </div>
            <div className="nxrm-flt sub" role="group" aria-label="แผนก">
              <button type="button" className="nxrm-fb" aria-pressed={!dept} onClick={() => { setDept(null); setPageNo(0); }}>ทุกแผนก<em>{candidates.length}</em></button>
              {deptChips.map(([d, n]) => (
                <button key={d} type="button" className="nxrm-fb" aria-pressed={dept === d} onClick={() => { setDept(d); setPageNo(0); }}>{d}<em>{n}</em></button>
              ))}
            </div>
            <table className={`nxrm-tbl${canAssign ? "" : " noc"}`}>
              <Head check={canAssign ? (
                <label className="nxrm-box">
                  <input type="checkbox" checked={listAll} aria-label="เลือกทั้งหมดที่กรองอยู่"
                    onChange={(e) => setPicked((prev) => { const next = new Set(prev); for (const r of list) { if (e.target.checked) next.add(r.assetId); else next.delete(r.assetId); } return next; })} />
                </label>
              ) : undefined} />
              <tbody>
                {shown.map((r) => (
                  <Row key={r.assetId} r={r} selected={picked.has(r.assetId)}
                    onToggle={canAssign ? () => setPicked((p) => toggle(p, r.assetId)) : undefined} />
                ))}
              </tbody>
            </table>
            <Pager page={page} pages={pages} from={from} to={from + shown.length - 1} total={list.length} onPage={setPageNo} />
            {canAssign && pickedIds.length > 0 && (
              <div className="nxrm-dock" role="region" aria-label="เครื่องที่เลือก">
                <b>เลือก {pickedIds.length} เครื่อง</b>
                <button type="button" className="nxrm-clr" onClick={() => setPicked(new Set())}>ล้างที่เลือก</button>
                <button type="button" className="nxrm-go" style={{ marginLeft: "auto" }} onClick={moveIn} aria-busy={pending || undefined}>
                  {pending ? "กำลังย้าย…" : `ย้ายเข้า${room.label} ${pickedIds.length} เครื่อง`}
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
