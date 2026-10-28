"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TH_TIME_ZONE } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { mediaForScreen, type ScreenStatus } from "@/lib/signage/signage.pure";
import type { SignageMediaRow, SignagePageData, SignageScreenRow } from "@/lib/signage/signage-load";
import {
  STATUS_LABEL, STATUS_ORDER, barRange, firstGap, hoursLabel, parseInfo, pct, shortBranch, toLite, weekLabels, weekPos,
} from "@/lib/signage/signage-view.pure";
import { endBroadcast, endOverride, reorderMedia, startOverride } from "@/lib/actions/signage";
import type { SignageBroadcastRow } from "@/lib/signage/signage-load";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { useConfirm } from "@/components/ui/use-confirm";
import { SlideThumb } from "./slide-canvas";
import { type BroadcastOpen, SignageBroadcastDialog } from "./signage-broadcast-dialog";
import { type SignageCan, mediaColors, seenLabel, statusTone, statusWhy, targetText, thumbVar, urlLabel, hm } from "./signage-shared";
import { scheduleShort } from "@/lib/signage/schedule.pure";
import { SignageUploadDialog, type UploadOpen } from "./signage-upload-dialog";
import { SignageMediaDialog } from "./signage-media-dialog";
import { SignageScreenDialog } from "./signage-screen-dialog";
import { SignagePairDialog } from "./signage-pair-dialog";
import { SignageSiteDialog } from "./signage-site-dialog";
import { SignageHistoryDialog } from "./signage-history-dialog";
import { SignageGuestDialog } from "./signage-guest-dialog";
import "@/styles/nx-theme.css";
import "./nx-signage.css";

/**
 * จอประชาสัมพันธ์ แบบ C "ผังออกอากาศ + ผนังจอ" (docs/mockups/signage-nx-minimal-c.src.html — ผู้ใช้เลือก 2569-10-26)
 * งานของหน้า: (1) เปลี่ยนสื่อตามเทศกาลโดยเห็นว่าสาขาไหนจะว่างช่วงไหน (2) ดูแลจอทุกสาขา (3) เปิดโหมดต้อนรับแขก
 * ส่วนบน = ตัวเลขพระเอก + ชิปสถานะ (กด = แท็บผนังจอที่กรองแล้ว) → กล่องสองแท็บ ผังออกอากาศ | จอทั้งหมด → แผงขวา แขก + จอที่ต้องดูแล
 * ตรรกะล้วน: lib/signage/signage-view.pure.ts · สถานะจอคิดฝั่ง server (signage-load.ts) ที่นี่แค่แสดง
 */

type Tab = "plan" | "wall";
type GuestChoice = "30" | "120" | "eod" | "manual";
const GUEST_CHOICES: { v: GuestChoice; label: string }[] = [
  { v: "30", label: "30 นาที" }, { v: "120", label: "2 ชั่วโมง" }, { v: "eod", label: "ถึงสิ้นเวลาทำการ" }, { v: "manual", label: "จนกว่าจะกดปิด" },
];
const CHOICE_SHORT: Record<GuestChoice, string> = { "30": "30 นาที", "120": "2 ชม.", eod: "ถึงสิ้นเวลาทำการ", manual: "จนกว่าจะกดปิด" };

export function NxSignage({ data, can }: { data: SignagePageData; can: SignageCan }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("plan");
  const [filter, setFilter] = useState<ScreenStatus | null>(null);
  const [newId, setNewId] = useState<number | null>(null);
  const [upload, setUpload] = useState<UploadOpen | null>(null);
  const [mediaId, setMediaId] = useState<number | null>(null);
  const [screenId, setScreenId] = useState<number | null>(null);
  const [pair, setPair] = useState<{ relinkId: number | null } | null>(null);
  const [siteId, setSiteId] = useState<number | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const [guestDlg, setGuestDlg] = useState(false);
  const [bcDlg, setBcDlg] = useState<BroadcastOpen | null>(null);

  const W = data.weekStarts.length;
  const ws0 = data.weekStarts[0];
  const today = weekPos(data.todayISO, ws0);
  const labels = useMemo(() => weekLabels(data.weekStarts), [data.weekStarts]);
  const lite = useMemo(() => data.media.map(toLite), [data.media]);
  const screenById = useMemo(() => new Map(data.screens.map((s) => [s.id, s])), [data.screens]);

  // ── ผัง: สื่อที่มีช่วงอยู่ในหน้าต่าง 11 สัปดาห์ · ลำดับแถว = ลำดับการเล่น (ลาก ⋮⋮ เพื่อเรียง)
  const visible = useMemo(() => data.media.filter((m) => barRange(m.startsOn, m.endsOn, ws0, W).visible), [data.media, ws0, W]);
  const visKey = visible.map((m) => m.id).join(",");
  const [order, setOrder] = useState<number[]>(() => visible.map((m) => m.id));
  useEffect(() => { setOrder(visKey ? visKey.split(",").map(Number) : []); }, [visKey]);
  const mediaById = useMemo(() => new Map(data.media.map((m) => [m.id, m])), [data.media]);
  const rows = order.map((id) => mediaById.get(id)).filter((m): m is SignageMediaRow => !!m);

  const cnt = data.counts;
  const playing = cnt.on + cnt.guest;
  const expected = cnt.total - cnt.off;
  const live = data.media.filter((m) => m.startsOn <= data.todayISO && (m.endsOn === null || m.endsOn >= data.todayISO)).length;
  const sitesWithScreens = new Set(data.screens.map((s) => s.siteId)).size;

  function pickChip(k: ScreenStatus) {
    setFilter((f) => (f === k ? null : k));
    setTab("wall");
  }
  const done = () => router.refresh();

  // ── ลากเรียงลำดับ (เมาส์/นิ้วด้วย pointer events · คีย์บอร์ดด้วยลูกศรขึ้น/ลงที่ปุ่ม ⋮⋮)
  const ganttRef = useRef<HTMLDivElement>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const dragStart = useRef<number[] | null>(null);
  async function saveOrder(next: number[], prev: number[]) {
    if (next.join(",") === prev.join(",")) return;
    const hidden = data.media.filter((m) => !next.includes(m.id)).map((m) => m.id);
    const r = await reorderMedia([...next, ...hidden]);
    if (!r.ok) { setOrder(prev); toast.error(r.error ?? "เรียงลำดับไม่สำเร็จ"); return; }
    toast.success("บันทึกลำดับการเล่นแล้ว");
    done();
  }
  // ref คู่กับ state: pointerup อาจมาก่อน React render ลำดับใหม่ (ลากเร็ว) → อ่านจาก state ใน closure จะได้ลำดับเก่าแล้วไม่บันทึก
  const dragRef = useRef<number | null>(null);
  const liveOrder = useRef<number[]>(order);
  function onGripDown(e: React.PointerEvent<HTMLButtonElement>, id: number) {
    if (!can.update || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = order;
    liveOrder.current = order;
    dragRef.current = id;
    setDragId(id);
  }
  function onGripMove(e: React.PointerEvent<HTMLButtonElement>) {
    const id = dragRef.current;
    if (id === null || !ganttRef.current) return;
    const els = [...ganttRef.current.querySelectorAll<HTMLElement>("[data-mid]")];
    let idx = els.length - 1;
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { idx = i; break; }
    }
    const o = liveOrder.current;
    const from = o.indexOf(id);
    if (from < 0 || from === idx) return;
    const n = o.filter((x) => x !== id);
    n.splice(idx, 0, id);
    liveOrder.current = n;
    setOrder(n);
  }
  function onGripUp() {
    if (dragRef.current === null) return;
    const prev = dragStart.current ?? order;
    dragRef.current = null;
    setDragId(null);
    dragStart.current = null;
    void saveOrder(liveOrder.current, prev);
  }
  function onGripKey(e: React.KeyboardEvent<HTMLButtonElement>, id: number) {
    if (!can.update || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = order.indexOf(id);
    const to = e.key === "ArrowUp" ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= order.length) return;
    const n = [...order];
    [n[from], n[to]] = [n[to], n[from]];
    // กดรัว ๆ = ส่งครั้งเดียวหลังหยุดกด ~600ms (เทียบกับลำดับก่อนเริ่มกดชุดนั้น) · โฟกัสตามปุ่มของแถวที่ย้าย
    if (keyPrev.current === null) keyPrev.current = order;
    setOrder(n);
    setFocusId(id);
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyPending.current = n;
    keyTimer.current = setTimeout(flushKeyOrder, 600);
  }
  /** ส่งลำดับที่ค้างจากการกดลูกศร (เรียกเมื่อครบ 600ms หรือเมื่อออกจากหน้าก่อนครบ — ไม่ทิ้งลำดับที่ย้ายไว้) */
  function flushKeyOrder() {
    if (keyTimer.current) clearTimeout(keyTimer.current);
    const next = keyPending.current;
    const prev = keyPrev.current ?? next;
    keyTimer.current = null; keyPending.current = null; keyPrev.current = null;
    if (next && prev) void saveOrder(next, prev);
  }
  const flushRef = useRef(flushKeyOrder);
  useEffect(() => { flushRef.current = flushKeyOrder; });
  const keyPending = useRef<number[] | null>(null);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyPrev = useRef<number[] | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  useEffect(() => {
    if (focusId === null) return;
    ganttRef.current?.querySelector<HTMLButtonElement>(`[data-mid="${focusId}"] .nxsn-grip`)?.focus();
    setFocusId(null); // โฟกัสครั้งเดียว — การเปลี่ยนลำดับครั้งหลัง (ลาก/รีเฟรช) ต้องไม่ดึงโฟกัสกลับมา
  }, [order, focusId]);
  // ออกจากหน้าระหว่างรอหน่วง: ส่งลำดับที่ค้างทันที (ไม่รอผล) แทนการทิ้ง
  useEffect(() => () => { if (keyTimer.current) flushRef.current(); }, []);

  // ── ความครอบคลุม + ช่องว่างข้างหน้า
  const fromWeek = Math.ceil(today);
  const gaps = data.branches
    .filter((b) => data.screens.some((s) => s.siteId === b.id)) // สาขาไม่มีจอ ไม่มีอะไรให้ "ว่าง"
    .map((b) => ({ b, j: firstGap(b.coverage, fromWeek) }))
    .filter((g) => g.j >= 0)
    .sort((a, b) => a.j - b.j);
  const nearest = gaps[0];

  // ── ผนังจอ — สาขาที่ยังไม่มีจอยุบรวมเป็นบรรทัดเดียวท้ายผนัง (ไม่กินที่เป็นการ์ดว่าง)
  const byBranch = data.branches.map((b) => ({ b, all: data.screens.filter((s) => s.siteId === b.id) }));
  const noScreen = byBranch.filter((g) => g.all.length === 0).map((g) => g.b);
  const wall = byBranch
    .filter((g) => g.all.length > 0)
    .map((g) => ({ ...g, items: g.all.filter((s) => !filter || s.status === filter) }))
    .filter((g) => (filter ? g.items.length > 0 : true));
  const covBranches = data.branches.filter((b) => byBranch.some((g) => g.b.id === b.id && g.all.length > 0));

  function nowPlaying(s: SignageScreenRow): SignageMediaRow | null {
    if (s.lastMediaId !== null) {
      const m = mediaById.get(s.lastMediaId);
      if (m) return m;
    }
    const first = mediaForScreen(lite, s, data.todayISO)[0];
    return first ? mediaById.get(first.id) ?? null : null;
  }

  const care = data.screens.filter((s) => s.status === "down" || s.status === "box" || s.status === "empty");
  const boxNote = tab === "plan"
    ? "ลำดับแถว = ลำดับการเล่น (ลาก ⋮⋮) · กดแถบเพื่อดู/แก้"
    : filter ? `เฉพาะ "${STATUS_LABEL[filter]}" · กดชิปเดิมเพื่อดูทั้งหมด` : "กดจอเพื่อดูรายละเอียด";

  const openSite = siteId !== null ? data.branches.find((b) => b.id === siteId) ?? null : null;
  const openScreen = screenId !== null ? screenById.get(screenId) ?? null : null;
  const openMedia = mediaId !== null ? mediaById.get(mediaId) ?? null : null;

  return (
    <div className="nxsn nx-enter">
      <section className="nxsn-card nxsn-top" aria-label="สรุป">
        <div>
          <div className="nx-k">จอที่เล่นอยู่ตอนนี้</div>
          <div className="nxsn-num">{playing}<small> / {expected} จอที่ควรเปิด</small></div>
          <div className="nxsn-sub">ออกอากาศ {live} สื่อ · ทั้งหมด {cnt.total} จอ ใน {sitesWithScreens} สาขา · {cnt.off} จอปิดตามเวลาของสาขา</div>
        </div>
        <div className="nxsn-acts">
          <Link href="/signage/report" className="nx-chip nxsn-reportlink">รายงาน</Link>
          {can.create && <button type="button" className="nx-chip" onClick={() => setPair({ relinkId: null })}>+ เพิ่มจอ</button>}
          {can.create && <button type="button" className="nxsn-urgent" onClick={() => setBcDlg({ mode: "new" })}>ประกาศด่วน…</button>}
          {can.create && <button type="button" className="nxsn-go" onClick={() => setUpload({ mode: "new" })}>ลงสื่อใหม่</button>}
        </div>
        {data.broadcasts.map((b) => <BroadcastBar key={b.id} b={b} data={data} can={can} onEdit={() => setBcDlg({ mode: "edit", row: b })} onDone={() => router.refresh()} />)}
        <div className="nxsn-strip" role="group" aria-label="สถานะจอ — กดเพื่อดูจอในสถานะนั้น">
          {STATUS_ORDER.map((k) => (
            <button key={k} type="button" className="nxsn-k" aria-pressed={filter === k} onClick={() => pickChip(k)}>
              <b>{cnt[k]}</b>
              <span><i className="nxsn-dot" style={statusTone(k)} /><em>{STATUS_LABEL[k]}</em></span>
            </button>
          ))}
        </div>
      </section>

      <div className="nxsn-main">
        <section className="nxsn-card nxsn-box" aria-label="ผังออกอากาศและจอ">
          <div className="nxsn-head">
            <div className="nx-seg" role="group" aria-label="มุมมอง">
              <button type="button" aria-pressed={tab === "plan"} onClick={() => setTab("plan")}>ผังออกอากาศ</button>
              <button type="button" aria-pressed={tab === "wall"} onClick={() => setTab("wall")}>จอทั้งหมด {cnt.total}</button>
            </div>
            <p>{boxNote}</p>
          </div>

          {tab === "plan" ? (
            <div className="nxsn-box">
              <div className="nxsn-gantt" ref={ganttRef}>
                <div className="nxsn-gr hd">
                  <span />
                  <div className="nxsn-weeks">
                    {labels.map((l, j) => <span key={j} className={`wl${l.mo ? " mo" : ""}`}>{l.short}</span>)}
                    <span className="nxsn-today" style={{ left: pct(today, W) }}><span>วันนี้</span></span>
                  </div>
                </div>
                {rows.length === 0 && <p className="nxsn-foot" style={{ padding: "14px 0" }}>ยังไม่มีสื่อในช่วง {W} สัปดาห์นี้ — กด &quot;ลงสื่อใหม่&quot; หรือกดช่องลายส้มด้านล่าง</p>}
                {rows.map((m) => {
                  const r = barRange(m.startsOn, m.endsOn, ws0, W);
                  const hasLand = m.kind === "web" || m.landPath !== null, hasPort = m.kind === "web" || m.portPath !== null;
                  const col = mediaColors(m.id);
                  const tv = thumbVar(m);
                  return (
                    <div key={m.id} className={`nxsn-gr${dragId === m.id ? " drag" : ""}`} data-mid={m.id}>
                      <div className="nxsn-gn">
                        <button
                          type="button" className="nxsn-grip" disabled={!can.update}
                          title="ลากเพื่อเรียงลำดับการเล่น (หรือกดลูกศรขึ้น/ลง)" aria-label={`ย้ายลำดับการเล่นของ ${m.name} — กดลูกศรขึ้นหรือลง`}
                          onPointerDown={(e) => onGripDown(e, m.id)} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
                          onKeyDown={(e) => onGripKey(e, m.id)}
                        >⋮⋮</button>
                        <span className="nxsn-ori" aria-hidden="true">
                          <i className={`l${hasLand ? (tv ? " img" : "") : " miss"}`} style={hasLand && tv ? tv : col} />
                          <i className={`p${hasPort ? (tv ? " img" : "") : " miss"}`} style={hasPort && tv ? tv : col} />
                        </span>
                        <span title={m.name}><b>{m.name}</b><em>{m.schedule && <><i className="nxsn-clock">⏱ {scheduleShort(m.schedule)}</i> · </>}{targetText(m, data)}</em></span>
                      </div>
                      <div className="nxsn-track">
                        {data.weekStarts.map((_, j) => <i key={j} className="gl" style={{ left: pct(j, W) }} />)}
                        <span className="nxsn-today" style={{ left: pct(today, W) }} />
                        <button
                          type="button" className={`nxsn-bar${r.openEnd ? " open-end" : ""}${newId === m.id ? " new" : ""}`}
                          style={{ ...col, left: pct(Math.max(0, r.a), W), width: `calc(${pct(Math.min(W, r.b) - Math.max(0, r.a), W)} - 3px)` }}
                          aria-label={`${m.name} — ดูรายละเอียด`} onClick={() => setMediaId(m.id)}
                        ><span className="n">{m.name}</span></button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button type="button" className="nx-chip" style={{ justifySelf: "start" }} onClick={() => setHistOpen(true)}>ประวัติการออกอากาศ</button>
              <div className="nxsn-head" style={{ marginTop: 4 }}>
                <h2>ความครอบคลุมรายสาขา</h2>
                <div className="nxsn-lgd">
                  <span><i className="ok" />มีสื่อเล่น (เข้ม = หลายสื่อ)</span>
                  <span><i className="gap" />ว่าง — กดเพื่อลงสื่อให้ช่วงนั้น</span>
                </div>
              </div>
              <div className="nxsn-cov">
                {covBranches.length === 0 && <p className="nxsn-foot">ยังไม่มีสาขาที่มีจอ — กด &quot;+ เพิ่มจอ&quot; ก่อน</p>}
                {covBranches.map((b) => (
                  <div key={b.id} className="nxsn-cr">
                    <b title={b.name}>{shortBranch(b.name)}</b>
                    <div className="nxsn-cw">
                      {b.coverage.map((n, j) => {
                        return n > 0
                          ? <i key={j} style={{ "--n": Math.min(n, 3) } as React.CSSProperties} title={`${n} สื่อ`} />
                          : (
                            <button
                              key={j} type="button" className="gap"
                              aria-label={`${b.name} สัปดาห์ ${labels[j]?.full ?? ""} ไม่มีสื่อ — ลงสื่อให้ช่วงนี้`}
                              onClick={() => can.create ? setUpload({ mode: "new", siteId: b.id, week: j }) : toast.info("ไม่มีสิทธิ์ลงสื่อ")}
                            />
                          );
                      })}
                      <span className="nxsn-today" style={{ left: pct(today, W) }} />
                    </div>
                  </div>
                ))}
              </div>
              {nearest && (
                <div className="nxsn-gapnote">
                  <b>{gaps.length} สาขาจะไม่มีสื่อในช่วงข้างหน้า</b>
                  <span>ใกล้สุด: {shortBranch(nearest.b.name)} ตั้งแต่สัปดาห์ {labels[nearest.j]?.full} — จอจะขึ้นโลโก้แทน</span>
                  {can.create && (
                    <button type="button" className="nx-chip" onClick={() => setUpload({ mode: "new", siteId: nearest.b.id, week: nearest.j })}>
                      ลงสื่อให้ {shortBranch(nearest.b.name)}…
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="nxsn-wall">
              {wall.length === 0 && <p className="nxsn-foot">ไม่มีจอในสถานะนี้</p>}
              {wall.map(({ b, all, items }) => {
                const on = all.filter((s) => s.status === "on" || s.status === "guest").length;
                return (
                  <div key={b.id} className="nxsn-branch">
                    <div className="nxsn-bh">
                      <b>{b.name}</b>
                      <span>
                        เล่นอยู่ {on}/{all.length} · เปิด {hoursLabel(b.hours)}
                        {can.update && <button type="button" className="nxsn-lnk" aria-label={`ตั้งค่าจอของ${b.name}`} onClick={() => setSiteId(b.id)}>ตั้งค่าสาขา</button>}
                      </span>
                    </div>
                    <div className="nxsn-screens">{items.map((s) => <Tile key={s.id} s={s} playing={nowPlaying(s)} data={data} onOpen={() => setScreenId(s.id)} />)}</div>
                  </div>
                );
              })}
              {!filter && noScreen.length > 0 && (
                <div className="nxsn-none">
                  <span><b>ยังไม่มีจอ</b> {noScreen.map((b) => shortBranch(b.name)).join(" · ")}</span>
                  {can.create && <button type="button" className="nx-chip" onClick={() => setPair({ relinkId: null })}>+ เพิ่มจอ</button>}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="nxsn-side">
          <GuestCard data={data} can={can} onSettings={() => setGuestDlg(true)} onDone={done} />
          <section className="nxsn-card nxsn-box" aria-labelledby="nxsn-h-care">
            <div className="nxsn-head"><h2 id="nxsn-h-care">จอที่ต้องดูแล</h2></div>
            <div className="nxsn-care">
              {care.length === 0 && <p className="nxsn-foot">ทุกจอปกติ</p>}
              {care.map((s) => (
                <button key={s.id} type="button" className="nxsn-cv" onClick={() => setScreenId(s.id)}>
                  <i className="nxsn-dot" style={statusTone(s.status)} />
                  <b>{s.name} · {shortBranch(s.siteName)}</b>
                  <span>{STATUS_LABEL[s.status]} — {statusWhy(s, data.nowISO)}</span>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <SignageUploadDialog
        open={upload} data={data} onClose={() => setUpload(null)}
        onSaved={(id, created) => { setUpload(null); setMediaId(null); setTab("plan"); if (created) setNewId(id); done(); }}
      />
      <SignageMediaDialog
        media={openMedia} data={data} can={can} onClose={() => setMediaId(null)}
        onEdit={(m) => { setMediaId(null); setUpload({ mode: "edit", media: m }); }} onDone={() => { setMediaId(null); done(); }}
      />
      <SignageScreenDialog
        screen={openScreen} playing={openScreen ? nowPlaying(openScreen) : null} data={data} can={can}
        onClose={() => setScreenId(null)} onDone={() => { setScreenId(null); done(); }}
        onRelink={(id) => { setScreenId(null); setPair({ relinkId: id }); }}
      />
      <SignagePairDialog
        open={pair} data={data} onClose={() => setPair(null)}
        onPaired={() => { setPair(null); setTab("wall"); setFilter(null); done(); }}
      />
      <SignageSiteDialog branch={openSite} data={data} onClose={() => setSiteId(null)} onDone={done} />
      <SignageHistoryDialog open={histOpen} data={data} onClose={() => setHistOpen(false)} />
      <SignageBroadcastDialog open={bcDlg} data={data} onClose={() => setBcDlg(null)} onDone={() => { setBcDlg(null); router.refresh(); }} />
      <SignageGuestDialog open={guestDlg} data={data} onClose={() => setGuestDlg(false)} onDone={() => { setGuestDlg(false); done(); }} />
    </div>
  );
}

/** จอหนึ่งเครื่องบนผนังจอ — ภาพทีวี (แนวนอน/ตั้ง) + ชื่อ + ยี่ห้อ/แนว + สถานะ */
function Tile({ s, playing, data, onOpen }: { s: SignageScreenRow; playing: SignageMediaRow | null; data: SignagePageData; onOpen: () => void }) {
  const port = s.orientation !== "land";
  const guestUrl = s.status === "guest" ? guestUrlFor(s.id, data) : null;
  const info = parseInfo(s.lastInfo);
  let glass: React.ReactNode;
  if (s.status === "guest") glass = <span className="nxsn-glass web">{guestUrl ? urlLabel(guestUrl) : "โหมดแขก"}</span>;
  else if (s.status === "on" && playing) {
    const tv = thumbVar(playing);
    glass = <span className={`nxsn-glass${tv ? " img" : ""}`} style={tv ?? mediaColors(playing.id)}>{playing.name}</span>;
  }
  else glass = <span className="nxsn-glass off">{s.status === "off" ? "ปิดอยู่" : s.status === "empty" ? "จอพัก (โลโก้)" : "ไม่มีสัญญาณ"}</span>;
  const sub = [info.device ?? s.location ?? s.siteName, port ? "แนวตั้ง" : "แนวนอน"].join(" · ");
  return (
    <button type="button" className="nxsn-scr" data-o={port ? "port" : "land"} aria-label={`${s.name} — ${STATUS_LABEL[s.status]} ดูรายละเอียด`} onClick={onOpen}>
      <span className="nxsn-tv">{glass}{s.status === "guest" && <span className="nxsn-tag">แขก</span>}</span>
      <span className="nxsn-sm">
        <b>{s.name}</b>
        <span>{sub}</span>
        <span className="nxsn-st"><i className="nxsn-dot" style={statusTone(s.status)} />{STATUS_LABEL[s.status]} · {seenLabel(s.lastSeenAt, data.nowISO)}</span>
      </span>
    </button>
  );
}

/** แถบประกาศด่วน (แดง = กำลังประกาศ · ปกติ = ตั้งเวลาไว้) — ตามแบบ docs/mockups/signage-broadcast.src.html ส่วนที่ 3 */
function BroadcastBar({ b, data, can, onEdit, onDone }: { b: SignageBroadcastRow; data: SignagePageData; can: SignageCan; onEdit: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  const where = b.targetMode === "all" ? "ทุกสาขา"
    : b.targetMode === "sites" ? data.branches.filter((x) => b.siteIds.includes(x.id)).map((x) => shortBranch(x.name)).join(" · ")
      : data.screens.filter((x) => b.screenIds.includes(x.id)).map((x) => x.name).join(" · ");
  const day = (iso: string) => new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short" }).format(new Date(iso));
  const sameDay = (iso: string) => day(iso) === day(data.nowISO);
  const t = (iso: string) => `${sameDay(iso) ? "" : `${day(iso)} `}${hm(iso)} น.`;
  const until = b.endsAt ? `ถึง ${t(b.endsAt)}` : "จนกว่าจะกดปิด";
  async function end() {
    if (busy) return;
    const ok = await confirm({
      title: b.active ? "ปิดประกาศด่วน?" : "ยกเลิกประกาศที่ตั้งเวลาไว้?",
      description: b.active ? `จอ ${b.screenCount} จอจะกลับไปเล่นตามเดิมในไม่กี่วินาที` : "ประกาศนี้จะไม่ขึ้นจอตามเวลาที่ตั้งไว้",
      confirmLabel: b.active ? "ปิดประกาศ" : "ยกเลิกประกาศ", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await endBroadcast(b.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ไม่สำเร็จ"); return; }
    toast.success(b.active ? "ปิดประกาศแล้ว — จอกลับไปทำตามเดิม" : "ยกเลิกประกาศแล้ว");
    onDone();
  }
  const resolve = (s: { builtin: "semed-logo" } | { path: string }) => ("builtin" in s ? "/semed-logo.png" : b.docUrls[s.path] ?? null);
  return (
    <div className={`nxsn-live-b${b.active ? "" : " soon"}`} role="status">
      <div className={`nxsn-mini ${slideFontClass}`}>
        {b.doc ? <SlideThumb doc={b.doc} ori="land" width={112} resolve={resolve} /> : <i className="web" />}
      </div>
      <div>
        <b>{b.active ? `กำลังประกาศด่วนบน ${b.screenCount} จอ` : `ตั้งเวลาประกาศด่วน ${t(b.startsAt)}`} · {where || "ไม่มีจอ"}</b>
        <span>&quot;{b.title}&quot;{b.mediaName ? ` (สื่อ ${b.mediaName})` : ""} · {b.active ? `เริ่ม ${t(b.startsAt)}` : `${b.screenCount} จอ`} · {until}{b.createdByEmail ? ` · โดย ${b.createdByEmail.split("@")[0]}` : ""}</span>
      </div>
      {can.update && (
        <div className="nxsn-acts">
          <button type="button" className="nx-chip" onClick={onEdit}>แก้ไข</button>
          <button type="button" className={`nxsn-go${b.active ? " crit" : ""}`} disabled={busy} onClick={end}>{b.active ? "ปิดประกาศ" : "ยกเลิก"}</button>
        </div>
      )}
      {dialog}
    </div>
  );
}

function guestUrlFor(screenId: number, data: SignagePageData): string | null {
  if (!data.override) return null;
  const p = data.presets.find((x) => x.id === data.override!.presetId);
  return p?.items.find((i) => i.screenId === screenId)?.url ?? null;
}

/** การ์ดต้อนรับแขก — สวิตช์เริ่ม/จบโหมดแขก + เลือกระยะเวลา + รายการจอ → หน้าเว็บ */
function GuestCard({ data, can, onSettings, onDone }: { data: SignagePageData; can: SignageCan; onSettings: () => void; onDone: () => void }) {
  const ov = data.override;
  const [presetId, setPresetId] = useState<number | null>(ov?.presetId ?? data.presets[0]?.id ?? null);
  useEffect(() => {
    if (ov) setPresetId(ov.presetId);
    else setPresetId((cur) => (cur !== null && data.presets.some((p) => p.id === cur) ? cur : data.presets[0]?.id ?? null));
  }, [ov, data.presets]);
  const preset = data.presets.find((p) => p.id === (ov?.presetId ?? presetId)) ?? null;
  const defChoice: GuestChoice = preset?.defaultMinutes === 30 ? "30" : "120";
  const [choice, setChoice] = useState<GuestChoice>(defChoice);
  // เปลี่ยนชุด หรือบันทึกค่าเริ่มต้นของชุดใหม่ → กลับไปใช้ค่าเริ่มต้นของชุดนั้น
  useEffect(() => { setChoice(defChoice); }, [preset?.id, defChoice]);
  const [busy, setBusy] = useState(false);
  const on = !!ov;

  async function toggle() {
    if (busy) return;
    if (!on && !preset) { onSettings(); return; }
    setBusy(true);
    const r = on ? await endOverride(ov!.id) : await startOverride(preset!.id, choice);
    setBusy(false);
    if (!r.ok) { toast.error(r.fieldErrors?.choice ?? r.error ?? "ไม่สำเร็จ"); return; }
    toast.success(on ? "ปิดโหมดแขกแล้ว — จอกลับไปเล่นสื่อปกติ" : "เปิดโหมดแขกแล้ว");
    onDone();
  }

  const title = preset?.name ?? "ต้อนรับแขกเยี่ยมชม";
  const state = on
    ? ov!.endsAt ? `เปิดอยู่ · กลับปกติเอง ${hm(ov!.endsAt)} น.` : "เปิดอยู่ · จนกว่าจะกดปิด"
    : preset ? `ปิดอยู่ · เปิดแล้วค้าง ${CHOICE_SHORT[choice]}` : "ยังไม่ได้ตั้งชุดหน้าเว็บ";
  const names = new Map(data.screens.map((s) => [s.id, s.name]));
  return (
    <section className={`nxsn-card nxsn-guest${on ? " on" : ""}`} aria-label="โหมดต้อนรับแขก">
      <div className="nxsn-sw">
        <div><b>{title}</b><span>{state}</span></div>
        <button
          type="button" className="nxsn-tg" role="switch" aria-checked={on} aria-label={title}
          disabled={busy || !can.update} title={can.update ? undefined : "ไม่มีสิทธิ์แก้ไข"} onClick={toggle}
        />
      </div>
      {preset && (
        <ul className="nxsn-gl">
          {preset.items.map((it) => (
            <li key={it.screenId}><i className="nxsn-dot" style={{ "--t": "var(--nx-info)" } as React.CSSProperties} /><span>{names.get(it.screenId) ?? `จอ #${it.screenId}`} → {urlLabel(it.url)}</span></li>
          ))}
        </ul>
      )}
      {!on && data.presets.length > 1 && (
        <div className="nxsn-f" role="group" aria-label="ชุดหน้าเว็บ"><span>ชุด</span>
          <div className="nxsn-tgt">
            {data.presets.map((p) => (
              <button key={p.id} type="button" className="nxsn-pick" aria-pressed={presetId === p.id} onClick={() => setPresetId(p.id)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}
      {!on && preset && (
        <div className="nxsn-f" role="group" aria-label="ค้างไว้นาน"><span>ค้างไว้นาน</span>
          <div className="nxsn-tgt">
            {GUEST_CHOICES.map((c) => (
              <button key={c.v} type="button" className="nxsn-pick" aria-pressed={choice === c.v} onClick={() => setChoice(c.v)}
                title={c.v === defChoice ? "ค่าเริ่มต้นของชุดนี้" : undefined}>{c.label}</button>
            ))}
          </div>
        </div>
      )}
      {on && <div className="nxsn-live"><i className="nxsn-dot" />จอ {data.counts.guest} เครื่องเปลี่ยนแล้ว</div>}
      {(can.update || can.create) && <button type="button" className="nx-chip" style={{ justifySelf: "start" }} onClick={onSettings}>ตั้งค่าโหมดเฉพาะกิจ…</button>}
    </section>
  );
}
