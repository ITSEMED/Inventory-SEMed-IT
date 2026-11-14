"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, Download, Plus, Search, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { softDeleteAccessRequest } from "@/lib/actions/access-requests";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import {
  ACCESS_KIND_SHORT, ACCESS_STATUS_LABEL, ACCESS_STATUS_TONE, dayKeyDiff, isAccessOpen, isAccessWithIt, type AccessListRow,
} from "@/lib/access-request-view";
import type { AccessRequestStatus } from "@prisma/client";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-access.css";

const STAGES: readonly { key: string; label: string; match: (r: AccessListRow) => boolean }[] = [
  { key: "all", label: "ทั้งหมด", match: () => true },
  { key: "pending", label: "รออนุมัติ", match: (r) => r.status === "pending" },
  { key: "it", label: "IT กำลังดำเนินการ", match: (r) => isAccessWithIt(r.status) },
  { key: "completed", label: "เสร็จสิ้น", match: (r) => r.status === "completed" },
  { key: "rejected", label: "ไม่อนุมัติ", match: (r) => r.status === "rejected" },
  { key: "cancelled", label: "ยกเลิกแล้ว", match: (r) => r.status === "cancelled" },
];
const PAGE = 20;

type SortKey = "who" | "status" | "chain" | "at";
type Sort = { key: SortKey; dir: 1 | -1 } | null;
/** คอลัมน์ที่ซ่อนได้ — ผู้ขอ/สถานะ/ปุ่มพิจารณาซ่อนไม่ได้ (ข้อมูลที่ตัดสินใจต้องเห็นเสมอ) */
const HIDEABLE = [{ key: "sys", label: "ระบบที่ขอ" }, { key: "ch", label: "สายอนุมัติ" }, { key: "at", label: "ยื่นเมื่อ" }] as const;
type ColKey = (typeof HIDEABLE)[number]["key"];

/** ลำดับสถานะสำหรับเรียง: งานที่ต้องทำก่อน ที่จบแล้วทีหลัง */
const STATUS_RANK: Record<AccessRequestStatus, number> = { pending: 0, draft: 1, approved: 2, provisioning: 2, completed: 3, rejected: 4, cancelled: 5 };
const progressOf = (r: AccessListRow) => (r.steps.length ? r.steps.filter((s) => s === "approved").length / r.steps.length : 0);

/**
 * คอลัมน์ที่ซ่อน จำต่อเครื่อง (localStorage) — useSyncExternalStore กัน hydration mismatch และไม่ต้อง setState ใน effect
 * เขียนไม่ได้ (โหมดส่วนตัว/บล็อก) ก็ยังใช้ได้ในหน้านี้ผ่าน memory
 * ค่าว่าง = ผู้ใช้ยังไม่เคยเลือก (ใช้ค่าตามความกว้าง: เนื้อหา ≤ NARROW_PX ซ่อน "ระบบที่ขอ" เอง) · "none" = เลือกแล้วว่าแสดงทุกคอลัมน์
 */
const NARROW_PX = 1100;
const COLS_KEY = "cols:access-requests";
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
function readCols(): string {
  if (memory.has(COLS_KEY)) return memory.get(COLS_KEY)!;
  try { return localStorage.getItem(COLS_KEY) ?? ""; } catch { return ""; }
}
function writeCols(v: string) {
  memory.set(COLS_KEY, v);
  try { localStorage.setItem(COLS_KEY, v); } catch { /* ไม่จำข้ามครั้ง แต่ยังใช้ได้ในหน้านี้ */ }
  listeners.forEach((l) => l());
}
const subscribeCols = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export function AccessStatusBadge({ status, moved = false }: { status: AccessRequestStatus; moved?: boolean }) {
  // ใบที่ย้ายไปเป็นคำร้อง IT เก็บเป็น cancelled — ป้ายบอกตามจริงว่าย้ายไป ไม่ใช่ผู้ขอยกเลิก
  return (
    <span className="nxr-st" style={{ "--c": moved ? "var(--nx-info)" : ACCESS_STATUS_TONE[status] } as CSSProperties}>
      <span className="nxr-dot" aria-hidden="true" />{moved ? "ย้ายไปคำร้อง IT" : ACCESS_STATUS_LABEL[status]}
    </span>
  );
}

/** สรุปสายอนุมัติของแถว: บรรทัดบน = อยู่ขั้นไหน · บรรทัดล่าง = รอใคร (ชื่อคน)/ผลเป็นอย่างไร */
function chainInfo(r: AccessListRow, mine: boolean): { top: string; sub: string; tone?: "warn" | "crit" } {
  const n = r.steps.length;
  if (r.status === "pending" && r.current) {
    if (r.current.headMissing) return { top: `ขั้นที่ ${r.current.stepNo} จาก ${n}`, sub: "ยังไม่ได้ตั้งหัวหน้าแผนก", tone: "warn" };
    return { top: `ขั้นที่ ${r.current.stepNo} จาก ${n}`, sub: mine ? "รอคุณตัดสินใจ" : `รอ ${r.current.waitFor}` };
  }
  if (isAccessWithIt(r.status)) return { top: `อนุมัติครบ ${n} ขั้น`, sub: r.tasksTotal > 0 ? `งานของ IT เสร็จ ${r.tasksDone} จาก ${r.tasksTotal}` : "รอ IT แจ้งผลและปิดใบ" };
  if (r.status === "completed") return { top: `อนุมัติครบ ${n} ขั้น`, sub: r.noticeAt ? `แจ้งผลแล้ว ${formatDate(r.noticeAt)}` : "ปิดใบแล้ว" };
  if (r.status === "rejected" && r.rejected) {
    const who = r.rejected.by ? `โดย ${r.rejected.by}` : "ไม่ได้บันทึกชื่อผู้ตัดสินใจ";
    return { top: `ไม่อนุมัติที่ขั้นที่ ${r.rejected.stepNo}`, sub: r.rejected.note ? `${who} · ${r.rejected.note}` : who, tone: "crit" };
  }
  const done = r.steps.filter((s) => s === "approved").length;
  return { top: `อนุมัติแล้ว ${done} จาก ${n} ขั้น`, sub: r.status === "cancelled" ? "ยกเลิกก่อนอนุมัติครบ" : ACCESS_STATUS_LABEL[r.status] };
}

function compare(a: AccessListRow, b: AccessListRow, key: SortKey): number {
  switch (key) {
    case "who": return a.fullName.localeCompare(b.fullName, "th");
    case "status": return STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.createdAt.localeCompare(b.createdAt);
    case "chain": return progressOf(a) - progressOf(b) || STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "at": return a.createdAt.localeCompare(b.createdAt);
  }
}

const SORT_OPTIONS: readonly { value: string; label: string; sort: Sort }[] = [
  { value: "default", label: "เรียงตามค่าเริ่มต้น", sort: null },
  { value: "at-desc", label: "ยื่นล่าสุดก่อน", sort: { key: "at", dir: -1 } },
  { value: "at-asc", label: "ยื่นนานสุดก่อน", sort: { key: "at", dir: 1 } },
  { value: "who-asc", label: "ชื่อผู้ขอ ก–ฮ", sort: { key: "who", dir: 1 } },
  { value: "who-desc", label: "ชื่อผู้ขอ ฮ–ก", sort: { key: "who", dir: -1 } },
  { value: "status-asc", label: "สถานะ (ที่ต้องทำก่อน)", sort: { key: "status", dir: 1 } },
  { value: "chain-asc", label: "ความคืบหน้าสายอนุมัติ", sort: { key: "chain", dir: 1 } },
];
const sortValueOf = (s: Sort) => (s ? `${s.key}-${s.dir === 1 ? "asc" : "desc"}` : "default");

/**
 * หน้ารายการคำขอสิทธิ์ และหน้า "รอฉันอนุมัติ" (queue) — ตารางเขียนเอง ไม่ใช้ <DataTable>:
 * คอลัมน์ "สายอนุมัติ" (ขีดรายขั้น + รอใคร) และการ์ดบนจอแคบเป็นผังเฉพาะของธีม nx ตามแบบที่ผู้ใช้อนุมัติ
 * (docs/mockups/access-requests-nx-minimal.html) แบบเดียวกับตารางของ /design · ความสามารถที่ DataTable เคยให้
 * (เรียง ซ่อนคอลัมน์ ส่งออก Excel) ทำซ้ำไว้ที่นี่ตามที่ผู้ใช้สั่ง 2569-10-05
 */
export function AccessListView({ rows, mineIds, todayKey, canCreate, canDelete = false, queue = false }: {
  rows: AccessListRow[]; mineIds: number[]; todayKey: string; canCreate: boolean;
  /** มีสิทธิ์ access:delete — แสดงปุ่มลบท้ายแถว (ย้ายเข้าถังขยะ กู้คืนได้ที่ /settings/trash) */
  canDelete?: boolean;
  queue?: boolean;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [deleting, startDelete] = useTransition();
  // ถามยืนยันให้จบก่อนแล้วค่อย startTransition (เปิดกล่องจากใน transition ทำให้ปุ่มค้างเงียบบน React 19)
  async function removeRow(r: AccessListRow) {
    const ok = await confirm({
      title: `ลบคำขอ ${r.requestNo}?`,
      description: `คำขอของ ${r.fullName || "-"} จะย้ายไปถังขยะและหายจากรายการนี้ กู้คืนได้ที่ ตั้งค่า › ถังขยะ`,
      confirmLabel: "ลบคำขอ",
      tone: "destructive",
    });
    if (!ok) return;
    startDelete(async () => {
      const res = await softDeleteAccessRequest(r.id);
      if (res.ok) { toast.success(`ลบคำขอ ${r.requestNo} แล้ว`); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }
  const [stage, setStage] = useState("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [sort, setSort] = useState<Sort>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mine = useMemo(() => new Set(mineIds), [mineIds]);
  const rootRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const hiddenRaw = useSyncExternalStore(subscribeCols, readCols, () => "");
  const manual = hiddenRaw !== "";
  // ผู้ใช้ยังไม่เลือก: จอแคบซ่อน "ระบบที่ขอ" ให้เอง (กฎ CSS .auto ทำก่อน hydrate กันภาพกระตุก) · เลือกแล้ว: ตามที่เลือกเป๊ะ
  const hidden = useMemo<Set<ColKey>>(
    () => (manual ? new Set(hiddenRaw.split(",").filter((c) => c && c !== "none") as ColKey[]) : narrow ? new Set<ColKey>(["sys"]) : new Set<ColKey>()),
    [manual, hiddenRaw, narrow],
  );

  // ความกว้างของพื้นที่เนื้อหา (ตัวเดียวกับ @container nxr ใน CSS) — ใช้ให้เมนูคอลัมน์บอกสถานะจริง
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width <= NARROW_PX));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ปิดเมนูคอลัมน์เมื่อคลิกข้างนอกหรือกด Esc
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  const pending = rows.filter((r) => r.status === "pending");
  const withIt = rows.filter((r) => isAccessWithIt(r.status));
  const mineCount = pending.filter((r) => mine.has(r.id)).length;
  const oldest = pending.reduce((m, r) => Math.max(m, dayKeyDiff(todayKey, r.createdKey)), 0);

  const visible = useMemo(() => {
    const match = queue ? () => true : STAGES.find((s) => s.key === stage)!.match;
    const needle = q.trim().toLowerCase();
    const list = rows
      .filter(match)
      .filter((r) => !needle || `${r.requestNo} ${r.fullName} ${r.departmentName ?? ""} ${ACCESS_KIND_SHORT[r.kind]}`.toLowerCase().includes(needle));
    // ค่าเริ่มต้น — คิวอนุมัติ: ใบที่ยื่นมานานสุดก่อน · รายการทั้งหมด: ใบที่ยื่นล่าสุดก่อน
    return list.sort((a, b) => (sort ? sort.dir * compare(a, b, sort.key) : (queue ? 1 : -1) * a.createdAt.localeCompare(b.createdAt)));
  }, [rows, stage, q, queue, sort]);
  const page = visible.slice(0, shown);
  const reset = () => setShown(PAGE);

  function toggleSort(key: SortKey) {
    // คลิกซ้ำ: น้อย→มาก → มาก→น้อย → กลับค่าเริ่มต้น
    setSort((s) => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));
  }
  function toggleCol(key: ColKey) {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key); else next.add(key);
    writeCols(next.size > 0 ? [...next].join(",") : "none");
  }

  async function exportXlsx() {
    setExporting(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      const data = visible.map((r) => {
        const ci = chainInfo(r, false);
        const open = isAccessOpen(r.status);
        return {
          "เลขที่คำขอ": r.requestNo,
          "ประเภท": ACCESS_KIND_SHORT[r.kind],
          "ผู้ขอ": r.fullName,
          "แผนก": r.departmentName ?? "",
          "ระบบที่ขอ": r.systemLabels.join(", "),
          "สถานะ": ACCESS_STATUS_LABEL[r.status],
          "สายอนุมัติ": ci.top,
          "รอใคร / ผลล่าสุด": ci.sub,
          "ยื่นเมื่อ": formatDate(r.createdAt),
          "ค้างมา (วัน)": open ? Math.max(0, dayKeyDiff(todayKey, r.createdKey)) : "",
        };
      });
      await downloadXlsxSingle(`คำขอสิทธิ์ใช้งานระบบ-${todayKey}`, "คำขอสิทธิ์", data);
    } catch {
      toast.error("ส่งออกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setExporting(false);
    }
  }

  const th = (k: SortKey, cls: string, label: string) => {
    const active = sort?.key === k;
    return (
      <th key={k} className={cls} aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}>
        <button type="button" className="nxp-sort" onClick={() => toggleSort(k)}>
          {label}
          {active ? (sort!.dir === 1 ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />) : <ChevronsUpDown aria-hidden="true" />}
        </button>
      </th>
    );
  };

  return (
    <div className="nxr nxp" ref={rootRef}>
      <div className="nxr-wrap nx-enter">
        <div className="nxr-sum">
          {queue ? (
            <div className="nxr-hero">
              <b>{rows.length}</b>
              <div>
                <strong>ใบที่รอคุณอนุมัติ</strong>
                <span>{rows.length > 0 ? "ใบที่ยื่นมานานสุดอยู่บนสุด" : "ไม่มีใบที่รอการตัดสินใจของคุณ"}</span>
              </div>
            </div>
          ) : (
            <div className="nxr-hero">
              <b>{pending.length}</b>
              <div>
                <strong>ใบที่รออนุมัติ</strong>
                <span>รอคุณอนุมัติ {mineCount} · IT กำลังดำเนินการ {withIt.length}{oldest > 7 ? ` · ค้างนานสุด ${oldest} วัน` : ""}</span>
              </div>
            </div>
          )}
          <div className="nxp-tools">
            {queue
              ? <Link href="/access-requests" className="nxr-chip nxp-chip">ดูทุกใบ</Link>
              : <Link href="/access-requests/queue" className={cn("nxr-chip nxp-chip", mineCount > 0 && "alert")}>รอฉันอนุมัติ<i>{mineCount}</i></Link>}
            <label className="nxp-search">
              <span className="nx-sr">ค้นหาคำขอสิทธิ์</span>
              <Search aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} placeholder="ค้นหา เลขที่ ชื่อผู้ขอ แผนก" />
            </label>
            {canCreate && <Link href="/access-requests/new" className="nxr-btn pri nxp-new"><Plus aria-hidden="true" />สร้างคำขอ</Link>}
          </div>
        </div>

        <div className="nxp-bar">
          {!queue && (
            <div className="nxp-stages" role="group" aria-label="สถานะของคำขอ">
              {STAGES.map((s) => (
                <button key={s.key} type="button" className="nxr-chip nxp-chip" aria-pressed={stage === s.key} onClick={() => { setStage(s.key); reset(); }}>
                  {s.label}<i>{rows.filter(s.match).length}</i>
                </button>
              ))}
            </div>
          )}
          <div className="nxp-tbtools">
            {/* จอแคบตารางกลายเป็นการ์ด หัวคอลัมน์หาย — เรียงผ่านรายการนี้แทน */}
            <label className="nxp-ssel">
              <span className="nx-sr">เรียงตาม</span>
              <Select value={sortValueOf(sort)} onChange={(e) => { setSort(SORT_OPTIONS.find((o) => o.value === e.target.value)?.sort ?? null); reset(); }}>
                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </label>
            <div className="nxp-menuw" ref={menuRef}>
              <button type="button" className="nxr-chip nxp-chip" aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
                <Columns3 aria-hidden="true" />คอลัมน์{hidden.size > 0 && <i>ซ่อน {hidden.size}</i>}
              </button>
              {menuOpen && (
                <div className="nxp-menu" role="group" aria-label="เลือกคอลัมน์ที่แสดง">
                  {HIDEABLE.map((c) => (
                    <label key={c.key}>
                      <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} />
                      <span>{c.label}</span>
                    </label>
                  ))}
                  <p>ผู้ขอและสถานะแสดงเสมอ</p>
                </div>
              )}
            </div>
            <button type="button" className="nxr-chip nxp-chip" onClick={exportXlsx} disabled={exporting || visible.length === 0}>
              <Download aria-hidden="true" />{exporting ? "กำลังส่งออก…" : "ส่งออก Excel"}
            </button>
          </div>
        </div>

        <div className={cn("nxp-tblw", manual ? "manual" : "auto", hidden.has("sys") && "h-sys", hidden.has("ch") && "h-ch", hidden.has("at") && "h-at")}>
          {page.length === 0 ? (
            <div className="nxp-empty">
              {queue && rows.length === 0 ? "ไม่มีใบที่รอการตัดสินใจของคุณ"
                : rows.length === 0 ? "ยังไม่มีคำขอสิทธิ์ใช้งานระบบ" : "ไม่มีคำขอที่ตรงกับตัวกรองนี้"}
            </div>
          ) : (
            <>
              <table className="nxp-tbl">
                <thead>
                  <tr>
                    {th("who", "w-who", "ผู้ขอ")}
                    <th className="w-sys">ระบบที่ขอ</th>
                    {th("status", "w-st", "สถานะ")}
                    {th("chain", "w-ch", "สายอนุมัติ")}
                    {th("at", "w-at", "ยื่นเมื่อ")}
                    <th className="w-act"><span className="nx-sr">พิจารณา</span></th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((r) => {
                    const isMine = r.status === "pending" && mine.has(r.id);
                    const ci = chainInfo(r, isMine);
                    const open = isAccessOpen(r.status);
                    const age = dayKeyDiff(todayKey, r.createdKey);
                    return (
                      <tr key={r.id} onClick={() => router.push(`/access-requests/${r.id}`)}>
                        <td className="c-who">
                          <div className="nxp-who">
                            <b><Link href={`/access-requests/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.fullName || "-"}</Link></b>
                            <span><code translate="no">{r.requestNo}</code><span className="nxr-tag">{ACCESS_KIND_SHORT[r.kind]}</span></span>
                          </div>
                        </td>
                        <td className="c-sys">
                          <span className="k">ระบบที่ขอ</span>
                          <div className="nxp-2" title={r.systemLabels.join(", ")}>
                            <span>{r.systemCodes.length} ระบบ</span>
                            {r.systemCodes.length > 0 && <small>{r.systemCodes.join(" · ")}</small>}
                          </div>
                        </td>
                        <td className="c-st"><span className="k">สถานะ</span><AccessStatusBadge status={r.status} moved={r.moved} /></td>
                        <td className="c-ch">
                          <span className="k">สายอนุมัติ</span>
                          <div className="nxp-ch">
                            <div className="nxp-bars" aria-hidden="true" style={{ "--c": ACCESS_STATUS_TONE[r.status] } as CSSProperties}>
                              {r.steps.map((s, i) => (
                                <i key={i} className={s === "approved" ? "ok" : s === "rejected" ? "rej" : r.current?.stepNo === i + 1 ? "now" : undefined} />
                              ))}
                            </div>
                            <span>{ci.top}</span>
                            <small className={ci.tone} title={ci.sub}>{ci.sub}</small>
                          </div>
                        </td>
                        <td className="c-at">
                          <span className="k">ยื่นเมื่อ</span>
                          <div className="nxp-2">
                            <span>{formatDate(r.createdAt)}</span>
                            <small className={open && age > 7 ? "warn" : undefined}>{open ? (age <= 0 ? "วันนี้" : `ค้างมา ${age} วัน`) : (r.departmentName ?? "-")}</small>
                          </div>
                        </td>
                        <td className="c-act" onClick={(e) => e.stopPropagation()}>
                          {(isMine && r.current) || canDelete ? (
                            <div className="nxp-acts">
                              {isMine && r.current && (
                                <Link href={`/access-requests/${r.id}`} className="nxr-btn pri">{r.current.mode === "sign_only" ? "ลงนาม" : "พิจารณา"}</Link>
                              )}
                              {canDelete && (
                                <button type="button" className="nxp-del" disabled={deleting} onClick={() => void removeRow(r)}
                                  aria-label={`ลบคำขอ ${r.requestNo} ของ ${r.fullName || "-"}`} title="ลบคำขอ (ย้ายไปถังขยะ)">
                                  <Trash2 aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="nxp-foot">
                <span>แสดง {page.length} จาก {visible.length} ใบ</span>
                {visible.length > page.length
                  ? <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>
                  : <span>{sort ? "เรียงตามที่เลือก" : queue ? "เรียงจากใบที่ยื่นมานานสุด" : "เรียงจากใบที่ยื่นล่าสุด"}</span>}
              </div>
            </>
          )}
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
