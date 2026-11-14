"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TH_TIME_ZONE } from "@/lib/utils";
import { deleteSim } from "@/lib/actions/sim";
import { createPhoneDirectoryEntry, updatePhoneDirectoryEntry, deletePhoneDirectoryEntry } from "@/lib/actions/phone-directory";
import {
  daysLeftLabel, deskSortKey, digitsOf, duplicateNumbers, formatPhoneNumber, groupByBlock, isSimExpiring,
  matchesPhoneQuery, parseExtension,
} from "@/lib/phone-directory/phone-view.pure";
import { SimDialog, type SimAssetOption } from "./sim-dialog";
import { SimDetailDrawer } from "./sim-detail-drawer";
import { PhoneEntryDialog, type PhoneEntryDraft } from "./phone-entry-dialog";
import type { DepartmentOption, PhoneEntry, SimRow, SiteOption } from "./types";
import "@/styles/nx-theme.css";
import "@/components/network/nx-phone.css";
import { usePolicy } from "@/components/policy-provider";

/**
 * ทะเบียนเบอร์โทร แบบ A "สมุดโทรศัพท์" (docs/mockups/phone-directory-nx-minimal.html)
 * ช่องค้นหาเดียวค้นทั้งสองทะเบียน → สลับทะเบียน ซิม | เบอร์โต๊ะ → แถบสรุปกดกรอง → รายการ
 * ตรรกะที่ไม่ผูกกับหน้าจอ (จัดรูปเบอร์ ค้นหา แผ่นเบอร์ เบอร์ซ้ำ) อยู่ที่ src/lib/phone-directory/phone-view.pure.ts
 */

const PAGE_SIZE = 20;
const NIL = <span className="nil">ยังไม่ระบุ</span>;

const SIM_STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", inactive: "ปิดใช้งาน", lost: "สูญหาย" };
const SIM_STATUS_CLASS: Record<string, string> = { active: "", spare: "spare", inactive: "off", lost: "lost" };

export type Tab = "sim" | "desk";
export type DeskView = "sheet" | "table";
type SimFilter = "all" | "มือถือ" | "แท็บเล็ต" | "เราเตอร์" | "exp" | "priced";
type DeskFilter = "all" | "asset" | "float" | "dupe" | "nodept";
type SortState = { key: string; dir: 1 | -1 };

interface Col<T> {
  key: string;
  label: string;
  /** แสดงเสมอ ปิดจากเมนูคอลัมน์ไม่ได้ */
  lock?: boolean;
  cls?: string;
  noSort?: boolean;
  sortValue?: (r: T) => string | number;
  /** ช่องที่ไม่มีข้อมูล — ซ่อนในมุมมองบัตรของจอแคบ */
  isNil?: (r: T) => boolean;
  render: (r: T) => ReactNode;
}

const baht = (n: number) => `฿${n.toLocaleString("th-TH")}`;
const fmtExpiry = (d: string) => new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });
const simHolder = (s: SimRow) => s.holderEmployee?.fullName ?? s.assetHolder;
const deviceText = (code: string, deviceName: string | null) => `${code}${deviceName ? ` · ${deviceName}` : ""}`;

function simHaystack(s: SimRow): string {
  return [s.phoneNumber, formatPhoneNumber(s.phoneNumber), s.simType, s.packageName, s.carrier, simHolder(s), s.asset?.assetId, s.asset?.deviceName, s.kind, s.imei, s.notes]
    .filter(Boolean).join(" ");
}
function deskHaystack(e: PhoneEntry): string {
  return [e.number, e.assetCode, e.kind, e.deviceName, e.department, e.site, e.user, e.location, e.category, e.note].filter(Boolean).join(" ");
}

/** จำคอลัมน์ที่เลือกไว้ต่อเครื่อง (อ่านหลัง mount เพื่อไม่ให้ HTML ฝั่ง server กับ client ต่างกัน) */
function useColumnSet(storageKey: string, defaults: string[]) {
  const [cols, setCols] = useState<Set<string>>(() => new Set(defaults));
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setCols(new Set(JSON.parse(saved) as string[]));
    } catch { /* เปิดแบบส่วนตัว/ถูกบล็อก — ใช้ค่าเริ่มต้น */ }
  }, [storageKey]);
  const toggle = (key: string) => setCols((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch { /* ไม่จำก็ยังใช้งานได้ */ }
    return next;
  });
  return [cols, toggle] as const;
}

function Strip<K extends string>({ cells, current, onPick }: {
  cells: Array<{ key: K; label: string; value: ReactNode; sub: string; tone?: "ok" | "warn" }>;
  current: K;
  onPick: (key: K) => void;
}) {
  return (
    <div className="nxph-strip" style={{ "--n": cells.length } as CSSProperties}>
      {cells.map((c) => (
        <button key={c.key} type="button" aria-pressed={current === c.key} onClick={() => onPick(c.key)}
          style={c.tone ? ({ "--c": `var(--nx-${c.tone})` } as CSSProperties) : undefined}>
          <span className="l">{c.label}</span><span className="v">{c.value}</span><span className="s">{c.sub}</span>
        </button>
      ))}
    </div>
  );
}

function ColMenu<T>({ cols, visible, onToggle }: { cols: Col<T>[]; visible: Set<string>; onToggle: (key: string) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function onPointer(e: PointerEvent) { const el = ref.current; if (el?.open && !el.contains(e.target as Node)) el.open = false; }
    function onKey(e: KeyboardEvent) { const el = ref.current; if (e.key === "Escape" && el?.open) { el.open = false; el.querySelector("summary")?.focus(); } }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <details className="nxph-cols" ref={ref}>
      <summary className="nxph-btn sm">คอลัมน์</summary>
      <div className="nxph-colmenu">
        {cols.filter((c) => c.label).map((c) => (
          <label key={c.key} className={c.lock ? "lock" : undefined}>
            <input type="checkbox" checked={c.lock || visible.has(c.key)} disabled={c.lock} onChange={() => onToggle(c.key)} />
            {c.label}
          </label>
        ))}
      </div>
    </details>
  );
}

function SortSelect<T>({ cols, visible, sort, onSort }: { cols: Col<T>[]; visible: Set<string>; sort: SortState; onSort: (s: SortState) => void }) {
  return (
    <Select className="nxph-sortsel" aria-label="เรียงตาม" value={`${sort.key}|${sort.dir}`}
      onChange={(e) => { const [key, dir] = e.target.value.split("|"); onSort({ key, dir: dir === "-1" ? -1 : 1 }); }}>
      {cols.filter((c) => !c.noSort && c.sortValue && (c.lock || visible.has(c.key))).flatMap((c) => [
        <option key={`${c.key}|1`} value={`${c.key}|1`}>เรียง: {c.label} ↑</option>,
        <option key={`${c.key}|-1`} value={`${c.key}|-1`}>เรียง: {c.label} ↓</option>,
      ])}
    </Select>
  );
}

function PhTable<T>({ cols, visible, rows, rowKey, sort, onSort, page, onPage }: {
  cols: Col<T>[]; visible: Set<string>; rows: T[]; rowKey: (r: T) => string | number;
  sort: SortState; onSort: (s: SortState) => void; page: number; onPage: (p: number) => void;
}) {
  const use = cols.filter((c) => c.lock || visible.has(c.key));
  const sorted = useMemo(() => {
    const col = cols.find((c) => c.key === sort.key && c.sortValue) ?? cols[0];
    const value = col.sortValue;
    if (!value) return rows;
    return [...rows].sort((a, b) => {
      const x = value(a), y = value(b);
      const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
      return cmp * sort.dir;
    });
  }, [rows, cols, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = sorted.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const plain = (c: Col<T>) => c.cls === "c-no" || c.cls === "c-st" || c.cls === "act";
  return (
    <>
      <table className="nxph-tbl">
        <thead>
          <tr>
            {use.map((c) => (
              <th key={c.key} className={c.cls === "act" ? "act" : undefined}
                aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                {c.noSort || !c.sortValue
                  ? (c.label ? c.label : <span className="nx-sr">จัดการ</span>)
                  : <button type="button" onClick={() => onSort(sort.key === c.key ? { key: c.key, dir: sort.dir > 0 ? -1 : 1 } : { key: c.key, dir: 1 })}>{c.label}</button>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slice.map((r) => (
            <tr key={rowKey(r)}>
              {use.map((c) => (
                <td key={c.key} className={[c.cls, c.isNil?.(r) ? "is-nil" : ""].filter(Boolean).join(" ") || undefined} data-l={plain(c) ? undefined : c.label}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > PAGE_SIZE && (
        <div className="nxph-pg">
          <span>{cur * PAGE_SIZE + 1}–{Math.min(sorted.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {sorted.length}</span>
          <div>
            <button type="button" className="nxph-btn sm" disabled={cur === 0} onClick={() => onPage(cur - 1)}>ก่อนหน้า</button>
            <button type="button" className="nxph-btn sm" disabled={cur >= pages - 1} onClick={() => onPage(cur + 1)}>ถัดไป</button>
          </div>
        </div>
      )}
    </>
  );
}

function Empty({ hasAny, what, onClear }: { hasAny: boolean; what: string; onClear: () => void }) {
  return (
    <div className="nxph-empty">
      <b>{hasAny ? `ไม่พบ${what}ที่ตรงกับตัวกรอง` : `ยังไม่มี${what}บันทึกไว้`}</b>
      {hasAny ? "ลองพิมพ์คำอื่น หรือล้างตัวกรองเพื่อดูทั้งหมด" : "กดปุ่มเพิ่มด้านบนเพื่อบันทึกรายการแรก"}
      {hasAny && <button type="button" className="nxph-btn sm" onClick={onClear}>ล้างตัวกรอง</button>}
    </div>
  );
}

export function NxPhoneDirectory({ sims, entries, departments, sites, assetOptions, initialTab, initialDeskView }: {
  sims: SimRow[]; entries: PhoneEntry[]; departments: DepartmentOption[]; sites: SiteOption[]; assetOptions: SimAssetOption[];
  initialTab: Tab; initialDeskView: DeskView;
}) {
  const SIM_WINDOW_DAYS = usePolicy().alertWindows.sim;
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [query, setQuery] = useState("");

  const [simFilter, setSimFilter] = useState<SimFilter>("all");
  const [owner, setOwner] = useState<"co" | "pv" | null>(null);
  const [noHolder, setNoHolder] = useState(false);
  const [simSort, setSimSort] = useState<SortState>({ key: "n", dir: 1 });
  const [simPage, setSimPage] = useState(0);
  const [simCols, toggleSimCol] = useColumnSet("nxph-cols-sim", ["dev", "pkg", "holder", "exp"]);

  const [deskFilter, setDeskFilter] = useState<DeskFilter>("all");
  const [deskView, setDeskViewState] = useState<DeskView>(initialDeskView);

  // ทะเบียนและมุมมองที่เปิดอยู่เก็บใน URL — หลังบันทึก หน้าถูกวาดใหม่จาก server (เคยเด้งกลับแท็บซิมหลังเพิ่มเบอร์ลอย) และรีเฟรชแล้วอยู่ที่เดิม
  function writeUrl(nextTab: Tab, nextView: DeskView) {
    const params = new URLSearchParams();
    if (nextTab === "desk") params.set("tab", "desk");
    if (nextView === "table") params.set("view", "table");
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }
  const setTab = (next: Tab) => { setTabState(next); writeUrl(next, deskView); };
  const setDeskView = (next: DeskView) => { setDeskViewState(next); writeUrl(tab, next); };
  const [deskSort, setDeskSort] = useState<SortState>({ key: "n", dir: 1 });
  const [deskPage, setDeskPage] = useState(0);
  const [deskCols, toggleDeskCol] = useColumnSet("nxph-cols-desk", ["kind", "device", "dept", "site"]);

  const [simDialogOpen, setSimDialogOpen] = useState(false);
  const [editingSim, setEditingSim] = useState<SimRow | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteSimTarget, setDeleteSimTarget] = useState<SimRow | null>(null);
  const [entryDialogOpen, setEntryDialogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PhoneEntry | null>(null);
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<PhoneEntry | null>(null);
  const [busy, setBusy] = useState(false);

  // แถวของแผงรายละเอียดอ้างด้วย id — หลัง router.refresh() ได้ข้อมูลชุดใหม่เอง ไม่ค้างค่าเก่า
  const detail = detailId != null ? sims.find((s) => s.id === detailId) ?? null : null;

  // ปุ่มลัด "/" ไปช่องค้นหา (ไม่แย่งตอนกำลังพิมพ์ในช่องอื่นหรือมีหน้าต่างเปิดอยู่)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const dupes = useMemo(() => duplicateNumbers(entries.map((e) => e.number)), [entries]);
  const simBase = useMemo(() => sims.filter((s) => matchesPhoneQuery(query, simHaystack(s), s.phoneNumber)), [sims, query]);
  const deskBase = useMemo(() => entries.filter((e) => matchesPhoneQuery(query, deskHaystack(e), e.number)), [entries, query]);

  function clearFilters() {
    setQuery(""); setSimFilter("all"); setOwner(null); setNoHolder(false); setSimPage(0); setDeskFilter("all"); setDeskPage(0);
  }

  /* ── ทะเบียนซิม ── */
  const simColumns: Col<SimRow>[] = useMemo(() => [
    {
      key: "n", label: "เบอร์", lock: true, cls: "c-no", sortValue: (s) => digitsOf(s.phoneNumber),
      render: (s) => (
        <button type="button" className="nxph-no" onClick={() => setDetailId(s.id)} aria-label={`รายละเอียดซิม ${formatPhoneNumber(s.phoneNumber)}`}>
          {formatPhoneNumber(s.phoneNumber)}
        </button>
      ),
    },
    {
      key: "dev", label: "อุปกรณ์", cls: "clip c-dev", sortValue: (s) => s.asset?.assetId ?? "", isNil: (s) => !s.asset,
      render: (s) => s.asset ? (
        <Link className="nxph-lnk" href={`/assets/item/${s.asset.assetId}`} title={`เปิดหน้าอุปกรณ์ ${s.asset.assetId}`}>
          <span>{deviceText(s.asset.assetId, s.asset.deviceName)}</span>
          {s.kind && <small>{s.kind}</small>}
        </Link>
      ) : <span className="nil">ไม่ผูกอุปกรณ์</span>,
    },
    {
      key: "pkg", label: "เครือข่าย / แพ็กเกจ", cls: "clip", sortValue: (s) => s.monthlyPrice ?? -1, isNil: (s) => !s.carrier && !s.simType && !s.packageName,
      render: (s) => {
        const text = [s.carrier, s.simType, s.packageName].filter(Boolean).join(" · ");
        return (
          <>
            {text ? <span title={text}>{text}</span> : NIL}
            {s.monthlyPrice != null && <small>{baht(s.monthlyPrice)} ต่อรอบบิล</small>}
          </>
        );
      },
    },
    { key: "carrier", label: "ผู้ให้บริการ", sortValue: (s) => s.carrier ?? "", isNil: (s) => !s.carrier, render: (s) => s.carrier ?? NIL },
    {
      key: "holder", label: "ผู้ถือครอง", sortValue: (s) => simHolder(s) ?? "", isNil: (s) => !simHolder(s),
      render: (s) => s.holderEmployee ? s.holderEmployee.fullName : s.assetHolder ? <>{s.assetHolder}<small>ผู้ใช้ของเครื่อง</small></> : NIL,
    },
    {
      key: "exp", label: "วันหมดอายุ", sortValue: (s) => s.expiryDate ?? "9999", isNil: (s) => !s.expiryDate,
      render: (s) => {
        if (!s.expiryDate || s.daysLeft == null) return NIL;
        const warn = isSimExpiring(s.daysLeft, SIM_WINDOW_DAYS);
        return (
          <>
            <span className={warn ? `nxph-st ${s.daysLeft < 0 ? "crit" : "warn"}` : undefined}>{fmtExpiry(s.expiryDate)}</span>
            <small>{daysLeftLabel(s.daysLeft)}</small>
          </>
        );
      },
    },
    { key: "price", label: "ราคา / รอบบิล", sortValue: (s) => s.monthlyPrice ?? -1, isNil: (s) => s.monthlyPrice == null, render: (s) => (s.monthlyPrice != null ? baht(s.monthlyPrice) : NIL) },
    { key: "own", label: "เจ้าของซิม", sortValue: (s) => (s.companyOwned ? 0 : 1), render: (s) => (s.companyOwned ? "บริษัท" : "ส่วนตัว") },
    { key: "imei", label: "IMEI", sortValue: (s) => s.imei ?? "", isNil: (s) => !s.imei, render: (s) => (s.imei ? <span className="nxph-mono">{s.imei}</span> : <span className="nil">ไม่มี</span>) },
    { key: "notes", label: "หมายเหตุ", cls: "clip", isNil: (s) => !s.notes, noSort: true, render: (s) => (s.notes ? <span title={s.notes}>{s.notes}</span> : <span className="nil">ไม่มี</span>) },
    {
      key: "st", label: "สถานะ", lock: true, cls: "c-st", sortValue: (s) => SIM_STATUS_LABEL[s.status] ?? s.status,
      render: (s) => <span className={`nxph-st ${SIM_STATUS_CLASS[s.status] ?? "off"}`}>{SIM_STATUS_LABEL[s.status] ?? s.status}</span>,
    },
  ], []);

  const simExpiring = simBase.filter((s) => isSimExpiring(s.daysLeft, SIM_WINDOW_DAYS));
  const simPriced = simBase.filter((s) => s.monthlyPrice != null);
  const countKind = (k: SimRow["kind"]) => simBase.filter((s) => s.kind === k).length;
  const simByStrip = simBase.filter((s) =>
    simFilter === "all" ? true : simFilter === "exp" ? isSimExpiring(s.daysLeft, SIM_WINDOW_DAYS) : simFilter === "priced" ? s.monthlyPrice != null : s.kind === simFilter);
  const simRows = simByStrip.filter((s) => (owner === "co" ? s.companyOwned : owner === "pv" ? !s.companyOwned : true) && (!noHolder || !simHolder(s)));

  const simPane = (
    <>
      <Strip<SimFilter> current={simFilter} onPick={(k) => { setSimFilter(simFilter === k ? "all" : k); setSimPage(0); }} cells={[
        { key: "all", label: "ซิมทั้งหมด", value: simBase.length, sub: `ใช้งานอยู่ ${simBase.filter((s) => s.status === "active").length}` },
        { key: "มือถือ", label: "มือถือ", value: countKind("มือถือ"), sub: `ส่วนตัว ${simBase.filter((s) => s.kind === "มือถือ" && !s.companyOwned).length} เบอร์` },
        { key: "แท็บเล็ต", label: "แท็บเล็ต", value: countKind("แท็บเล็ต"), sub: "ซิมในแท็บเล็ต" },
        { key: "เราเตอร์", label: "เราเตอร์", value: countKind("เราเตอร์"), sub: "ซิมอินเทอร์เน็ต" },
        { key: "exp", label: "ใกล้หมดอายุ", value: simExpiring.length, sub: simExpiring.length ? "ใน 30 วัน หรือเลยแล้ว" : "ไม่มีใน 30 วันนี้", tone: simExpiring.length ? "warn" : "ok" },
        { key: "priced", label: "ค่าบริการต่อรอบบิล", value: baht(simPriced.reduce((sum, s) => sum + (s.monthlyPrice ?? 0), 0)), sub: `${simPriced.length} เบอร์ที่ระบุราคา` },
      ]} />
      <div className="nxph-box">
        <div className="nxph-bh">
          <h2>ทะเบียนซิม<span>{simRows.length} เบอร์</span></h2>
          <div className="nxph-tools">
            <button type="button" className="nxph-fc" aria-pressed={owner === "co"} onClick={() => { setOwner(owner === "co" ? null : "co"); setSimPage(0); }}>
              ซิมบริษัท <b>{simByStrip.filter((s) => s.companyOwned).length}</b>
            </button>
            <button type="button" className="nxph-fc" aria-pressed={owner === "pv"} onClick={() => { setOwner(owner === "pv" ? null : "pv"); setSimPage(0); }}>
              ซิมส่วนตัว <b>{simByStrip.filter((s) => !s.companyOwned).length}</b>
            </button>
            <button type="button" className="nxph-fc" aria-pressed={noHolder} onClick={() => { setNoHolder(!noHolder); setSimPage(0); }}>
              ยังไม่ระบุผู้ถือครอง <b>{simByStrip.filter((s) => !simHolder(s)).length}</b>
            </button>
            <SortSelect cols={simColumns} visible={simCols} sort={simSort} onSort={setSimSort} />
            <ColMenu cols={simColumns} visible={simCols} onToggle={toggleSimCol} />
          </div>
        </div>
        {simRows.length
          ? <PhTable cols={simColumns} visible={simCols} rows={simRows} rowKey={(s) => s.id} sort={simSort} onSort={setSimSort} page={simPage} onPage={setSimPage} />
          : <Empty hasAny={sims.length > 0} what="ซิม" onClear={clearFilters} />}
      </div>
    </>
  );

  /* ── เบอร์โต๊ะ ── */
  const openEditEntry = (e: PhoneEntry) => { setEditingEntry(e); setEntryDialogOpen(true); };
  const deskColumns: Col<PhoneEntry>[] = [
    {
      key: "n", label: "เบอร์", lock: true, cls: "c-no", sortValue: (e) => deskSortKey(e.number),
      render: (e) => <span className="nxph-no">{e.number}{dupes.has(e.number) && <span className="nxph-tag">ซ้ำ</span>}</span>,
    },
    { key: "kind", label: "ประเภท", sortValue: (e) => e.kind, render: (e) => e.kind },
    {
      key: "device", label: "อุปกรณ์ / ชื่อ", cls: "clip c-dev", sortValue: (e) => `${e.assetCode ?? ""}${e.deviceName ?? ""}`,
      render: (e) => e.source === "asset" && e.assetCode ? (
        <Link className="nxph-lnk" href={`/assets/item/${e.assetCode}`} title={`เปิดหน้าอุปกรณ์ ${e.assetCode}`}><span>{deviceText(e.assetCode, e.deviceName)}</span></Link>
      ) : <span title={e.deviceName ?? ""}>{e.deviceName}</span>,
    },
    { key: "category", label: "หมวดหมู่", sortValue: (e) => e.category, render: (e) => e.category },
    { key: "dept", label: "แผนก", sortValue: (e) => e.department ?? "", isNil: (e) => !e.department, render: (e) => e.department ?? NIL },
    { key: "user", label: "ผู้ใช้", sortValue: (e) => e.user ?? "", isNil: (e) => !e.user, render: (e) => e.user ?? NIL },
    { key: "location", label: "สถานที่", cls: "clip", sortValue: (e) => e.location ?? "", isNil: (e) => !e.location, render: (e) => (e.location ? <span title={e.location}>{e.location}</span> : NIL) },
    { key: "site", label: "สาขา", cls: "clip", sortValue: (e) => e.site ?? "", isNil: (e) => !e.site, render: (e) => (e.site ? <span title={e.site}>{e.site}</span> : NIL) },
    { key: "source", label: "แหล่งที่มา", sortValue: (e) => e.source, render: (e) => (e.source === "asset" ? "จากทะเบียนอุปกรณ์" : "เบอร์ลอย") },
    { key: "note", label: "หมายเหตุ", cls: "clip", noSort: true, isNil: (e) => !e.note, render: (e) => (e.note ? <span title={e.note}>{e.note}</span> : <span className="nil">ไม่มี</span>) },
    {
      key: "act", label: "", lock: true, cls: "act", noSort: true,
      render: (e) => e.source === "asset" ? (
        <Link className="nxph-btn sm" href={`/assets/item/${e.assetCode}`}>แก้ไขที่อุปกรณ์</Link>
      ) : (
        <>
          <button type="button" className="nxph-btn sm" onClick={() => openEditEntry(e)} aria-label={`แก้ไขเบอร์ ${e.number}`}>แก้ไข</button>
          <button type="button" className="nxph-btn sm danger" onClick={() => setDeleteEntryTarget(e)} aria-label={`ลบเบอร์ ${e.number}`}>ลบ</button>
        </>
      ),
    },
  ];

  const deskFloat = deskBase.filter((e) => e.source === "standalone").length;
  const deskDupes = new Set(deskBase.filter((e) => dupes.has(e.number)).map((e) => e.number)).size;
  const deskNoDept = deskBase.filter((e) => !e.department).length;
  const deskRows = deskBase.filter((e) =>
    deskFilter === "all" ? true : deskFilter === "asset" ? e.source === "asset" : deskFilter === "float" ? e.source === "standalone"
      : deskFilter === "dupe" ? dupes.has(e.number) : !e.department);
  const entryKey = (e: PhoneEntry) => `${e.source}-${e.id ?? e.assetCode}`;

  const sheet = (
    <div className="nxph-sheet">
      {groupByBlock(deskRows).map((g) => (
        <section className="nxph-blk" key={g.block}>
          <h3>{g.block}<small>{g.rows.length} เบอร์</small></h3>
          <div className="nxph-exts">
            {g.rows.map((e) => {
              const { ext, prefix } = parseExtension(e.number);
              const inner = (
                <>
                  <b>{ext ?? e.number}{dupes.has(e.number) && <span className="nxph-tag">ซ้ำ</span>}</b>
                  {e.source === "standalone"
                    ? <span>{e.deviceName}</span>
                    : e.department || e.user ? <span>{[e.department, e.user].filter(Boolean).join(" · ")}</span> : <span className="nil">ยังไม่ระบุแผนก</span>}
                  <small>
                    {prefix ? `สายนอก ${prefix} ต่อ ${ext}`
                      : e.source === "asset" ? [e.assetCode, e.location ?? e.deviceName].filter(Boolean).join(" · ")
                      : [e.department, "เบอร์ลอย"].filter(Boolean).join(" · ")}
                  </small>
                </>
              );
              return e.source === "asset"
                ? <Link key={entryKey(e)} className="nxph-ext" href={`/assets/item/${e.assetCode}`} title={`เปิดหน้าอุปกรณ์ ${e.assetCode}`}>{inner}</Link>
                : <button key={entryKey(e)} type="button" className="nxph-ext float" onClick={() => openEditEntry(e)} title="แก้ไขเบอร์ลอย">{inner}</button>;
            })}
          </div>
        </section>
      ))}
    </div>
  );

  const deskPane = (
    <>
      <Strip<DeskFilter> current={deskFilter} onPick={(k) => { setDeskFilter(deskFilter === k ? "all" : k); setDeskPage(0); }} cells={[
        { key: "all", label: "เบอร์ทั้งหมด", value: deskBase.length, sub: "เบอร์ภายในและเบอร์ลอย" },
        { key: "asset", label: "ผูกเครื่องโทรศัพท์", value: deskBase.length - deskFloat, sub: "แก้ที่หน้าอุปกรณ์" },
        { key: "float", label: "เบอร์ลอย", value: deskFloat, sub: "ไม่ผูกอุปกรณ์ แก้ได้ที่นี่" },
        { key: "dupe", label: "เบอร์ซ้ำ", value: deskDupes, sub: deskDupes ? "ใช้เบอร์เดียวกันมากกว่า 1 รายการ" : "ไม่มีเบอร์ซ้ำ", tone: deskDupes ? "warn" : "ok" },
        { key: "nodept", label: "ยังไม่ระบุแผนก", value: deskNoDept, sub: deskNoDept ? "โทรไปแล้วไม่รู้ว่าถึงใคร" : "ระบุครบแล้ว", tone: deskNoDept ? "warn" : "ok" },
      ]} />
      <div className="nxph-box">
        <div className="nxph-bh">
          <h2>{deskView === "sheet" ? "แผ่นเบอร์ภายใน" : "ตารางเบอร์โต๊ะ"}<span>{deskRows.length} เบอร์</span></h2>
          <div className="nxph-tools">
            <div className="nx-seg" role="group" aria-label="มุมมอง">
              <button type="button" aria-pressed={deskView === "sheet"} onClick={() => setDeskView("sheet")}>แผ่นเบอร์</button>
              <button type="button" aria-pressed={deskView === "table"} onClick={() => setDeskView("table")}>ตาราง</button>
            </div>
            {deskView === "table" && <SortSelect cols={deskColumns} visible={deskCols} sort={deskSort} onSort={setDeskSort} />}
            {deskView === "table" && <ColMenu cols={deskColumns} visible={deskCols} onToggle={toggleDeskCol} />}
          </div>
        </div>
        {!deskRows.length ? <Empty hasAny={entries.length > 0} what="เบอร์" onClear={clearFilters} />
          : deskView === "sheet" ? sheet
          : <PhTable cols={deskColumns} visible={deskCols} rows={deskRows} rowKey={entryKey} sort={deskSort} onSort={setDeskSort} page={deskPage} onPage={setDeskPage} />}
      </div>
    </>
  );

  /* ── บันทึก / ลบ ── */
  async function submitEntry(draft: PhoneEntryDraft) {
    const input = { number: draft.number, kind: draft.kind, label: draft.label, departmentId: draft.departmentId, siteId: draft.siteId, note: draft.note || null };
    const res = editingEntry?.id != null ? await updatePhoneDirectoryEntry(editingEntry.id, input) : await createPhoneDirectoryEntry(input);
    if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    toast.success(editingEntry ? "แก้ไขเบอร์แล้ว" : "เพิ่มเบอร์แล้ว");
    setEntryDialogOpen(false); setEditingEntry(null);
    router.refresh();
  }
  async function confirmDeleteEntry() {
    const target = deleteEntryTarget;
    if (!target || target.id == null) return;
    setBusy(true);
    const res = await deletePhoneDirectoryEntry(target.id);
    setBusy(false);
    if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบเบอร์แล้ว");
    setDeleteEntryTarget(null);
    router.refresh();
  }
  async function confirmDeleteSim() {
    if (!deleteSimTarget) return;
    setBusy(true);
    const res = await deleteSim(deleteSimTarget.id);
    setBusy(false);
    if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบซิมแล้ว");
    setDeleteSimTarget(null); setDetailId(null);
    router.refresh();
  }
  function openAdd() {
    if (tab === "sim") { setEditingSim(null); setSimDialogOpen(true); } else { setEditingEntry(null); setEntryDialogOpen(true); }
  }

  const searching = query.trim().length > 0;
  return (
    <div className="nxph nx-enter">
      <div className="nxph-bar">
        <label className="nxph-find">
          <span className="nx-sr">ค้นหาเบอร์ทั้งสองทะเบียน</span>
          <Search aria-hidden="true" />
          <input ref={searchRef} type="search" autoComplete="off" placeholder="ค้นหาเบอร์ อุปกรณ์ ผู้ถือครอง แผนก" value={query}
            onChange={(e) => { setQuery(e.target.value); setSimPage(0); setDeskPage(0); }} />
          {!query && <kbd aria-hidden="true">/</kbd>}
        </label>
        <div className="nxph-reg" role="group" aria-label="ทะเบียน">
          <button type="button" aria-pressed={tab === "sim"} onClick={() => setTab("sim")}>ซิม <b>{searching ? `${simBase.length} / ` : ""}{sims.length}</b></button>
          <button type="button" aria-pressed={tab === "desk"} onClick={() => setTab("desk")}>เบอร์โต๊ะ <b>{searching ? `${deskBase.length} / ` : ""}{entries.length}</b></button>
        </div>
        <button type="button" className="nxph-btn solid nxph-add" onClick={openAdd}><Plus aria-hidden="true" />{tab === "sim" ? "เพิ่มซิม" : "เพิ่มเบอร์ลอย"}</button>
      </div>

      {tab === "sim" ? simPane : deskPane}

      <SimDialog open={simDialogOpen} onOpenChange={(o) => { setSimDialogOpen(o); if (!o) setEditingSim(null); }} initial={editingSim}
        assetOptions={assetOptions} onSaved={() => router.refresh()} />
      <SimDetailDrawer sim={detail} onClose={() => setDetailId(null)}
        onEdit={() => { if (detail) { setEditingSim(detail); setSimDialogOpen(true); setDetailId(null); } }}
        onDelete={() => { if (detail) setDeleteSimTarget(detail); }} />
      <PhoneEntryDialog open={entryDialogOpen} onOpenChange={(o) => { setEntryDialogOpen(o); if (!o) setEditingEntry(null); }} initial={editingEntry}
        departments={departments} sites={sites} onSubmit={submitEntry} />

      <ConfirmDialog
        open={deleteSimTarget != null}
        onOpenChange={(o) => { if (!o) setDeleteSimTarget(null); }}
        title="ลบซิมนี้?"
        description={deleteSimTarget ? <>ลบซิม <b className="text-foreground">{formatPhoneNumber(deleteSimTarget.phoneNumber)}</b> ออกจากทะเบียน — กู้คืนจากหน้านี้ไม่ได้</> : null}
        confirmLabel="ลบซิม"
        pending={busy}
        onConfirm={confirmDeleteSim}
      />
      <ConfirmDialog
        open={deleteEntryTarget != null}
        onOpenChange={(o) => { if (!o) setDeleteEntryTarget(null); }}
        title="ลบเบอร์นี้?"
        description={deleteEntryTarget ? <>ลบเบอร์ <b className="text-foreground">{deleteEntryTarget.number}</b> ({deleteEntryTarget.deviceName}) — กู้คืนไม่ได้</> : null}
        confirmLabel="ลบเบอร์"
        pending={busy}
        onConfirm={confirmDeleteEntry}
      />
    </div>
  );
}
