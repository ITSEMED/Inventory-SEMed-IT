"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, RotateCcw, Search, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NX_DLG } from "@/styles/nx-fonts";
import { restoreItem, restoreItems, purgeItems, setTrashAutoPurge, type TrashKind } from "@/lib/actions/trash";
import { TRASH_AUTO_PURGE_CHOICES, autoPurgeDaysLeft, trashAgeBucket, type TrashAgeBucket } from "@/lib/trash-kinds";
import { daysUntil, formatDateTime } from "@/lib/utils";
import { DataPage } from "./nx-data-parts";

export type TrashItem = { id: number; label: string; sub: string; deletedAt: string };
export type TrashData = { employees: TrashItem[]; departments: TrashItem[]; software: TrashItem[]; requests: TrashItem[]; procurements: TrashItem[]; assets: TrashItem[]; accessRequests: TrashItem[]; designRequests: TrashItem[]; ideas: TrashItem[]; budgetProjects: TrashItem[]; expenses: TrashItem[]; budgetLines: TrashItem[]; pmBatches: TrashItem[]; pmSchedules: TrashItem[]; contracts: TrashItem[]; rcaCases: TrashItem[]; priceComparisons: TrashItem[]; signageScreens: TrashItem[]; signageMedia: TrashItem[]; purchaseRequisitions: TrashItem[] };

const SECTIONS: { kind: TrashKind; title: string; key: keyof TrashData }[] = [
  { kind: "employee", title: "พนักงาน", key: "employees" },
  { kind: "department", title: "แผนก", key: "departments" },
  { kind: "software", title: "ซอฟต์แวร์", key: "software" },
  { kind: "request", title: "คำร้องแจ้งปัญหา", key: "requests" },
  { kind: "procurement", title: "คำขอเบิกอุปกรณ์", key: "procurements" },
  { kind: "asset", title: "อุปกรณ์ (คีย์ผิด/ซ้ำ)", key: "assets" },
  { kind: "access_request", title: "คำขอสิทธิ์ใช้งานระบบ", key: "accessRequests" },
  { kind: "design_request", title: "งานสั่งทำกราฟิก", key: "designRequests" },
  { kind: "rca_case", title: "เรื่อง RCA/CAPA", key: "rcaCases" },
  { kind: "price_comparison", title: "ใบเปรียบเทียบราคา", key: "priceComparisons" },
  { kind: "idea", title: "ไอเดียปรับปรุงพัฒนาระบบ", key: "ideas" },
  { kind: "budget_project", title: "โครงการงบประมาณ", key: "budgetProjects" },
  { kind: "expense", title: "ค่าใช้จ่าย (งบประมาณ)", key: "expenses" },
  { kind: "purchase_requisition", title: "ใบ PR ถึงฝ่ายจัดซื้อ", key: "purchaseRequisitions" },
  { kind: "budget_line", title: "รายการแผนงบ", key: "budgetLines" },
  { kind: "pm_batch", title: "รอบ PM", key: "pmBatches" },
  { kind: "pm_schedule", title: "แผน PM รายเครื่อง", key: "pmSchedules" },
  { kind: "contract", title: "สัญญาบริการ", key: "contracts" },
  { kind: "signage_screen", title: "จอประชาสัมพันธ์", key: "signageScreens" },
  { kind: "signage_media", title: "สื่อจอประชาสัมพันธ์", key: "signageMedia" },
];
const TITLE = Object.fromEntries(SECTIONS.map((s) => [s.kind, s.title])) as Record<TrashKind, string>;

/** ช่วงอายุบนแถบด้านบน — สีจาก token ของธีม nx (ข้อความกำกับทุกช่วง ไม่สื่อด้วยสีอย่างเดียว) */
const BUCKETS: { key: TrashAgeBucket; label: string; color: string }[] = [
  { key: "new", label: "ไม่เกิน 30 วัน", color: "var(--nx-info)" },
  { key: "mid", label: "31–90 วัน", color: "var(--nx-warn)" },
  { key: "old", label: "เกิน 90 วัน", color: "var(--nx-crit)" },
];
const PER_PAGE = 20;
/** server รับครั้งละไม่เกิน 100 (BULK_LIMIT ใน actions/trash.ts) — ทำเกินนั้นแบ่งเป็นชุดพร้อมแถบความคืบหน้า */
const CHUNK = 100;
/** listTrash() cap ไว้ประเภทละ 200 แถวล่าสุด */
const LIST_CAP = 200;

type Row = TrashItem & { kind: TrashKind; key: string; days: number; bucket: TrashAgeBucket };
type Bin = TrashKind | "all";
type Run = { title: string; verb: string; total: number; done: number; failures: { label: string; error: string }[]; finished: boolean };

const agoText = (days: number) => (days <= 0 ? "ลบวันนี้" : days === 1 ? "ลบเมื่อวาน" : `ลบเมื่อ ${days} วันก่อน`);

/**
 * ถังขยะ (แบบ B "ชั้นวางตามประเภท + เส้นอายุ"):
 * แถบอายุด้านบนกดกรองได้ และเป็นที่ตั้งการล้างอัตโนมัติ · ซ้ายเป็นชั้นของแต่ละประเภท · ขวาเป็นรายการในชั้นที่เลือก
 * พร้อม "กู้คืนทั้งชั้น / ลบทั้งชั้น" · ติ๊กทั้งหน้าแล้วขยายเป็นทั้งชั้นได้ · Shift+คลิกเลือกเป็นช่วง · ล้างทั้งถังต้องพิมพ์จำนวนยืนยัน
 */
export function TrashView({ data, isAdmin, nowMs, autoDays: autoInit }: { data: TrashData; isAdmin: boolean; nowMs: number; autoDays: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [bin, setBin] = useState<Bin>("all");
  const [bucket, setBucket] = useState<TrashAgeBucket | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [autoDays, setAutoDays] = useState(autoInit);
  const [run, setRun] = useState<Run | null>(null);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [emptyCode, setEmptyCode] = useState("");
  const [emptyErr, setEmptyErr] = useState("");
  const { confirm, dialog } = useConfirm();

  const rows = useMemo(() => {
    const now = new Date(nowMs);
    return SECTIONS.flatMap((s) => data[s.key].map((it): Row => {
      const days = -(daysUntil(it.deletedAt, now) ?? 0);
      return { ...it, kind: s.kind, key: `${s.kind}:${it.id}`, days, bucket: trashAgeBucket(days) };
    }));
  }, [data, nowMs]);
  const capped = SECTIONS.some((s) => data[s.key].length >= LIST_CAP);

  const kinds = useMemo(() => {
    const m = new Map<TrashKind, number>();
    for (const r of rows) m.set(r.kind, (m.get(r.kind) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [rows]);
  const countOf = (b: Bin, bk: TrashAgeBucket | null) => rows.filter((r) => (b === "all" || r.kind === b) && (!bk || r.bucket === bk)).length;

  const q = query.trim().toLowerCase();
  // ของในชั้นที่เลือก (ตามช่วงอายุ + คำค้น) เรียงค้างนานสุดก่อน — ชุดเดียวกับที่ "ทั้งชั้น" ทำงานด้วย
  const matching = useMemo(() => rows
    .filter((r) => (bin === "all" || r.kind === bin) && (!bucket || r.bucket === bucket) && (!q || `${r.label} ${r.sub}`.toLowerCase().includes(q)))
    .sort((a, b) => b.days - a.days || a.key.localeCompare(b.key)), [rows, bin, bucket, q]);
  const pages = Math.max(1, Math.ceil(matching.length / PER_PAGE));
  const pg = Math.min(page, pages - 1);
  const pageRows = matching.slice(pg * PER_PAGE, pg * PER_PAGE + PER_PAGE);

  // รายการที่เลือกซึ่งยังอยู่ในถังขยะ (หลัง refresh ของที่หายไปแล้วต้องไม่ถูกนับ)
  const selected = allMatching ? matching : rows.filter((r) => picked.has(r.key));
  const isOn = (r: Row) => allMatching || picked.has(r.key);
  const allOnPage = pageRows.length > 0 && pageRows.every(isOn);
  const someOnPage = pageRows.some(isOn);

  const resetPick = () => { setPicked(new Set()); setAllMatching(false); setAnchor(null); };
  const chooseBin = (b: Bin) => { setBin(b); setPage(0); setQuery(""); resetPick(); };
  const chooseBucket = (b: TrashAgeBucket) => { setBucket((cur) => (cur === b ? null : b)); setPage(0); resetPick(); };

  function togglePick(r: Row, shift: boolean) {
    const next = new Set(allMatching ? matching.map((x) => x.key) : picked);
    const on = !isOn(r);
    if (shift && anchor) {
      const keys = matching.map((x) => x.key);
      const a = keys.indexOf(anchor), b = keys.indexOf(r.key);
      if (a > -1 && b > -1) for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) { if (on) next.add(k); else next.delete(k); }
    } else if (on) next.add(r.key); else next.delete(r.key);
    setAllMatching(false); setPicked(next); setAnchor(r.key);
  }
  function togglePage() {
    if (allMatching) { resetPick(); return; }
    const next = new Set(picked);
    for (const r of pageRows) { if (allOnPage) next.delete(r.key); else next.add(r.key); }
    setPicked(next);
  }

  /** ทำทีละชุด 100 รายการพร้อมแถบความคืบหน้า — รายการที่ล้มไม่ทำให้ชุดอื่นหยุด */
  async function runBatches(list: Row[], mode: "restore" | "purge", title: string) {
    const verb = mode === "restore" ? "กู้คืน" : "ลบถาวร";
    const label = new Map(list.map((r) => [r.key, r.label]));
    let done = 0;
    const failures: Run["failures"] = [];
    setRun({ title, verb, total: list.length, done: 0, failures: [], finished: false });
    for (let i = 0; i < list.length; i += CHUNK) {
      const items = list.slice(i, i + CHUNK).map((r) => ({ kind: r.kind, id: r.id }));
      try {
        const res = await (mode === "restore" ? restoreItems(items) : purgeItems(items));
        done += res.done;
        for (const f of res.failures ?? []) failures.push({ label: label.get(`${f.kind}:${f.id}`) ?? `${TITLE[f.kind]} #${f.id}`, error: f.error });
        if (res.done === 0 && (res.failures ?? []).length === 0 && res.error) failures.push({ label: `ชุดที่ ${i / CHUNK + 1}`, error: res.error });
      } catch (e) {
        failures.push({ label: `ชุดที่ ${i / CHUNK + 1}`, error: (e as Error).message || "เชื่อมต่อไม่ได้" });
      }
      setRun({ title, verb, total: list.length, done: Math.min(list.length, i + items.length), failures: [...failures], finished: false });
    }
    setRun({ title, verb, total: list.length, done, failures, finished: true });
    resetPick();
    router.refresh();
  }

  function restoreOne(r: Row) {
    start(async () => {
      const res = await restoreItem(r.kind, r.id);
      if (res.ok) { toast.success(`กู้คืน “${r.label}” แล้ว`); setPicked((p) => { const n = new Set(p); n.delete(r.key); return n; }); router.refresh(); }
      else toast.error(res.error ?? "กู้คืนไม่สำเร็จ");
    });
  }

  async function purgeOne(r: Row) {
    // ถามให้เสร็จก่อนค่อยเปิด transition (ดู use-confirm.tsx)
    const ok = await confirm({
      title: `ลบ “${r.label}” ถาวร?`,
      description: `${TITLE[r.kind]} · ลบเมื่อ ${formatDateTime(r.deletedAt)} — จะถูกลบออกจากฐานข้อมูลพร้อมไฟล์แนบ กู้คืนไม่ได้อีก`,
      confirmLabel: "ลบถาวร",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await purgeItems([{ kind: r.kind, id: r.id }]);
      if (res.done > 0) { toast.success(`ลบ “${r.label}” ถาวรแล้ว`); router.refresh(); }
      else toast.error(res.failures?.[0]?.error ?? res.error ?? "ลบไม่สำเร็จ");
    });
  }

  const binName = bin === "all" ? "ทุกประเภท" : TITLE[bin];
  const bucketName = bucket ? BUCKETS.find((b) => b.key === bucket)!.label : "";

  async function restoreList(list: Row[], title: string) {
    if (list.length === 0) return;
    if (list.length > 1 && !(await confirm({ title: `กู้คืน ${list.length} รายการ?`, description: "รายการจะกลับไปแสดงในหน้าเดิมของแต่ละประเภท", confirmLabel: `กู้คืน ${list.length} รายการ` }))) return;
    void runBatches(list, "restore", title);
  }
  async function purgeList(list: Row[], title: string, what: string) {
    if (list.length === 0) return;
    const ok = await confirm({
      title: `ลบ${what} ${list.length} รายการถาวร?`,
      description: `${list.slice(0, 3).map((r) => r.label).join(", ")}${list.length > 3 ? ` และอีก ${list.length - 3} รายการ` : ""} จะถูกลบออกจากฐานข้อมูลพร้อมไฟล์แนบ กู้คืนไม่ได้อีก`,
      confirmLabel: `ลบถาวร ${list.length} รายการ`,
      tone: "destructive",
    });
    if (!ok) return;
    void runBatches(list, "purge", title);
  }

  function openEmpty() { setEmptyCode(""); setEmptyErr(""); setEmptyOpen(true); }
  function confirmEmpty() {
    if (emptyCode.trim() !== String(rows.length)) { setEmptyErr(`พิมพ์ตัวเลข ${rows.length} ให้ตรงก่อนกดลบ`); return; }
    setEmptyOpen(false);
    void runBatches([...rows].sort((a, b) => b.days - a.days), "purge", "ล้างถังขยะ");
  }

  function chooseAuto(n: number) {
    if (n === autoDays) return;
    const prev = autoDays;
    setAutoDays(n);
    start(async () => {
      const res = await setTrashAutoPurge(n);
      if (res.ok) toast.success(n ? `ล้างอัตโนมัติรายการที่ค้างเกิน ${n} วัน` : "ปิดการล้างอัตโนมัติแล้ว");
      else { setAutoDays(prev); toast.error(res.error ?? "บันทึกไม่สำเร็จ"); }
    });
  }
  const dueNow = autoDays ? rows.filter((r) => r.days >= autoDays).length : 0;
  const total = rows.length;

  return (
    <DataPage
      title="ถังขยะ"
      sub="รายการที่ถูกลบ กู้คืนได้จนกว่าจะลบถาวร"
      actions={isAdmin && total > 0 ? (
        <button type="button" className="nxr-btn dng" disabled={pending || !!run} onClick={openEmpty}><Trash2 aria-hidden="true" />ล้างถังขยะ…</button>
      ) : undefined}
    >
      <div className="nxtb-stack">
        <section className="nx-card nx-still nxtb-age" aria-label="อายุของรายการในถังขยะ">
          <div className="nxtb-agehd">
            <div>
              <h2>ของในถังขยะ</h2>
              <strong>{total}<span>รายการ ใน {kinds.length} ประเภท</span></strong>
            </div>
            {isAdmin && (
              <div className="nxtb-auto">
                <span id="nxtb-auto-l">ล้างอัตโนมัติเมื่อค้างเกิน</span>
                <div className="nx-seg" role="group" aria-labelledby="nxtb-auto-l">
                  {TRASH_AUTO_PURGE_CHOICES.map((n) => (
                    <button key={n} type="button" aria-pressed={autoDays === n} disabled={pending} onClick={() => chooseAuto(n)}>{n ? `${n} วัน` : "ปิด"}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {total > 0 && (
            <div className="nxtb-bar" role="group" aria-label="กรองตามอายุในถังขยะ">
              {BUCKETS.map((b) => {
                const n = countOf("all", b.key);
                return (
                  <button key={b.key} type="button" className="nxtb-seg" aria-pressed={bucket === b.key} onClick={() => chooseBucket(b.key)}
                    style={{ ["--w" as string]: Math.max(n, 1), ["--c" as string]: b.color }}>
                    <b>{n}</b><small>{b.label}</small>
                  </button>
                );
              })}
            </div>
          )}
          {autoDays > 0 ? (
            <p className="nxtb-cut" role="status">
              <i aria-hidden="true" />
              {dueNow > 0 ? `${dueNow} รายการค้างเกิน ${autoDays} วันแล้ว จะถูกลบถาวรรอบถัดไป · ` : ""}
              ระบบลบรายการที่ค้างเกิน {autoDays} วันพร้อมไฟล์แนบทุกวันเวลา 18:00 น. หลังสำรองข้อมูลสำเร็จ (รายการที่มีข้อมูลผูกอยู่จะข้ามไป)
            </p>
          ) : (
            <p className="nxdm-note">ปิดการล้างอัตโนมัติอยู่ — รายการอยู่ในถังขยะจนกว่าจะกดลบถาวรเอง</p>
          )}
        </section>

        <div className="nxtb-split">
          {total > 0 && (
            <nav className="nx-card nx-still nxtb-shelf" aria-label="ประเภทในถังขยะ">
              {(["all", ...kinds] as Bin[]).map((b) => {
                const all = countOf(b, null);
                return (
                  <button key={b} type="button" className="nxtb-bin" aria-current={bin === b} onClick={() => chooseBin(b)}>
                    <span>{b === "all" ? "ทุกประเภท" : TITLE[b]}</span>
                    <b>{countOf(b, bucket)}</b>
                    <span className="nxtb-mini" aria-hidden="true">
                      {BUCKETS.map((k) => <i key={k.key} style={{ width: `${all ? (countOf(b, k.key) / all) * 100 : 0}%`, background: k.color }} />)}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}

          <div className="nxtb-stack">
            <section className="nx-card nx-still nxtb-panel" aria-label={`รายการใน${binName}`}>
              <div className="nxtb-ph">
                <h2>{binName}<small>{matching.length} รายการ{bucketName ? ` · ลบมา${bucketName}` : ""}</small></h2>
                {matching.length > 0 && (
                  <div>
                    <button type="button" className="nxr-btn" disabled={pending || !!run} onClick={() => restoreList(matching, `กู้คืน${binName}`)}><RotateCcw aria-hidden="true" />กู้คืนทั้งชั้น</button>
                    {isAdmin && <button type="button" className="nxr-btn dng" disabled={pending || !!run} onClick={() => purgeList(matching, `ลบ${binName}`, `${binName}${bucketName ? `ที่ลบมา${bucketName}` : ""}ทั้งหมด`)}><Trash2 aria-hidden="true" />ลบทั้งชั้น</button>}
                  </div>
                )}
              </div>

              {total === 0 ? (
                <div className="nxdm-empty"><b>ถังขยะว่าง</b>ไม่มีรายการที่ถูกลบ</div>
              ) : (
                <>
                  <div className="nxtb-tools">
                    {matching.length > 0 ? (
                      <label className="nxtb-selall">
                        <span className="nxdm-ck">
                          <input type="checkbox" checked={allOnPage} ref={(el) => { if (el) el.indeterminate = !allOnPage && someOnPage; }} onChange={togglePage} aria-label="เลือกทุกแถวในหน้านี้" />
                        </span>
                        เลือกทั้งหน้า
                      </label>
                    ) : <span />}
                    <label className="nxr-search">
                      <Search aria-hidden="true" />
                      <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); setAllMatching(false); }} placeholder="ค้นหาในชั้นนี้" aria-label={`ค้นหาใน${binName}`} />
                    </label>
                  </div>

                  {allOnPage && !allMatching && matching.length > pageRows.length && (
                    <div className="nxtb-all" role="status">
                      เลือกครบ {pageRows.length} รายการในหน้านี้
                      <button type="button" onClick={() => setAllMatching(true)}>เลือกทั้ง {matching.length} รายการในชั้นนี้</button>
                    </div>
                  )}
                  {allMatching && (
                    <div className="nxtb-all" role="status">
                      เลือกทั้ง {matching.length} รายการในชั้นนี้แล้ว
                      <button type="button" onClick={resetPick}>ยกเลิกการเลือก</button>
                    </div>
                  )}

                  {matching.length === 0 ? (
                    <div className="nxdm-empty"><b>ไม่มีรายการที่ตรงกัน</b>เลือกชั้นอื่น ล้างตัวกรองอายุ หรือลองคำค้นอื่น</div>
                  ) : pageRows.map((r) => {
                    const left = autoPurgeDaysLeft(r.days, autoDays);
                    return (
                      <div key={r.key} className={`nxtb-row${isOn(r) ? " sel" : ""}`}>
                        <label className="nxdm-ck">
                          <input type="checkbox" checked={isOn(r)} onChange={() => {}} onClick={(e) => togglePick(r, e.shiftKey)} aria-label={`เลือก ${r.label}`} />
                        </label>
                        <div className="nxdm-main">
                          <b>{r.label}</b>
                          <small>{[bin === "all" ? TITLE[r.kind] : "", r.sub].filter(Boolean).join(" · ")}</small>
                        </div>
                        <span className="nxtb-when" title={`ลบเมื่อ ${formatDateTime(r.deletedAt)}`}>
                          <span>{agoText(r.days)}</span>
                          {left !== null && (left === 0 ? <em className="now">ลบเองรอบถัดไป</em> : <em>ลบเองใน {left} วัน</em>)}
                        </span>
                        <div className="nxtb-acts">
                          <button type="button" className="nxtb-ico" disabled={pending || !!run} onClick={() => restoreOne(r)} aria-label={`กู้คืน ${r.label}`} title="กู้คืน"><RotateCcw aria-hidden="true" /></button>
                          {isAdmin && <button type="button" className="nxtb-ico dng" disabled={pending || !!run} onClick={() => purgeOne(r)} aria-label={`ลบ ${r.label} ถาวร`} title="ลบถาวร"><Trash2 aria-hidden="true" /></button>}
                        </div>
                      </div>
                    );
                  })}

                  {matching.length > PER_PAGE && (
                    <div className="nxdm-pager">
                      <span>{pg * PER_PAGE + 1}–{Math.min(matching.length, pg * PER_PAGE + PER_PAGE)} จาก {matching.length} · เรียงค้างนานสุดก่อน</span>
                      <div>
                        <button type="button" className="nxr-btn" disabled={pg === 0} onClick={() => setPage(pg - 1)} aria-label="หน้าก่อน"><ChevronLeft aria-hidden="true" /></button>
                        <button type="button" className="nxr-btn" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)} aria-label="หน้าถัดไป"><ChevronRight aria-hidden="true" /></button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            {selected.length > 0 ? (
              <div className="nxdm-foot">
                <p role="status">เลือกไว้ {selected.length} รายการ</p>
                <div>
                  <button type="button" className="nxr-btn" disabled={!!run} onClick={resetPick}>ไม่เลือกแล้ว</button>
                  {isAdmin && <button type="button" className="nxr-btn dng" disabled={pending || !!run} onClick={() => purgeList(selected, "ลบรายการที่เลือก", "รายการที่เลือก")}><Trash2 aria-hidden="true" />ลบถาวร {selected.length}</button>}
                  <button type="button" className="nxr-btn pri" disabled={pending || !!run} onClick={() => restoreList(selected, "กู้คืนรายการที่เลือก")}><RotateCcw aria-hidden="true" />กู้คืน {selected.length}</button>
                </div>
              </div>
            ) : total > 0 ? (
              <p className="nxdm-note">
                กด Shift ค้างแล้วคลิกเพื่อเลือกเป็นช่วง · ปุ่มท้ายแถวกู้คืน{isAdmin ? "หรือลบถาวร" : ""}รายการเดียวได้ทันที
                {capped ? ` · ประเภทที่มีเกิน ${LIST_CAP} รายการแสดงเฉพาะ ${LIST_CAP} รายการที่ลบล่าสุด` : ""}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* ล้างทั้งถัง: พิมพ์จำนวนรายการเพื่อยืนยัน (ปุ่มเปิดเสมอ — ตรวจตอนกด แล้วบอกใต้ช่อง ตาม DESIGN.md §7) */}
      <Dialog open={emptyOpen} onOpenChange={setEmptyOpen}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>ล้างถังขยะทั้งหมด {total} รายการ?</DialogTitle>
            <DialogDescription>
              ทุกรายการในทุกประเภทจะถูกลบออกจากฐานข้อมูลพร้อมไฟล์แนบ กู้คืนไม่ได้อีก · ถ้าจะลบเฉพาะบางประเภทหรือบางช่วงอายุ ให้เลือกชั้นหรือช่วงอายุแล้วกด “ลบทั้งชั้น” แทน
            </DialogDescription>
          </DialogHeader>
          <Field label={`พิมพ์ ${total} เพื่อยืนยัน`} error={emptyErr || undefined}>
            <Input value={emptyCode} inputMode="numeric" autoComplete="off" onChange={(e) => { setEmptyCode(e.target.value); setEmptyErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") confirmEmpty(); }} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmptyOpen(false)}>ยกเลิก</Button>
            <Button variant="destructive" onClick={confirmEmpty}><Trash2 aria-hidden="true" />ลบถาวร {total} รายการ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ความคืบหน้าของงานหลายรายการ — ปิดไม่ได้จนกว่าจะเสร็จ (ปิดแท็บกลางทาง = ชุดที่ทำไปแล้วไม่ย้อนกลับ) */}
      <Dialog open={!!run} onOpenChange={(v) => { if (!v && run?.finished) setRun(null); }}>
        <DialogContent className={NX_DLG}>
          {run && (
            <>
              <DialogHeader>
                <DialogTitle>{run.finished ? `${run.title} เสร็จแล้ว` : `กำลัง${run.title}…`}</DialogTitle>
                <DialogDescription role="status">
                  {run.finished
                    ? `${run.verb}แล้ว ${run.done} จาก ${run.total} รายการ${run.failures.length ? ` · ทำไม่ได้ ${run.failures.length} รายการ ยังอยู่ในถังขยะ` : ""}`
                    : `ทำแล้ว ${run.done} จาก ${run.total} รายการ — ชุดละ ${CHUNK} รายการ รอจนเสร็จก่อนปิดหน้านี้`}
                </DialogDescription>
              </DialogHeader>
              <div className={`nxtb-dbar${run.verb === "กู้คืน" ? " ok" : ""}`} role="progressbar" aria-label={`ความคืบหน้าการ${run.verb}`} aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={run.done}>
                <i style={{ width: `${run.total ? (Math.min(run.done + run.failures.length, run.total) / run.total) * 100 : 100}%` }} />
              </div>
              {run.finished && run.failures.length > 0 && (
                <ul className="nxtb-fail">
                  {run.failures.slice(0, 30).map((f, i) => <li key={i}><b>{f.label}</b> — {f.error}</li>)}
                  {run.failures.length > 30 && <li>และอีก {run.failures.length - 30} รายการ</li>}
                </ul>
              )}
              {run.finished && <DialogFooter><Button onClick={() => setRun(null)}>ปิด</Button></DialogFooter>}
            </>
          )}
        </DialogContent>
      </Dialog>
      {dialog}
    </DataPage>
  );
}
