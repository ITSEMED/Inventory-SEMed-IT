"use client";

import { Select } from "@/components/ui/select";
import { useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { bulkAssignRoomByDepartment } from "@/lib/actions/asset-room";
import { CLUE_LABEL, defaultFloorId, type BuildingView, type ClueKind, type FloorView, type RoomsView } from "@/lib/rooms/room-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-rooms.css";

/**
 * หน้า "อุปกรณ์ตามห้อง" ในธีม nx — แบบ A "ผังตึก" (docs/mockups/rooms-nx-minimal.html)
 * ตัวเลขทุกตัวมาจาก buildRoomsView (lib/rooms/room-view.pure.ts) ห้ามนับเองในไฟล์นี้
 */

/** ความเข้มของแถบเบาะแส เรียงตามลำดับกลุ่ม — เป็นสีกลางไล่ระดับ ไม่ใช่สีสถานะ (มีชื่อกลุ่มกำกับทุกช่อง) */
const CLUE_TONE: Record<ClueKind, number> = { floor: 0.92, building: 0.62, field: 0.44, other: 0.3, none: 0.2, branch: 0.11 };
const CLUE_NOTE: Record<ClueKind, string> = {
  floor: "อยู่ในผังตึกข้างล่าง",
  building: "บอกอาคาร ไม่บอกชั้น",
  field: "เครื่องที่ไม่อยู่ประจำห้อง",
  other: "ข้อความที่ไม่ใช่อาคารหรือชั้น",
  none: "ช่องสถานที่ว่างหรือ N/A",
  branch: "สาขาที่ยังไม่มีผังชั้น",
};
/** แผนกที่แสดงเป็นแถวในการ์ดของชั้น ที่เหลือรวมเป็น "แผนกอื่น" */
const DEPT_ROWS = 8;

type Dept = { id: number; name: string };

export function RoomsNxView({ view, departments, canAssign }: { view: RoomsView; departments: Dept[]; canAssign: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const floors = view.buildings.flatMap((b) => b.floors.map((f) => ({ b, f })));
  const current = floors.find((x) => x.f.id === (picked ?? defaultFloorId(view))) ?? null;

  return (
    <div className="nxr nxrm">
      <div className="nxr-wrap nx-enter">
        <header className="nxrm-top">
          <div className="nxrm-hero">
            <b>{view.waiting}</b>
            <div>
              <h1>อุปกรณ์ตามห้อง</h1>
              <span>เครื่องยังไม่ระบุห้อง · ระบุแล้ว {view.assigned} จาก {view.total}</span>
            </div>
          </div>
          <div className="nxrm-links">
            <Link className="nxrm-lk" href="/rooms/unassigned">รายการที่ยังไม่ระบุห้อง</Link>
            <Link className="nxrm-lk" href="/network/floorplan">แผนผังอาคาร 3 มิติ</Link>
          </div>
        </header>

        {view.waiting > 0 && (
          <section className="nx-card" aria-labelledby="nxrm-h-clue">
            <h2 id="nxrm-h-clue">ช่องสถานที่เดิมบอกว่า {view.waiting} เครื่องนี้อยู่ที่ไหน</h2>
            <div className="nxrm-bar" aria-hidden="true">
              {view.clues.filter((c) => c.count > 0).map((c) => (
                <i key={c.kind} style={{ flex: `${c.count} 1 0`, "--o": CLUE_TONE[c.kind] } as CSSProperties} />
              ))}
            </div>
            <div className="nxrm-clues">
              {view.clues.filter((c) => c.count > 0).map((c) => (
                <Link key={c.kind} className="nxrm-clue" href={`/rooms/unassigned?clue=${c.kind}`} title={`เปิดรายการ ${c.count} เครื่องของกลุ่มนี้`}>
                  <i style={{ "--o": CLUE_TONE[c.kind] } as CSSProperties} />
                  <b>{CLUE_LABEL[c.kind]}</b>
                  <em>{c.count}</em>
                  <small>{CLUE_NOTE[c.kind]} · {Math.round((c.count / view.waiting) * 100)}%</small>
                </Link>
              ))}
            </div>
          </section>
        )}

        {view.buildings.length === 0 ? (
          <section className="nx-card">
            <div className="nxrm-none">
              <b>ยังไม่มีผังชั้นในระบบ</b>
              <p>เพิ่มชั้นและห้องก่อน จึงระบุห้องให้อุปกรณ์ได้</p>
              <div className="nxrm-acts">
                <Link className="nxrm-go" href="/network/floorplan">เปิดแผนผังอาคาร 3 มิติ</Link>
              </div>
            </div>
          </section>
        ) : (
          <section className="nx-card" aria-labelledby="nxrm-h-sky">
            <h2 id="nxrm-h-sky">ผังตึก · กดชั้นเพื่อดูห้อง</h2>
            <div className="nxrm-sky">
              {view.buildings.map((b) => (
                <Building key={b.siteId} b={b} max={view.maxFloorWaiting} currentId={current?.f.id ?? null} onPick={setPicked} />
              ))}
            </div>
            <div className="nxrm-lg" aria-hidden="true">
              <span><u /> ห้องที่ยังไม่มีเครื่อง</span>
              <span><u className="on" /> ห้องที่มีเครื่อง</span>
              <span><u className="ln" /> สัดส่วนเครื่องที่รอของชั้นนั้น</span>
            </div>
          </section>
        )}

        {current && (
          <section className="nx-card" aria-live="polite">
            <FloorDetail key={current.f.id} b={current.b} f={current.f} view={view} departments={departments} canAssign={canAssign} />
          </section>
        )}
      </div>
    </div>
  );
}

function Building({ b, max, currentId, onPick }: { b: BuildingView; max: number; currentId: number | null; onPick: (id: number) => void }) {
  return (
    <div className="nxrm-b">
      <div className="nxrm-bh">
        <b>{b.name}</b>
        <span>{b.floors.length} ชั้น · {b.roomCount} ห้อง · รอ {b.waiting} เครื่อง</span>
      </div>
      <div className="nxrm-fl">
        {b.floors.map((f) => {
          const has = f.rooms.length > 0;
          return (
            <button key={f.id} type="button" className="nxrm-f" aria-pressed={currentId === f.id} onClick={() => onPick(f.id)}
              style={{ "--p": `${max ? Math.round((f.waiting / max) * 100) : 0}%` } as CSSProperties}
              aria-label={`${b.name} ชั้น ${f.floorNo} ${has ? `${f.rooms.length} ห้อง` : "ยังไม่ได้วาดห้อง"} รอระบุ ${f.waiting} เครื่อง`}>
              <i>{f.floorNo}</i>
              <span className="nxrm-fm">
                {has ? (
                  <>
                    <b>{f.rooms.length} ห้อง</b>
                    <span className="nxrm-cells">{f.rooms.map((r) => <u key={r.id} className={r.count ? "on" : undefined} />)}</span>
                  </>
                ) : <b className="no">ยังไม่ได้วาดห้อง</b>}
                {f.note && <small>{f.note}</small>}
              </span>
              <span className="nxrm-fw"><b>{f.waiting}</b><small>รอ</small></span>
            </button>
          );
        })}
      </div>
      {b.noFloor > 0
        ? <Link className="nxrm-gr" href={`/rooms/unassigned?clue=building&b=${encodeURIComponent(b.code)}`}>ไม่บอกชั้น {b.noFloor} เครื่อง</Link>
        : <div className="nxrm-gr">ไม่มีเครื่องที่ไม่บอกชั้น</div>}
    </div>
  );
}

function FloorDetail({ b, f, view, departments, canAssign }: { b: BuildingView; f: FloorView; view: RoomsView; departments: Dept[]; canAssign: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [onlyUsed, setOnlyUsed] = useState(false);
  const [dept, setDept] = useState("");
  const [room, setRoom] = useState("");
  const [byClue, setByClue] = useState(true);
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [errors, setErrors] = useState<{ dept?: string; room?: string }>({});

  const has = f.rooms.length > 0;
  const used = f.rooms.filter((r) => r.count > 0).length;
  const rooms = onlyUsed ? f.rooms.filter((r) => r.count > 0) : f.rooms;
  const waitingDepts = f.depts.filter((d) => d.waiting > 0);
  const shown = waitingDepts.slice(0, DEPT_ROWS);
  const rest = waitingDepts.slice(DEPT_ROWS).reduce((s, d) => s + d.waiting, 0);
  const tool = canAssign && has;
  const place = `${b.name} ชั้น ${f.floorNo}`;
  // แผนกที่ถูกลบแล้วแต่ยังมีเครื่องรออยู่บนชั้นนี้ ต้องเลือกได้ด้วย
  const deptOptions = [...departments, ...f.depts.flatMap((d) => (d.id != null && !departments.some((x) => x.id === d.id) ? [{ id: d.id, name: d.name }] : []))];

  // จำนวนที่ปุ่มจะกำหนดจริง — เงื่อนไขเดียวกับ bulkAssignRoomByDepartment
  const count = (() => {
    if (!dept) return null;
    const id = Number(dept);
    if (byClue) { const d = f.depts.find((x) => x.id === id); return d ? (onlyEmpty ? d.waiting : d.all) : 0; }
    if (!b.campus) return null;
    const d = view.deptCampus[id];
    return d ? (onlyEmpty ? d.waiting : d.all) : 0;
  })();

  function submit() {
    const errs: { dept?: string; room?: string } = {};
    if (!dept) errs.dept = "เลือกแผนกก่อน";
    if (!room) errs.room = "เลือกห้องก่อน";
    setErrors(errs);
    if (errs.dept || errs.room || pending) return;
    start(async () => {
      const res = await bulkAssignRoomByDepartment({ departmentId: Number(dept), floorRoomId: Number(room), onlyEmpty, onlyFloorClue: byClue });
      if (res.success) {
        toast.success(res.count ? `กำหนดห้องให้อุปกรณ์ ${res.count} เครื่องแล้ว` : "ไม่มีอุปกรณ์ที่เข้าเงื่อนไข");
        setDept("");
        router.refresh();
      } else {
        toast.error(res.error ?? "กำหนดห้องไม่สำเร็จ");
      }
    });
  }

  return (
    <>
      <div className="nxrm-dh">
        <div>
          <h2>{b.name} · ชั้น {f.floorNo}{f.note ? ` · ${f.note}` : ""}</h2>
          <p>{has ? `${f.rooms.length} ห้อง · มีเครื่องแล้ว ${used} ห้อง` : "ยังไม่มีห้อง"}</p>
        </div>
        {has && (
          <div className="nxrm-dt">
            <button type="button" className="nxrm-tg" aria-pressed={onlyUsed} onClick={() => setOnlyUsed((v) => !v)}>เฉพาะห้องที่มีเครื่อง</button>
          </div>
        )}
      </div>

      <div className={`nxrm-dg${f.waiting > 0 ? "" : " solo"}`}>
        {has ? (
          <div>
            <p className="nxrm-sub"><b>ห้องของชั้นนี้</b> · กดห้องเพื่อเปิดใบตรวจนับ</p>
            {rooms.length > 0 ? (
              <div className="nxrm-rooms">
                {rooms.map((r) => (
                  <Link key={r.id} className={`nxrm-r${r.count ? " has" : ""}`} href={`/rooms/${r.id}`}>
                    <span>{r.label}</span>
                    <em>{r.count ? `${r.count} เครื่อง` : "ยังไม่มีเครื่อง"}</em>
                  </Link>
                ))}
              </div>
            ) : <div className="nxrm-none"><b>ยังไม่มีห้องไหนมีเครื่อง</b></div>}
          </div>
        ) : (
          <div className="nxrm-none">
            <b>ชั้นนี้ยังไม่ได้วาดห้อง</b>
            <p>{f.waiting > 0 ? `${f.waiting} เครื่องรออยู่ ต้องมีห้องก่อนจึงระบุได้` : "ต้องมีห้องก่อนจึงระบุห้องให้อุปกรณ์ได้"}</p>
            <div className="nxrm-acts">
              <Link className="nxrm-go" href="/network/floorplan">วาดห้องบนผังชั้น</Link>
              <Link className="nxrm-lk" href="/settings/sites">เพิ่มห้องแบบพิมพ์ชื่อ</Link>
            </div>
          </div>
        )}

        {f.waiting > 0 && (
          <div>
            <p className="nxrm-sub">
              <b>รอระบุห้องบนชั้นนี้ {f.waiting} เครื่อง</b>{tool ? " · กดแผนกเพื่อเลือก" : ""}
            </p>
            <div className="nxrm-depts">
              {shown.map((d) => tool && d.id != null ? (
                <button key={d.id} type="button" className="nxrm-dp" aria-pressed={dept === String(d.id)}
                  onClick={() => { setDept((v) => (v === String(d.id) ? "" : String(d.id))); setErrors((e) => ({ ...e, dept: undefined })); }}>
                  <span>{d.name}</span><em>{d.waiting}</em>
                </button>
              ) : (
                <div key={d.id ?? "none"} className="nxrm-dp"><span>{d.name}</span><em>{d.waiting}</em></div>
              ))}
              {rest > 0 && <div className="nxrm-dp"><span>แผนกอื่น</span><em>{rest}</em></div>}
            </div>
            <p className="nxrm-said">
              <Link className="nxrm-more" href={`/rooms/unassigned?clue=floor&floor=${f.id}`}>เปิดรายการ {f.waiting} เครื่องนี้</Link>
            </p>

            {tool && (
              <div className="nxrm-tool">
                <h3>กำหนดห้องให้ทั้งแผนก</h3>
                <div className="nxrm-fd">
                  <label htmlFor="nxrm-dept">แผนก</label>
                  <Select className="nxrm-in" id="nxrm-dept" value={dept} aria-invalid={errors.dept ? true : undefined} aria-describedby={errors.dept ? "nxrm-dept-err" : undefined}
                    onChange={(e) => { setDept(e.target.value); setErrors((p) => ({ ...p, dept: undefined })); }}>
                    <option value="">เลือกแผนก</option>
                    {deptOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                  {errors.dept && <span className="nxrm-err" id="nxrm-dept-err" role="alert">{errors.dept}</span>}
                </div>
                <div className="nxrm-fd">
                  <label htmlFor="nxrm-room">ห้องปลายทาง</label>
                  <Select className="nxrm-in" id="nxrm-room" value={room} aria-invalid={errors.room ? true : undefined} aria-describedby={errors.room ? "nxrm-room-err" : undefined}
                    onChange={(e) => { setRoom(e.target.value); setErrors((p) => ({ ...p, room: undefined })); }}>
                    <option value="">เลือกห้องของชั้น {f.floorNo}</option>
                    {f.rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </Select>
                  {errors.room && <span className="nxrm-err" id="nxrm-room-err" role="alert">{errors.room}</span>}
                </div>
                <label className="nxrm-ck">
                  <input type="checkbox" checked={byClue} onChange={(e) => setByClue(e.target.checked)} />
                  เฉพาะเครื่องที่ช่องสถานที่เดิมเขียนว่า &quot;{place}&quot;
                </label>
                <label className="nxrm-ck">
                  <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
                  เฉพาะเครื่องที่ยังไม่ระบุห้อง
                </label>
                <button type="button" className="nxrm-go wide" onClick={submit} aria-busy={pending || undefined}>
                  {pending ? "กำลังกำหนดห้อง…" : count == null ? "กำหนดห้อง" : `กำหนดห้องให้ ${count} เครื่อง`}
                </button>
                <p className="nxrm-said">นับเฉพาะอุปกรณ์สถานะ ใช้งาน / สำรอง{byClue ? "" : b.campus ? " ของแผนกนี้ทั้งโรงพยาบาล ไม่รวมสาขาอื่น" : " ของแผนกนี้ในสาขานี้"}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
