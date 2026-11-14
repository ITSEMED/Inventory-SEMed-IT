"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, CalendarDays, Check, History, Link2, MoreHorizontal, Plus, Search, Undo2 } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/use-confirm";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import {
  LOAN_GROUPS, boardBar, boardDays, countLoans, deviceState, elapsedPct, loanDays, loanGroup, matchesLoanFilter,
  shortDate, shortRange, sortQueue, dayDiff, type LoanFilter, type LoanGroup, type OpenLoanStatus,
} from "@/lib/loans/loan-view.pure";
import type { LoanableAsset } from "@/app/loan-request/loan-device-picker";
import { CreateLoanDialog } from "./create-loan-dialog";
import { EditLoanDialog } from "./edit-loan-dialog";
import { ExtendLoanDialog } from "./extend-loan-dialog";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "./loan-custody-dialog";
import "@/styles/nx-theme.css";
import "./nx-loans.css";

export type LoanQueueRow = {
  id: number;
  loanNo: string;
  status: OpenLoanStatus;
  /** id ของแถว Asset (ใช้จับคู่กับเครื่องในตารางจอง) — คนละอย่างกับ assetId ที่เป็นรหัสอุปกรณ์ */
  assetDbId: number;
  assetId: string;
  deviceLabel: string;
  borrowerFullName: string;
  borrowerName: string;
  borrowerSurname: string | null;
  borrowerPhone: string | null;
  departmentId: number | null;
  departmentName: string | null;
  purpose: string;
  note: string | null;
  /** yyyy-mm-dd */
  start: string;
  end: string;
  /** "วันนี้" / "เมื่อวาน" / "3 วันที่แล้ว" — คิดฝั่ง server ตามเวลาไทย */
  requestedAgo: string;
  /** true = มาจากฟอร์มสาธารณะ /loan-request · false = IT คีย์เอง */
  fromForm: boolean;
  /** จำนวนเครื่องในคำขอเดียวกัน (requestGroupToken) — 1 = ขอเครื่องเดียว */
  groupSize: number;
  trackToken: string | null;
  assetLoanAccessories: string[];
  handoverAccessories: string[];
  attachments: LoanCustodyDialogData["attachments"];
};

export type LoanDeviceRow = { id: number; assetId: string; name: string; sublabel: string };

export type LoanDoneRow = {
  loanNo: string;
  borrowerFullName: string;
  device: string;
  start: string;
  end: string;
  result: string;
  tone: "ok" | "warn" | "crit" | "plain";
};

const PER_PAGE = 20;
const FILTER_LABEL: Record<Exclude<LoanFilter, "all">, string> = {
  requested: "รออนุมัติ", approved: "รอมารับเครื่อง", picked: "กำลังยืม", overdue: "เกินกำหนดคืน",
};
const BAR_LABEL = { out: "กำลังยืม", late: "เกินกำหนดคืน", ok: "อนุมัติแล้ว รอมารับ", req: "รออนุมัติ", done: "คืนแล้ว" } as const;

const firstName = (full: string) => full.split(" ")[0];

export function LoansNxView({
  loans, devices, done, today, todayLabel, publicFormUrl, loanableAssets, departments, currentUser,
}: {
  loans: LoanQueueRow[];
  devices: LoanDeviceRow[];
  done: LoanDoneRow[];
  /** yyyy-mm-dd ตามเวลาไทย จาก server */
  today: string;
  todayLabel: string;
  publicFormUrl: string;
  loanableAssets: LoanableAsset[];
  departments: { id: number; name: string }[];
  currentUser: { id: number | null; fullName: string };
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<LoanFilter>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  // หน้าต่างที่เปิดจากเมนูของแถวต้องวาดนอกเมนู (วางใต้ DropdownMenuContent แล้วถูกถอดออกพร้อมเมนู)
  const [rowDialog, setRowDialog] = useState<{ kind: "edit" | "extend"; loan: LoanQueueRow } | null>(null);
  // คิวอื่นของเครื่องเดียวกัน (หน้าต่างแก้ไขวัน/ต่ออายุใช้ปิดวันที่ชน) — loans คือใบที่ยังเปิดอยู่ทั้งหมด
  // (requested/approved/picked_up) ชุดเดียวกับที่ server ใช้กันชนใน assetHasLoanConflict
  const otherBookingsOf = (loan: LoanQueueRow) => loans
    .filter((l) => l.assetDbId === loan.assetDbId && l.id !== loan.id && l.end >= today)
    .map((l) => ({ from: l.start, to: l.end }));
  const [create, setCreate] = useState<{ key: number; assetId: number | null } | null>(null);

  const counts = useMemo(() => countLoans(loans, today), [loans, today]);
  const byDevice = useMemo(() => {
    const m = new Map<number, LoanQueueRow[]>();
    for (const l of loans) m.set(l.assetDbId, [...(m.get(l.assetDbId) ?? []), l]);
    return m;
  }, [loans]);
  const states = useMemo(() => devices.map((d) => ({ device: d, loans: byDevice.get(d.id) ?? [], state: deviceState(byDevice.get(d.id) ?? [], today) })), [devices, byDevice, today]);
  const freeCount = states.filter((s) => s.state.kind === "free").length;
  const days = useMemo(() => boardDays(today), [today]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = loans.filter((l) => matchesLoanFilter(l, filter, today) &&
      (!q || `${l.borrowerFullName} ${l.loanNo} ${l.departmentName ?? ""} ${l.purpose} ${l.deviceLabel} ${l.assetId}`.toLowerCase().includes(q)));
    return sortQueue(rows, today);
  }, [loans, filter, query, today]);
  const groupTotals = useMemo(() => {
    const t: Record<LoanGroup, number> = { overdue: 0, requested: 0, approved: 0, out: 0 };
    for (const l of shown) t[loanGroup(l, today)] += 1;
    return t;
  }, [shown, today]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, pages);
  const slice = shown.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  function pickFilter(f: Exclude<LoanFilter, "all">) { setFilter((cur) => (cur === f ? "all" : f)); setPage(1); }

  function run(fn: (id: number) => Promise<{ success: boolean; error?: string }>, id: number, okMsg: string) {
    startTransition(async () => {
      const r = await fn(id);
      if (r.success) { toast.success(okMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  // ถามยืนยันให้เสร็จก่อนแล้วค่อยเปิด transition (await confirm ใน startTransition ทำให้กล่องไม่ขึ้น — ดู use-confirm.tsx)
  async function cancel(l: LoanQueueRow) {
    const ok = await confirm({
      title: l.status === "requested" ? "ไม่อนุมัติคำขอนี้?" : "ยกเลิกใบยืมนี้?",
      description: `${l.loanNo} · ${l.borrowerFullName} ขอยืม ${l.deviceLabel} ${shortRange(l.start, l.end)} — ใบจะถูกปิดเป็น "ยกเลิก" และช่วงวันที่จองไว้จะว่างให้คนอื่นยืมได้ ย้อนกลับไม่ได้`,
      confirmLabel: l.status === "requested" ? "ไม่อนุมัติ" : "ยกเลิกใบยืม",
    });
    if (!ok) return;
    run(cancelLoan, l.id, "ยกเลิกแล้ว");
  }
  async function copy(text: string, okMsg: string) {
    try { await navigator.clipboard.writeText(text); toast.success(okMsg); } catch { toast.error("คัดลอกไม่สำเร็จ"); }
  }

  /** คอลัมน์เวลา: บอกสิ่งที่ต้องรู้ของขั้นนั้น */
  function when(l: LoanQueueRow) {
    const g = loanGroup(l, today), n = loanDays(l);
    const holder = l.status === "picked_up" ? null : (byDevice.get(l.assetDbId) ?? []).find((x) => x.status === "picked_up") ?? null;
    const stuck = holder && (
      <span className={`nxln-t ${holder.end < today ? "crit" : "warn"}`}>
        เครื่องยังอยู่กับ {firstName(holder.borrowerFullName)}{holder.end < today ? " (เกินกำหนด)" : ` ถึง ${shortDate(holder.end)}`}
      </span>
    );
    if (g === "overdue") return (<>
      <b className="nxln-t crit">เกินกำหนด {dayDiff(today, l.end)} วัน</b>
      <div className="nxln-span crit" aria-hidden="true"><i style={{ width: "100%" }} /></div>
      <span>รับไป {shortDate(l.start)} · กำหนดคืน {shortDate(l.end)}</span>
    </>);
    if (g === "out") {
      const left = dayDiff(l.end, today);
      return (<>
        <b className={`nxln-t ${left === 0 ? "warn" : "plain"}`}>{left === 0 ? "ครบกำหนดคืนวันนี้" : `คืน ${shortDate(l.end)} · เหลือ ${left} วัน`}</b>
        <div className={`nxln-span${left === 0 ? " warn" : ""}`} aria-hidden="true"><i style={{ width: `${elapsedPct(l, today)}%` }} /></div>
        <span>รับไป {shortDate(l.start)} · ยืม {n} วัน</span>
      </>);
    }
    if (g === "approved") {
      const late = dayDiff(today, l.start);
      return (<>
        <b className={`nxln-t ${late > 0 ? "warn" : late === 0 ? "info" : "plain"}`}>{late > 0 ? `เลยวันนัดรับ ${late} วัน` : late === 0 ? "นัดรับวันนี้" : `นัดรับ ${shortDate(l.start)}`}</b>
        <span>กำหนดคืน {shortDate(l.end)} · ยืม {n} วัน</span>
        {stuck}
      </>);
    }
    return (<>
      <b className="nxln-t plain">{shortRange(l.start, l.end)} · {n} วัน</b>
      <span>ขอมา {l.requestedAgo}</span>
      {stuck}
    </>);
  }

  function rowAction(l: LoanQueueRow) {
    if (l.status === "requested") return (
      <button type="button" className="nxln-btn sm" disabled={pending} onClick={() => run(approveLoan, l.id, "อนุมัติแล้ว")} aria-label={`อนุมัติ ${l.loanNo}`}>
        <Check aria-hidden="true" />อนุมัติ
      </button>
    );
    const handover = l.status === "approved";
    const data: LoanCustodyDialogData = {
      id: l.id, loanNo: l.loanNo, assetLabel: `${l.assetId} · ${l.deviceLabel}`, borrowerFullName: l.borrowerFullName,
      defaultAccessories: handover ? l.assetLoanAccessories : l.handoverAccessories,
      attachments: l.attachments.filter((a) => a.phase === (handover ? "handover" : "returned")),
    };
    // LoanCustodyDialog ครอบ trigger ด้วย span role="button" ให้เอง — ส่งเป็น span ไม่ซ้อนปุ่มในปุ่ม
    return (
      <LoanCustodyDialog
        loan={data} phase={handover ? "handover" : "returned"} currentUser={currentUser}
        trigger={<span className="nxln-btn sm">{handover ? <ArrowRight aria-hidden="true" /> : <Undo2 aria-hidden="true" />}{handover ? "ส่งมอบเครื่อง" : "รับคืน"}</span>}
      />
    );
  }

  return (
    <div className="nxln">
      <div className="nxln-page nx-enter">
        <header className="nxln-head">
          <div>
            <h1>ยืม-คืนอุปกรณ์</h1>
            <p>{todayLabel} · {loans.length ? `${loans.length.toLocaleString()} ใบที่ยังเปิดอยู่` : "ไม่มีใบยืมที่เปิดอยู่"}</p>
          </div>
          <div className="nxln-acts">
            <Link className="nxln-btn" href="/loans/calendar"><CalendarDays aria-hidden="true" />ปฏิทิน</Link>
            <Link className="nxln-btn" href="/loans/history"><History aria-hidden="true" />ประวัติ</Link>
            <button type="button" className="nxln-btn" onClick={() => copy(publicFormUrl, "คัดลอกลิงก์ฟอร์มขอยืมแล้ว")}><Link2 aria-hidden="true" />คัดลอกลิงก์ฟอร์มขอยืม</button>
            <button type="button" className="nxln-btn solid" onClick={() => setCreate({ key: Date.now(), assetId: null })}><Plus aria-hidden="true" />สร้างรายการยืม</button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="nxln-btn ic" aria-label="เพิ่มเติม"><MoreHorizontal aria-hidden="true" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild><a href={publicFormUrl} target="_blank" rel="noreferrer">เปิดฟอร์มขอยืมของพนักงาน</a></DropdownMenuItem>
                <DropdownMenuItem asChild><Link href="/loans/report">รายงานการยืม</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <section className="nxln-flow" aria-label="สรุปตามขั้นของงาน">
          <FlowCell label="รออนุมัติ" n={counts.requested} note={counts.requested ? "จากฟอร์มพนักงาน" : "ไม่มีคำขอค้าง"} pressed={filter === "requested"} onClick={() => pickFilter("requested")} />
          <FlowCell cls="step" label="รอมารับเครื่อง" n={counts.approved} note={counts.pickupDue ? `ถึงวันนัดรับแล้ว ${counts.pickupDue} ใบ` : "อนุมัติแล้ว"} pressed={filter === "approved"} onClick={() => pickFilter("approved")} />
          <FlowCell cls="step" label="กำลังยืม" n={counts.out + counts.overdue} note={counts.dueToday ? `ครบกำหนดวันนี้ ${counts.dueToday} ใบ` : "ยังไม่คืน"} pressed={filter === "picked"} onClick={() => pickFilter("picked")} />
          <FlowCell cls={`crit${counts.overdue ? " on" : ""}`} label="เกินกำหนดคืน" n={counts.overdue} note={counts.overdue ? "ต้องตามคืน" : "ไม่มีของค้าง"} pressed={filter === "overdue"} onClick={() => pickFilter("overdue")} />
          <div className="nxln-st flat">
            <small>เครื่องว่างตอนนี้</small>
            <b>{freeCount}<i>จาก {devices.length}</i></b>
            <span>เครื่องที่เปิดให้ยืม</span>
          </div>
        </section>

        <section className="nxln-pool" aria-label="ตารางจองเครื่อง">
          <div className="nxln-ph"><h2>ตารางจองเครื่อง · 14 วัน</h2><span>ว่าง {freeCount} จาก {devices.length} เครื่อง</span></div>
          {devices.length === 0 ? (
            <div className="nxln-empty"><b>ยังไม่มีเครื่องที่เปิดให้ยืม</b>เปิดสวิตช์ “ให้ยืมได้” ที่หน้าของอุปกรณ์ แล้วเครื่องจะขึ้นที่นี่</div>
          ) : (
            <div>
              <div className="nxln-brow hd">
                <div />
                <div className="nxln-days" aria-hidden="true">
                  {days.map((d) => <span key={d.iso} className={d.isToday ? "now" : d.isSunday ? "off" : undefined}><span>{d.dow}</span>{d.day}</span>)}
                </div>
                <div />
              </div>
              {states.map(({ device: d, loans: mine, state: s }) => (
                <div className="nxln-brow" key={d.id}>
                  <div className="nxln-bl">
                    <b><Link href={`/assets/item/${d.assetId}`}>{d.name}</Link></b>
                    <small>{d.sublabel}</small>
                    {s.kind === "late" && <span className="nxln-t crit">ถูกยืม · เกินกำหนด {dayDiff(today, s.holder.end)} วัน</span>}
                    {s.kind === "out" && <span className="nxln-t warn">ถูกยืม · คืน {shortDate(s.holder.end)}</span>}
                    {s.kind === "waiting" && <span className="nxln-t info">รอผู้ยืมมารับ · นัด {shortDate(s.next.start)}</span>}
                    {s.kind === "free" && <span className="nxln-t ok">ว่าง{s.until ? ` ถึง ${shortDate(s.until)}` : ""}</span>}
                  </div>
                  <div className="nxln-track" role="img" aria-label={`ตารางจองของ ${d.name}: ${mine.length ? mine.map((l) => `${l.borrowerFullName} ${shortRange(l.start, l.end)} ${BAR_LABEL[boardBar(l, today)?.kind ?? "req"]}`).join(", ") : "ไม่มีการจอง"}`}>
                    {days.map((x) => <i key={x.iso} className={x.isToday ? "now" : undefined} />)}
                    {mine.map((l) => {
                      const bar = boardBar(l, today);
                      return bar && (
                        <span key={l.id} className={`nxln-bk ${bar.kind}`} style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }} title={`${l.borrowerFullName} · ${shortRange(l.start, l.end)} · ${BAR_LABEL[bar.kind]}`}>
                          {firstName(l.borrowerFullName)}
                        </span>
                      );
                    })}
                  </div>
                  <div className="nxln-bslot">
                    {s.kind === "free" && <button type="button" className="nxln-btn sm" onClick={() => setCreate({ key: Date.now(), assetId: d.id })} aria-label={`ให้ยืม ${d.name}`}>ให้ยืม</button>}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="nxln-bfoot">
            <div className="nxln-lgd">
              {(["out", "late", "ok", "req"] as const).map((k) => <span key={k}><i className={`nxln-bk ${k}`} />{BAR_LABEL[k]}</span>)}
            </div>
            <div className="nxln-pf"><Link href="/loans/calendar">เปิดปฏิทินเต็มเดือน</Link></div>
          </div>
        </section>

        {loans.length > 0 && (
          <div className="nxln-bar">
            <div className="nxln-find">
              <Search aria-hidden="true" />
              <input className="nxln-in" type="search" placeholder="ค้นหา: ชื่อผู้ยืม เครื่อง หรือเลขที่ใบ" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} aria-label="ค้นหาใบยืม" />
            </div>
            {filter !== "all" && (
              <button type="button" className="nxln-clear" onClick={() => { setFilter("all"); setPage(1); }}>กำลังดู: {FILTER_LABEL[filter]} {shown.length} ใบ · ล้าง</button>
            )}
          </div>
        )}

        <section className="nxln-q" aria-label="คิวยืม-คืน">
          {slice.length === 0 ? (
            loans.length
              ? <div className="nxln-empty"><b>ไม่พบใบยืมตามที่ค้นหา</b>ลองพิมพ์คำอื่น หรือกดล้างตัวกรอง</div>
              : <div className="nxln-empty"><b>ไม่มีใบยืมที่ต้องทำ</b>คำขอจากฟอร์มพนักงานจะขึ้นที่นี่ทันที · ใบที่คืนแล้วอยู่ในประวัติการยืม</div>
          ) : slice.map((l, idx) => {
            const g = loanGroup(l, today), meta = LOAN_GROUPS.find((x) => x.key === g)!;
            const head = idx === 0 || loanGroup(slice[idx - 1], today) !== g;
            return (
              <Fragment key={l.id}>
                {head && <div className={`nxln-gh ${meta.tone}`} role="heading" aria-level={2}>{meta.label} <i>{groupTotals[g]} ใบ</i></div>}
                <article className="nxln-row">
                  <div className="nxln-who">
                    <Link href={`/loans/${l.loanNo}`}>{l.borrowerFullName}<code>{l.loanNo}</code></Link>
                    <span>{[l.departmentName, l.purpose, l.fromForm ? "ฟอร์มพนักงาน" : "IT คีย์เอง"].filter(Boolean).join(" · ")}</span>
                    {l.note && <span>หมายเหตุ: {l.note}</span>}
                  </div>
                  <div className="nxln-dev">
                    <b>{l.deviceLabel}</b>
                    <span>{[l.assetId, l.groupSize > 1 ? `คำขอเดียวกัน ${l.groupSize} เครื่อง` : null, l.assetLoanAccessories.length ? `พร้อม ${l.assetLoanAccessories.join(" ")}` : null].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="nxln-when">{when(l)}</div>
                  <div className="nxln-rowacts">
                    {rowAction(l)}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" className="nxln-btn ic" aria-label={`เพิ่มเติม ${l.loanNo}`}><MoreHorizontal aria-hidden="true" /></button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild><Link href={`/loans/${l.loanNo}`}>เปิดใบยืม</Link></DropdownMenuItem>
                        <DropdownMenuItem asChild><Link href={`/assets/item/${l.assetId}`}>เปิดหน้าอุปกรณ์</Link></DropdownMenuItem>
                        {l.trackToken && <DropdownMenuItem onSelect={() => { void copy(`${window.location.origin}/track-loan/${l.trackToken}`, "คัดลอกลิงก์ติดตามแล้ว"); }}>คัดลอกลิงก์ติดตามให้ผู้ยืม</DropdownMenuItem>}
                        <DropdownMenuItem onSelect={() => setRowDialog({ kind: "edit", loan: l })}>{l.status === "picked_up" ? "แก้ไขข้อมูลผู้ยืม" : "แก้ไขใบยืม / เปลี่ยนวัน"}</DropdownMenuItem>
                        {l.status === "picked_up" && <DropdownMenuItem onSelect={() => setRowDialog({ kind: "extend", loan: l })}>ต่ออายุการยืม</DropdownMenuItem>}
                        {l.status !== "requested" && <DropdownMenuItem asChild><Link href={`/loans/${l.loanNo}/print`}>พิมพ์ใบยืม</Link></DropdownMenuItem>}
                        {l.status !== "picked_up" && (
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => { void cancel(l); }}>{l.status === "requested" ? "ไม่อนุมัติ (ยกเลิกคำขอ)" : "ยกเลิกใบยืม"}</DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              </Fragment>
            );
          })}
        </section>
        {pages > 1 && (
          <div className="nxln-pager">
            <span>{((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, shown.length).toLocaleString()} จาก {shown.length.toLocaleString()}</span>
            <div>
              <button type="button" className="nxln-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
              <button type="button" className="nxln-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
            </div>
          </div>
        )}

        {done.length > 0 && (
          <section className="nxln-pool" aria-label="คืนล่าสุด">
            <div className="nxln-ph"><h2>คืนล่าสุด</h2><span>ใบที่ปิดแล้ว {done.length} ใบล่าสุด</span></div>
            <div>
              {done.map((x) => (
                <div className="nxln-done" key={x.loanNo}>
                  <div className="nxln-who"><Link href={`/loans/${x.loanNo}`}>{x.borrowerFullName}<code>{x.loanNo}</code></Link></div>
                  <span>{x.device}</span>
                  <span>{shortRange(x.start, x.end)}</span>
                  <b className={`nxln-t ${x.tone}`}>{x.result}</b>
                </div>
              ))}
            </div>
            <div className="nxln-pf"><Link href="/loans/history">ดูประวัติการยืมทั้งหมด</Link></div>
          </section>
        )}
      </div>

      {create && (
        <CreateLoanDialog
          key={create.key} assets={loanableAssets} departments={departments} presetAssetId={create.assetId}
          controlled={{ open: true, onOpenChange: (o) => { if (!o) setCreate(null); } }}
        />
      )}
      {rowDialog?.kind === "edit" && (
        <EditLoanDialog
          key={rowDialog.loan.id} loanId={rowDialog.loan.id} departments={departments}
          dates={rowDialog.loan.status === "picked_up" ? undefined : { start: rowDialog.loan.start, end: rowDialog.loan.end, otherBookings: otherBookingsOf(rowDialog.loan) }}
          initial={{
            borrowerName: rowDialog.loan.borrowerName, borrowerSurname: rowDialog.loan.borrowerSurname, borrowerPhone: rowDialog.loan.borrowerPhone,
            departmentId: rowDialog.loan.departmentId, purpose: rowDialog.loan.purpose, note: rowDialog.loan.note,
          }}
          controlled={{ open: true, onOpenChange: (o) => { if (!o) setRowDialog(null); } }}
        />
      )}
      {rowDialog?.kind === "extend" && (
        <ExtendLoanDialog
          key={rowDialog.loan.id} loanId={rowDialog.loan.id} currentEnd={rowDialog.loan.end}
          otherBookings={otherBookingsOf(rowDialog.loan)}
          controlled={{ open: true, onOpenChange: (o) => { if (!o) setRowDialog(null); } }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

function FlowCell({ cls = "", label, n, note, pressed, onClick }: { cls?: string; label: string; n: number; note: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`nxln-st ${cls}`} aria-pressed={pressed} onClick={onClick}>
      <small>{label}</small>
      <b>{n.toLocaleString()}</b>
      <span>{note}</span>
    </button>
  );
}
