"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DIALOG } from "@/components/design/design-actions";
import { usePolicy } from "@/components/policy-provider";
import { findSimilarVendorNames } from "@/lib/vendor-name";
import { VENDOR_STATUSES, VENDOR_STATUS_LABEL, isVendorStatus, type VendorStatus } from "@/lib/vendor-status";
import {
  TIMELINE_DAYS, VENDOR_GROUPS, contractDaysLabel, contractTone, matchesVendorQuery, timelineTicks, toVendorView, usageBreakdown,
  vendorInitials, type VendorRow, type VendorView,
} from "@/lib/vendors/vendor-view.pure";
import { VendorCreateDialog } from "./vendor-create-dialog";
import { useVendorAdmin } from "./vendor-admin-actions";
import "@/styles/nx-theme.css";
import "./nx-vendors.css";

/**
 * ผู้ให้บริการ แบบ B "นามบัตรข้างรายชื่อ" (docs/mockups/vendors-nx-minimal-b.html)
 * ช่องค้นหา + สลับมุมมอง → เส้นเวลาสัญญา 12 เดือน → ซ้าย: รายชื่อจัดกลุ่มตามสิ่งที่เราใช้ · ขวา: นามบัตรของร้านที่เลือก
 * จอแคบ (กล่องหน้ากว้างไม่ถึง 900px) แตะร้านแล้วนามบัตรเปิดเป็นหน้าต่าง · ปุ่ม "ตาราง" = ตารางเรียงได้ เลือกคอลัมน์ได้
 * ตรรกะที่ไม่ผูกกับหน้าจอ (จัดกลุ่ม ค้นหา เส้นเวลา) อยู่ที่ src/lib/vendors/vendor-view.pure.ts
 */

const PAGE_SIZE = 20;
/** กล่องหน้ากว้างตั้งแต่ค่านี้ขึ้นไป นามบัตรอยู่ข้างรายชื่อ — ต้องตรงกับ @container (min-width: 900px) ใน nx-vendors.css */
const TWO_PANE_MIN = 900;

export type VendorsView = "book" | "table";
type Attention = "exp" | "nocontact" | "similar";
type Role = "buy" | "fix" | "contract" | "none";
type SortState = { key: string; dir: 1 | -1 };

interface Col {
  key: string;
  label: string;
  /** แสดงเสมอ ปิดจากเมนูคอลัมน์ไม่ได้ */
  lock?: boolean;
  cls?: string;
  sortValue?: (v: VendorView) => string | number;
  /** ช่องที่ไม่มีข้อมูล — ซ่อนในมุมมองบัตรของจอแคบ */
  isNil?: (v: VendorView) => boolean;
  render: (v: VendorView) => ReactNode;
}

const STATUS_CLASS: Record<VendorStatus, string> = { active: "", inactive: "off", blacklist: "bad" };
const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const statusOf = (v: VendorView): VendorStatus => (isVendorStatus(v.status) ? v.status : "active");
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
const toneVar = (daysLeft: number, windowDays: number) => ({ "--c": `var(--vd-${contractTone(daysLeft, windowDays)})` }) as CSSProperties;

function Logo({ v }: { v: VendorView }) {
  return (
    <span className="nxvd-logo" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {v.logoUrl ? <img src={v.logoUrl} alt="" /> : vendorInitials(v.name)}
    </span>
  );
}

function Stars({ value }: { value: number | null }) {
  if (value == null) return <span className="nil">ยังไม่ให้คะแนน</span>;
  const n = Math.max(0, Math.min(5, Math.round(value)));
  return <span className="nxvd-stars" role="img" aria-label={`${n} จาก 5 ดาว`}>{"★".repeat(n)}<i>{"★".repeat(5 - n)}</i></span>;
}

function Tags({ v }: { v: VendorView }) {
  const s = statusOf(v);
  return (
    <>
      {s !== "active" && <span className={`nxvd-tag ${STATUS_CLASS[s]}`}>{VENDOR_STATUS_LABEL[s]}</span>}
      {v.similar && <span className="nxvd-tag" title="มีชื่อคล้ายกันอยู่ในระบบ อาจพิมพ์ผิด ลองใช้ “รวมกับร้านอื่น”">ชื่อคล้ายกัน</span>}
    </>
  );
}

/** เมนูแบบ <details> — ปิดเองเมื่อกดนอกเมนูหรือกด Esc */
function Pop({ summary, summaryClass, label, children }: { summary: ReactNode; summaryClass: string; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function onPointer(e: PointerEvent) { const el = ref.current; if (el?.open && !el.contains(e.target as Node)) el.open = false; }
    function onKey(e: KeyboardEvent) { const el = ref.current; if (e.key === "Escape" && el?.open) { el.open = false; el.querySelector("summary")?.focus(); } }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <details className="nxvd-pop" ref={ref} onClick={(e) => e.stopPropagation()}>
      <summary className={summaryClass} aria-label={label}>{summary}</summary>
      <div className="nxvd-menu" onClick={(e) => { if ((e.target as HTMLElement).closest("button, a") && ref.current) ref.current.open = false; }}>{children}</div>
    </details>
  );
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

/** นามบัตรของร้าน — ใช้ทั้งข้างรายชื่อ (จอกว้าง) และในหน้าต่าง (จอแคบ) */
function VendorCard({ v, onMerge, onDelete, busy }: { v: VendorView; onMerge: () => void; onDelete: () => void; busy: boolean }) {
  const CONTRACT_EXPIRY_WINDOW_DAYS = usePolicy().alertWindows.contract;
  const s = statusOf(v);
  const uses = usageBreakdown(v);
  const max = Math.max(1, ...uses.map((u) => u.count));
  return (
    <article className="nxvd-det" aria-label={`นามบัตรของ ${v.name}`}>
      <div className="nxvd-dh">
        <Logo v={v} />
        <div>
          <h2>{v.name}</h2>
          <span className="nxvd-id">
            V-{v.id}
            <span className={`nxvd-st ${STATUS_CLASS[s]}`}>{VENDOR_STATUS_LABEL[s]}</span>
            {v.similar && <span className="nxvd-tag">ชื่อคล้ายกัน</span>}
          </span>
        </div>
      </div>
      <div className="nxvd-da">
        <Link className="nxvd-btn sm" href={`/vendors/${v.id}`}>เปิดหน้าร้าน</Link>
        <button type="button" className="nxvd-btn sm" onClick={onMerge} disabled={busy}>รวมกับร้านอื่น</button>
        <button type="button" className="nxvd-btn sm danger" onClick={onDelete} disabled={busy}>ลบร้านนี้</button>
      </div>

      <section className="nxvd-sec">
        <h3>ผู้ติดต่อ{v.contactCount > 1 ? ` · มีอีก ${v.contactCount - 1} คนที่หน้าร้าน` : ""}</h3>
        {v.contact ? (
          <div className="nxvd-call">
            <div>
              <b>{v.contact}</b>
              {v.phone ? <span className="num">{v.phone}</span> : <span className="nonum">ยังไม่มีเบอร์โทร</span>}
            </div>
            {v.phone && <a className="nxvd-btn" href={telHref(v.phone)}>โทร</a>}
          </div>
        ) : <p className="nil">ยังไม่มีผู้ติดต่อ เพิ่มได้ที่หน้าร้าน</p>}
      </section>

      <section className="nxvd-sec">
        <h3>เราใช้ร้านนี้ทำอะไร{v.usage ? ` · รวม ${v.usage} รายการ` : ""}</h3>
        {uses.length ? (
          <dl className="nxvd-bars">
            {uses.map((u) => (
              <div key={u.key} style={{ display: "contents" }}>
                <dt>{u.label}</dt>
                <i aria-hidden="true" style={{ "--p": `${(u.count / max) * 100}%` } as CSSProperties} />
                <dd>{u.count}</dd>
              </div>
            ))}
          </dl>
        ) : <p className="nil">ยังไม่เคยใช้ร้านนี้ ลบได้ถ้าไม่ต้องการเก็บไว้</p>}
      </section>

      <section className="nxvd-sec">
        <h3>
          สัญญา{v.contracts.length ? ` · ${v.contracts.length} ฉบับ · ${baht(v.value)}${v.assetCount ? ` · ดูแล ${v.assetCount} เครื่อง` : ""}` : ""}
        </h3>
        {v.contracts.length ? v.contracts.map((c) => (
          <Link key={c.id} className="nxvd-ctr" href={`/contracts/${c.contractNo}`}>
            <b>{c.title}</b>
            <small>{c.contractNo}{c.value != null ? ` · ${baht(c.value)}` : ""}</small>
            <span className="d" style={toneVar(c.daysLeft, CONTRACT_EXPIRY_WINDOW_DAYS)}>{contractDaysLabel(c.daysLeft)}</span>
          </Link>
        )) : <p className="nil">ไม่มีสัญญา</p>}
      </section>

      <section className="nxvd-sec">
        <h3>ประเภทบริการและคะแนน</h3>
        <p className={v.serviceType ? undefined : "nil"}>{v.serviceType ?? "ยังไม่ระบุประเภทบริการ"}</p>
        <p style={{ marginTop: 6 }}><Stars value={v.rating} /></p>
      </section>
    </article>
  );
}

export function NxVendors({ vendors, todayISO, initialView, initialSelected }: {
  vendors: VendorRow[];
  /** วันนี้ตามเวลาไทย (yyyy-mm-dd) — คิดฝั่ง server ใช้วางขีดเดือนของเส้นเวลา */
  todayISO: string;
  initialView: VendorsView;
  initialSelected: number | null;
}) {
  const CONTRACT_EXPIRY_WINDOW_DAYS = usePolicy().alertWindows.contract;
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [view, setViewState] = useState<VendorsView>(initialView);
  const [query, setQuery] = useState("");
  const [attention, setAttention] = useState<Attention | null>(null);
  const [status, setStatus] = useState<VendorStatus | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [sort, setSort] = useState<SortState>({ key: "name", dir: 1 });
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<number | null>(initialSelected);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [cols, toggleCol] = useColumnSet("nxvd-cols", ["svc", "contact", "use", "ct", "value"]);

  // ชื่อที่ต่างกันนิดเดียวมักเป็นการพิมพ์ผิด (เคยมี "รัชชานนท์" กับ "รััชชานนท์" ปนกันจริง) — เตือนไว้ให้กด "รวม"
  const all = useMemo(() => {
    const similar = findSimilarVendorNames(vendors);
    return vendors.map((v) => toVendorView(v, similar, CONTRACT_EXPIRY_WINDOW_DAYS));
  }, [vendors]);
  const admin = useVendorAdmin(useMemo(() => all.map((v) => ({ id: v.id, name: v.name, usage: v.usage })), [all]));
  const candidate = (v: VendorView) => ({ id: v.id, name: v.name, usage: v.usage });

  // มุมมองและร้านที่เลือกเก็บใน URL — หลังรวม/ลบ หน้าถูกวาดใหม่จาก server แล้วยังอยู่ที่เดิม
  function writeUrl(nextView: VendorsView, nextPicked: number | null) {
    const params = new URLSearchParams();
    if (nextView === "table") params.set("view", "table");
    if (nextPicked != null) params.set("v", String(nextPicked));
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }
  const setView = (next: VendorsView) => { setViewState(next); setPage(0); writeUrl(next, picked); };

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

  const columns: Col[] = [
    {
      key: "name", label: "ร้าน", lock: true, cls: "c-name", sortValue: (v) => v.name.toLowerCase(),
      render: (v) => (
        <div className="nxvd-who">
          <Logo v={v} />
          <Link className="nxvd-lnk" href={`/vendors/${v.id}`} onClick={(e) => e.stopPropagation()}>
            <span className="nxvd-name">{v.name}</span>
            <span className="nxvd-id">V-{v.id}<Tags v={v} /></span>
          </Link>
        </div>
      ),
    },
    {
      key: "svc", label: "ประเภทบริการ", cls: "c-svc", sortValue: (v) => v.serviceType ?? "￿", isNil: (v) => !v.serviceType,
      render: (v) => v.serviceType ? <span className="nxvd-clip2" title={v.serviceType}>{v.serviceType}</span> : <span className="nil">ยังไม่ระบุ</span>,
    },
    {
      key: "contact", label: "ผู้ติดต่อ", sortValue: (v) => v.contact ?? "￿", isNil: (v) => !v.contact,
      render: (v) => v.contact ? (
        <>
          <span className="nxvd-one" title={v.contact}>{v.contact}</span>
          {(v.phone || v.contactCount > 1) && (
            <small>
              {v.phone && <a className="nxvd-tel" href={telHref(v.phone)} onClick={(e) => e.stopPropagation()} aria-label={`โทร ${v.phone}`}>{v.phone}</a>}
              {v.phone && v.contactCount > 1 ? " · " : ""}
              {v.contactCount > 1 ? `+อีก ${v.contactCount - 1} คน` : ""}
            </small>
          )}
        </>
      ) : <span className="nil">ยังไม่มีผู้ติดต่อ</span>,
    },
    {
      key: "use", label: "ใช้ทำอะไร", cls: "c-use", sortValue: (v) => v.usage, isNil: (v) => !v.usage,
      render: (v) => v.usage
        ? <span className="nxvd-clip2">{usageBreakdown(v).map((u) => `${u.label} ${u.count}`).join(" · ")}</span>
        : <span className="nil">ยังไม่เคยใช้</span>,
    },
    {
      key: "ct", label: "สัญญา", cls: "r", sortValue: (v) => v.contracts.length, isNil: (v) => !v.contracts.length,
      render: (v) => (
        <>
          {v.contracts.length ? `${v.contracts.length} ฉบับ` : <span className="nil">ไม่มี</span>}
          {v.expired > 0 && <small className="nxvd-crit">หมดอายุแล้ว {v.expired} ฉบับ</small>}
          {v.expiring > 0 && <small className="nxvd-warn">ใกล้หมด {v.expiring} ฉบับ</small>}
          {!v.expired && !v.expiring && v.nextDays != null && <small>ฉบับถัดไปหมดอีก {v.nextDays} วัน</small>}
        </>
      ),
    },
    {
      key: "value", label: "มูลค่าสัญญา", cls: "r", sortValue: (v) => v.value, isNil: (v) => !v.contracts.length,
      render: (v) => v.contracts.length ? baht(v.value) : <span className="nil">฿0</span>,
    },
    { key: "assets", label: "เครื่องตามสัญญา", cls: "r", sortValue: (v) => v.assetCount, isNil: (v) => !v.assetCount, render: (v) => `${v.assetCount} เครื่อง` },
    { key: "rating", label: "คะแนน", sortValue: (v) => v.rating ?? 0, isNil: (v) => v.rating == null, render: (v) => <Stars value={v.rating} /> },
    {
      key: "st", label: "สถานะ", sortValue: (v) => VENDOR_STATUS_LABEL[statusOf(v)],
      render: (v) => <span className={`nxvd-st ${STATUS_CLASS[statusOf(v)]}`}>{VENDOR_STATUS_LABEL[statusOf(v)]}</span>,
    },
    {
      key: "act", label: "", lock: true, cls: "act",
      render: (v) => (
        <Pop summary="⋯" summaryClass="nxvd-more" label={`จัดการ ${v.name}`}>
          <Link href={`/vendors/${v.id}`}>เปิดหน้าร้าน</Link>
          <button type="button" onClick={() => admin.askMerge(candidate(v))}>รวมกับร้านอื่น</button>
          <button type="button" className="danger" onClick={() => admin.askDelete(candidate(v))}>ลบร้านนี้</button>
        </Pop>
      ),
    },
  ];

  /* ── กรอง ── */
  const base = useMemo(() => all.filter((v) => matchesVendorQuery(query, v)), [all, query]);
  const isAttention = (v: VendorView, a: Attention) => (a === "exp" ? v.expiring > 0 || v.expired > 0 : a === "nocontact" ? !v.contact : v.similar);
  const isRole = (v: VendorView, r: Role) => (r === "buy" ? v.buys : r === "fix" ? v.fixes : r === "contract" ? v.live > 0 : !v.usage);
  const afterAttention = attention ? base.filter((v) => isAttention(v, attention)) : base;
  // ตัวกรอง "ใช้ทำอะไร" มีเฉพาะมุมมองตาราง (รายชื่อจัดกลุ่มตามเรื่องนี้อยู่แล้ว)
  const rows = afterAttention.filter((v) => (!status || statusOf(v) === status) && (view !== "table" || !role || isRole(v, role)));

  const sortValue = (columns.find((c) => c.key === sort.key && c.sortValue) ?? columns[0]).sortValue!;
  const sorted = [...rows].sort((a, b) => {
    const x = sortValue(a), y = sortValue(b);
    const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th");
    return cmp * sort.dir || a.name.localeCompare(b.name, "th");
  });
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = sorted.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  const grouped = VENDOR_GROUPS.map((g) => ({ ...g, items: slice.filter((v) => v.group === g.key) })).filter((g) => g.items.length);

  // ร้านที่เลือก: ที่ผู้ใช้กดไว้ ถ้ายังอยู่ในรายการที่กรอง ไม่งั้นร้านแรกของรายชื่อ
  const selected = rows.find((v) => v.id === picked) ?? grouped[0]?.items[0] ?? null;

  function pick(v: VendorView) {
    setPicked(v.id);
    writeUrl(view, v.id);
    // จอแคบไม่มีที่วางนามบัตรข้างรายชื่อ — เปิดเป็นหน้าต่าง
    if ((rootRef.current?.clientWidth ?? TWO_PANE_MIN) < TWO_PANE_MIN) setSheetOpen(true);
  }
  function clearFilters() { setQuery(""); setAttention(null); setStatus(null); setRole(null); setPage(0); }
  const toggle = <T,>(current: T | null, next: T, set: (v: T | null) => void) => { set(current === next ? null : next); setPage(0); };

  /* ── เส้นเวลาสัญญา (ทุกร้าน ไม่ขึ้นกับตัวกรอง) ── */
  const timeline = useMemo(() => {
    const list = all.flatMap((v) => v.contracts.map((c) => ({ ...c, vendor: v })));
    const upcoming = list.filter((c) => c.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft);
    return {
      total: list.length, upcoming,
      expired: list.filter((c) => c.daysLeft < 0).length,
      hot: upcoming.filter((c) => c.daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS).length,
      ticks: timelineTicks(todayISO),
    };
  }, [all, todayISO]);

  function jumpTo(v: VendorView) {
    // ร้านของสัญญาอาจถูกตัวกรองซ่อนอยู่ — ล้างตัวกรองแล้วไปหน้าที่ร้านนั้นอยู่
    const byName = [...all].sort((a, b) => a.name.localeCompare(b.name, "th"));
    setQuery(""); setAttention(null); setStatus(null); setRole(null); setSort({ key: "name", dir: 1 });
    setViewState("book"); setPage(Math.floor(byName.findIndex((x) => x.id === v.id) / PAGE_SIZE));
    setPicked(v.id); writeUrl("book", v.id);
    if ((rootRef.current?.clientWidth ?? TWO_PANE_MIN) < TWO_PANE_MIN) setSheetOpen(true);
  }

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    await downloadXlsxSingle("contract-vendors", "export", sorted.map((v) => ({
      "รหัส": `V-${v.id}`, "ชื่อ": v.name, "สถานะ": VENDOR_STATUS_LABEL[statusOf(v)], "ประเภทบริการ": v.serviceType ?? "",
      "ผู้ติดต่อ": v.contact ?? "", "เบอร์โทร": v.phone ?? "",
      "ใช้ทำอะไร": usageBreakdown(v).map((u) => `${u.label} ${u.count}`).join(" · "),
      "สัญญา": v.contracts.length, "ใกล้หมด": v.expiring, "หมดอายุแล้ว": v.expired, "มูลค่าสัญญา": v.value,
      "เครื่องตามสัญญา": v.assetCount, "คะแนน": v.rating ?? "",
    })));
  }

  const chip = (label: string, count: number, pressed: boolean, onClick: () => void, warn = false) => (
    <button type="button" className={`nxvd-fc${warn && count > 0 ? " warn" : ""}`} aria-pressed={pressed} onClick={onClick}>{label} <b>{count}</b></button>
  );
  const sortable = columns.filter((c) => c.sortValue);
  const shown = columns.filter((c) => c.lock || cols.has(c.key));

  const pager = sorted.length > PAGE_SIZE && (
    <div className="nxvd-pg">
      <span>{cur * PAGE_SIZE + 1}–{Math.min(sorted.length, cur * PAGE_SIZE + PAGE_SIZE)} จาก {sorted.length}</span>
      <div>
        <button type="button" className="nxvd-btn sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
        <button type="button" className="nxvd-btn sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>ถัดไป</button>
      </div>
    </div>
  );

  const box = (
    <div className="nxvd-box">
      <div className="nxvd-bh">
        <h2>{view === "table" ? "ทะเบียนร้าน" : "รายชื่อร้าน"}<span>{rows.length} ร้าน</span></h2>
        <div className="nxvd-tools">
          <Select className="nxvd-sortsel" aria-label="เรียงตาม" value={`${sort.key}|${sort.dir}`}
            onChange={(e) => { const [key, dir] = e.target.value.split("|"); setSort({ key, dir: dir === "-1" ? -1 : 1 }); }}>
            {sortable.flatMap((c) => [
              <option key={`${c.key}|1`} value={`${c.key}|1`}>เรียง: {c.label} ↑</option>,
              <option key={`${c.key}|-1`} value={`${c.key}|-1`}>เรียง: {c.label} ↓</option>,
            ])}
          </Select>
          {view === "table" && (
            <Pop summary="คอลัมน์" summaryClass="nxvd-btn sm">
              {columns.filter((c) => c.label).map((c) => (
                <label key={c.key} className={c.lock ? "lock" : undefined}>
                  <input type="checkbox" checked={c.lock || cols.has(c.key)} disabled={c.lock} onChange={() => toggleCol(c.key)} />
                  {c.label}
                </label>
              ))}
            </Pop>
          )}
          <button type="button" className="nxvd-btn sm" onClick={exportXlsx} disabled={!sorted.length}>ส่งออก Excel</button>
        </div>
      </div>
      <div className="nxvd-flt">
        <span>ต้องจัดการ</span>
        {chip("สัญญาต้องต่ออายุ", base.filter((v) => isAttention(v, "exp")).length, attention === "exp", () => toggle(attention, "exp", setAttention), true)}
        {chip("ยังไม่มีผู้ติดต่อ", base.filter((v) => isAttention(v, "nocontact")).length, attention === "nocontact", () => toggle(attention, "nocontact", setAttention), true)}
        {chip("ชื่อคล้ายกัน", base.filter((v) => isAttention(v, "similar")).length, attention === "similar", () => toggle(attention, "similar", setAttention), true)}
        <i aria-hidden="true" />
        <span>สถานะร้าน</span>
        {VENDOR_STATUSES.map((s) => (
          <span key={s} style={{ display: "contents" }}>
            {chip(VENDOR_STATUS_LABEL[s], afterAttention.filter((v) => statusOf(v) === s).length, status === s, () => toggle(status, s, setStatus))}
          </span>
        ))}
        {view === "table" && (
          <>
            <i aria-hidden="true" />
            <span>ใช้ทำอะไร</span>
            {chip("ซื้อของ", afterAttention.filter((v) => isRole(v, "buy")).length, role === "buy", () => toggle(role, "buy", setRole))}
            {chip("ซ่อมและ PM", afterAttention.filter((v) => isRole(v, "fix")).length, role === "fix", () => toggle(role, "fix", setRole))}
            {chip("มีสัญญา", afterAttention.filter((v) => isRole(v, "contract")).length, role === "contract", () => toggle(role, "contract", setRole))}
            {chip("ยังไม่เคยใช้", afterAttention.filter((v) => isRole(v, "none")).length, role === "none", () => toggle(role, "none", setRole))}
          </>
        )}
      </div>

      {!rows.length ? (
        <div className="nxvd-empty">
          <b>{all.length ? "ไม่พบร้านที่ตรงกับตัวกรอง" : "ยังไม่มีผู้ให้บริการ"}</b>
          {all.length ? "ลองพิมพ์คำอื่น หรือล้างตัวกรองเพื่อดูทั้งหมด" : "กดปุ่มเพิ่มผู้ให้บริการด้านบนเพื่อบันทึกร้านแรก"}
          {all.length > 0 && <button type="button" className="nxvd-btn sm" onClick={clearFilters}>ล้างตัวกรอง</button>}
        </div>
      ) : view === "table" ? (
        <>
          <table className="nxvd-tbl">
            <thead>
              <tr>
                {shown.map((c) => (
                  <th key={c.key} className={c.cls} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                    {c.sortValue
                      ? <button type="button" onClick={() => setSort(sort.key === c.key ? { key: c.key, dir: sort.dir > 0 ? -1 : 1 } : { key: c.key, dir: 1 })}>{c.label}</button>
                      : <span className="nx-sr">จัดการ</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((v) => (
                <tr key={v.id} onClick={() => router.push(`/vendors/${v.id}`)}>
                  {shown.map((c) => (
                    <td key={c.key} className={[c.cls, c.isNil?.(v) ? "is-nil" : ""].filter(Boolean).join(" ") || undefined} data-l={c.lock ? undefined : c.label}>
                      {c.render(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {pager}
        </>
      ) : (
        <>
          {grouped.map((g) => (
            <div key={g.key} role="group" aria-label={g.label}>
              <div className="nxvd-grp">{g.label}<b>{g.items.length}</b></div>
              {g.items.map((v) => (
                <button key={v.id} type="button" className="nxvd-it" aria-current={selected?.id === v.id ? "true" : undefined} onClick={() => pick(v)}>
                  <Logo v={v} />
                  <span className="w">
                    <span className="n">{v.name}</span>
                    <span className="s">{v.contact ? `${v.contact}${v.phone ? ` · ${v.phone}` : ""}` : "ยังไม่มีผู้ติดต่อ"}</span>
                  </span>
                  <span className="e">
                    <Tags v={v} />
                    {v.expired > 0 ? <span className="nxvd-crit">สัญญาหมดอายุ {v.expired}</span>
                      : v.expiring > 0 ? <span className="nxvd-warn">สัญญาใกล้หมด {v.expiring}</span>
                      : v.usage > 0 ? `${v.usage} รายการ` : null}
                  </span>
                </button>
              ))}
            </div>
          ))}
          {pager}
        </>
      )}
    </div>
  );

  const card = selected && (
    <VendorCard v={selected} busy={admin.pending}
      onMerge={() => { setSheetOpen(false); admin.askMerge(candidate(selected)); }}
      onDelete={() => { setSheetOpen(false); admin.askDelete(candidate(selected)); }} />
  );

  return (
    <div className={`nxvd nx-enter${view === "book" ? " is-book" : ""}`} ref={rootRef}>
      <div className="nxvd-bar">
        <label className="nxvd-find">
          <span className="nx-sr">ค้นหาผู้ให้บริการ</span>
          <Search aria-hidden="true" />
          <input ref={searchRef} type="search" autoComplete="off" placeholder="ค้นหาชื่อร้าน ผู้ติดต่อ เบอร์โทร ประเภทบริการ" value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
          {!query && <kbd aria-hidden="true">/</kbd>}
        </label>
        <div className="nxvd-view" role="group" aria-label="มุมมอง">
          <button type="button" aria-pressed={view === "book"} onClick={() => setView("book")}>รายชื่อ</button>
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>ตาราง</button>
        </div>
        <VendorCreateDialog vendors={vendors} trigger={(open) => (
          <button type="button" className="nxvd-btn solid nxvd-add" onClick={open}><Plus aria-hidden="true" />เพิ่มผู้ให้บริการ</button>
        )} />
      </div>

      {timeline.total > 0 && (
        <section className={`nxvd-tl${timeline.hot || timeline.expired ? " hot" : ""}`} aria-label="เส้นเวลาสัญญา">
          <div className="nxvd-tlh">
            <h2>สัญญาใน 12 เดือนข้างหน้า</h2>
            {timeline.expired > 0
              ? <Link className="crit" href="/contracts">หมดอายุแล้ว {timeline.expired} ฉบับ ดูในทะเบียนสัญญา</Link>
              : timeline.hot > 3
                ? <Link href="/contracts?contracts.s=expiring">ดูที่ต้องต่ออายุทั้งหมด {timeline.hot} ฉบับ</Link>
                : timeline.upcoming.length > 3
                  ? <Link href="/contracts">ดูทั้งหมด {timeline.total} ฉบับในทะเบียนสัญญา</Link>
                  : <span>{timeline.hot ? `ต้องต่ออายุ ${timeline.hot} ฉบับ` : `ยังไม่มีฉบับที่ต้องต่ออายุใน ${CONTRACT_EXPIRY_WINDOW_DAYS} วันนี้`}</span>}
          </div>
          <div className="nxvd-track" aria-hidden="true">
            <i className="zone" style={{ width: `calc(${(CONTRACT_EXPIRY_WINDOW_DAYS / TIMELINE_DAYS) * 100}% + 8px)` }} />
            {timeline.ticks.map((t) => <i key={t.percent} className="tick" style={{ left: `${t.percent}%` }}><span>{t.label}</span></i>)}
            {timeline.upcoming.filter((c) => c.daysLeft <= TIMELINE_DAYS).map((c) => (
              <i key={c.id} className="dot" style={{ left: `${(c.daysLeft / TIMELINE_DAYS) * 100}%`, "--c": `var(--nx-${contractTone(c.daysLeft, CONTRACT_EXPIRY_WINDOW_DAYS)})` } as CSSProperties} />
            ))}
          </div>
          {timeline.upcoming.slice(0, 3).map((c) => (
            <button key={c.id} type="button" className="nxvd-tlr" onClick={() => jumpTo(c.vendor)}>
              <span className="d" style={toneVar(c.daysLeft, CONTRACT_EXPIRY_WINDOW_DAYS)}>{contractDaysLabel(c.daysLeft)}</span>
              <span className="t"><b>{c.title}</b><small>{c.contractNo} · {c.vendor.name}</small></span>
              {c.value != null && <span className="m">{baht(c.value)}</span>}
            </button>
          ))}
        </section>
      )}

      {view === "table" ? box : <div className="nxvd-two">{box}{card}</div>}

      <Dialog open={sheetOpen && selected != null} onOpenChange={setSheetOpen}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader>
            <DialogTitle className="sr-only">นามบัตรของ {selected?.name}</DialogTitle>
            <DialogDescription className="sr-only">ผู้ติดต่อ สิ่งที่เราใช้ร้านนี้ทำ และสัญญาของร้าน</DialogDescription>
          </DialogHeader>
          {card}
        </DialogContent>
      </Dialog>
      {admin.dialogs}
    </div>
  );
}
