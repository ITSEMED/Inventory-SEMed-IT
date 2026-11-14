"use client";

import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, Download, ExternalLink, Loader2, Printer, Search } from "lucide-react";
import { cn, todayISOInThailand } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { getOrCreatePmPublicTokens } from "@/lib/actions/pm-labels";
import { withTimeout } from "@/lib/export/csv";
import { fitDeviceName } from "@/lib/export/pm-label-layout";
import {
  groupCheckState, groupLabelRows, groupTargets, LABEL_FILTERS, labelSecondLine, LABEL_GROUP_BY, matchLabelFilter, matchLabelSearch, rollOf, selectionMix,
  type LabelFilter, type LabelGroupBy, type LabelRow,
} from "@/lib/pm/pm-labels-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-pm.css";
import "./nx-pm-labels.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";
/** จำนวนแถวที่แสดงต่อกลุ่มก่อนกด "แสดงอีก" */
const PAGE = 12;

/** งานที่กำลังทำอยู่ — rowId มีค่าเมื่อกดปุ่มท้ายแถว (ใช้เลือกว่าจะหมุน spinner ที่ปุ่มไหน) */
type Busy = { kind: "download" | "print" | "preview"; rowId?: number };

const subscribeNoop = () => () => {};

/**
 * ภาพแทน QR ของตัวอย่างดวง — รหัสจริงของเครื่องออกตอนกดพิมพ์ครั้งแรก (getOrCreatePmPublicTokens) จึงวาด QR จริงล่วงหน้าไม่ได้
 * ลายคงที่ต่อรหัสอุปกรณ์ (ไม่สุ่มตอน render) และสแกนไม่ได้โดยตั้งใจ
 */
function SampleQr({ seed }: { seed: string }) {
  const n = 21;
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const inEye = (x: number, y: number) => (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8);
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (inEye(x, y)) continue;
    h = Math.imul(h ^ (x * 31 + y), 16777619) >>> 0;
    if (h & 1) d += `M${x} ${y}h1v1h-1z`;
  }
  const eye = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <path d={`M${x} ${y}h7v7h-7z`} style={{ fill: "#111418" }} />
      <path d={`M${x + 1} ${y + 1}h5v5h-5z`} style={{ fill: "#fbfbf8" }} />
      <path d={`M${x + 2} ${y + 2}h3v3h-3z`} style={{ fill: "#111418" }} />
    </g>
  );
  return <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} aria-hidden="true"><path d={d} style={{ fill: "#111418" }} />{eye(0, 0)}{eye(n - 7, 0)}{eye(0, n - 7)}</svg>;
}

/** หนึ่งดวงในภาพม้วน — ข้อความเดียวกับที่ pm-label-pdf.tsx พิมพ์ (รหัส · ชื่อ 2 บรรทัดจาก fitDeviceName · คำชวนสแกน) */
function SampleLabel({ row }: { row: LabelRow | null }) {
  if (!row) return <div className="nxlb-lab blank">ช่องว่าง</div>;
  return (
    <div className="nxlb-lab">
      <SampleQr seed={row.assetId} />
      <div>
        <b>{row.assetId}</b>
        {fitDeviceName(labelSecondLine(row)).map((line, i) => <span key={i}>{line}</span>)}
        <em>สแกนดูประวัติ<br />การตรวจเช็ค</em>
      </div>
    </div>
  );
}

/**
 * หน้าพิมพ์สติ๊กเกอร์ QR ของ PM (ธีม nx) — แบบที่อนุมัติ: docs/mockups/pm-labels-nx-minimal.html ("ม้วนที่จะพิมพ์")
 * ซ้าย = เครื่องจัดกลุ่มตามแผนก/หมวด/ที่ตั้ง ติ๊กทั้งกลุ่มได้ · ขวา = ม้วนที่จะออกจากเครื่องพิมพ์ วาดตามสัดส่วนจริง
 * การนับ/กรอง/จัดกลุ่มมาจาก lib/pm/pm-labels-view.pure.ts · การออกรหัสและสร้าง PDF เป็นของเดิม (actions/pm-labels.ts, export/pm-label-pdf.tsx)
 */
export function PmLabelsNx({ rows }: { rows: LabelRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Busy | null>(null);
  const [by, setBy] = useState<LabelGroupBy>("dept");
  const [filter, setFilter] = useState<LabelFilter>("todo");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const [limits, setLimits] = useState<Record<string, number>>({});
  // แถบพิมพ์ของจอแคบ portal ไป document.body — มีเฉพาะฝั่ง client
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const shown = useMemo(() => rows.filter((r) => matchLabelFilter(r, filter) && matchLabelSearch(r, query)), [rows, filter, query]);
  const groups = useMemo(() => groupLabelRows(rows, shown, by), [rows, shown, by]);
  const picked = useMemo(() => rows.filter((r) => selected.has(r.id)), [rows, selected]);
  const todoCount = useMemo(() => rows.filter((r) => r.token == null).length, [rows]);
  const searching = query.trim() !== "";
  const roll = rollOf(picked.length);
  const mix = selectionMix(picked, by);
  const sample = picked.length ? picked : rows.filter((r) => r.token == null).slice(0, 1);

  const toggle = (ids: number[], on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });
  const toggleGroup = (key: string) => setOpened((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  async function buildLabelItems(targets: LabelRow[]) {
    if (!SITE_URL) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มี domain ให้สแกน");
    // backstop กันปุ่มหมุนค้างถาวรถ้า server action ไม่ตอบ — ตั้ง 60 วิ เพราะการพิมพ์ครั้งแรกของชุดใหญ่ต้องออกรหัสทีละเครื่อง
    const tokenMap = await withTimeout(getOrCreatePmPublicTokens(targets.map((r) => r.id)), 60000, "ดึงรหัสสติ๊กเกอร์");
    const QRCode = (await import("qrcode")).default;
    const items = [];
    for (const row of targets) {
      const token = tokenMap.get(row.id);
      if (!token) continue; // ออกรหัสไม่สำเร็จ — ข้ามเครื่องนี้ ไม่ทำให้ทั้งชุดพัง
      const url = `${SITE_URL.replace(/\/+$/, "")}/pm/${token}`;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" });
      items.push({ assetId: row.assetId, deviceName: labelSecondLine(row), qrDataUrl });
    }
    return items;
  }

  /** ปุ่มเปิดเสมอ (DESIGN.md §7) — ยังไม่เลือกเครื่องให้บอกว่าต้องทำอะไร ไม่ใช่ปิดปุ่มเงียบ ๆ */
  function needSelection() {
    if (picked.length) return false;
    toast.error("ยังไม่ได้เลือกเครื่อง — ติ๊กเครื่องจากรายการ หรือติ๊กทั้งกลุ่มที่หัวกลุ่ม");
    return true;
  }

  async function handleDownload() {
    if (needSelection()) return;
    setBusy({ kind: "download" });
    try {
      const items = await buildLabelItems(picked);
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { downloadPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await downloadPmLabelPdf(items, {}, `pm-labels-${todayISOInThailand()}`);
      toast.success(`สร้างสติ๊กเกอร์ ${items.length} ดวงแล้ว`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างสติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint(targets: LabelRow[], rowId?: number) {
    if (rowId === undefined && needSelection()) return;
    setBusy({ kind: "print", rowId });
    try {
      const items = await buildLabelItems(targets);
      if (items.length === 0) { toast.error("ไม่มีเครื่องที่สร้างสติ๊กเกอร์ได้"); return; }
      const { printPmLabelPdf } = await import("@/lib/export/pm-label-pdf");
      await printPmLabelPdf(items, {});
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "พิมพ์สติ๊กเกอร์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  /** เครื่องที่ยังไม่เคยพิมพ์ยังไม่มีรหัส — ต้องเปิดแท็บก่อน await ไม่งั้นโดน popup blocker */
  async function handlePreview(row: LabelRow) {
    const tab = window.open("", "_blank", "noopener");
    setBusy({ kind: "preview", rowId: row.id });
    try {
      const tokenMap = await withTimeout(getOrCreatePmPublicTokens([row.id]), 60000, "ดึงรหัสสติ๊กเกอร์");
      const token = tokenMap.get(row.id);
      if (!token) throw new Error("สร้างรหัสสติ๊กเกอร์ไม่สำเร็จ");
      if (tab) tab.location.href = `/pm/${token}`;
      router.refresh();
    } catch (e) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "เปิดหน้าตัวอย่างไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const printBusy = busy?.kind === "print" && busy.rowId === undefined;
  const printLabel = picked.length ? `พิมพ์ ${picked.length} ดวง` : "พิมพ์";

  return (
    <div className={cn("nxr nxrp nxpm nxlb", picked.length > 0 && "docked")}>
      <div className="nxr-wrap">
        <div className="nxrp-title">
          <div>
            <h1>สติ๊กเกอร์ QR ของ PM</h1>
            <p><b>{todoCount}</b> จาก <b>{rows.length}</b> เครื่องยังไม่เคยพิมพ์ · ติดครั้งเดียวตลอดอายุเครื่อง</p>
          </div>
          <div className="nxlb-acts"><Link className="nxr-btn" href="/pm"><ChevronLeft aria-hidden="true" />แผน PM</Link></div>
        </div>

        <div className="nxlb-tools">
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหารหัส ชื่อเครื่อง ที่ตั้ง หรือแผนก" aria-label="ค้นหาเครื่อง" />
          </label>
          <div className="nxlb-filt" role="group" aria-label="กรองตามสติ๊กเกอร์">
            {LABEL_FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label}<b>{rows.filter((r) => matchLabelFilter(r, f.key)).length}</b>
              </button>
            ))}
          </div>
          <div className="nxlb-seg">
            <span>จัดกลุ่มตาม</span>
            <div className="nx-seg" role="group" aria-label="จัดกลุ่มตาม">
              {LABEL_GROUP_BY.map((g) => (
                <button key={g.key} type="button" aria-pressed={by === g.key} onClick={() => { setBy(g.key); setOpened(new Set()); setLimits({}); }}>{g.label}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="nxlb-cols">
          <section className="nxpm-panel nx-still" aria-label="เครื่องที่พิมพ์สติ๊กเกอร์ได้">
            {groups.length === 0 ? (
              <div className="nxlb-none">
                <b>{rows.length === 0 ? "ยังไม่มีเครื่องที่พิมพ์สติ๊กเกอร์ได้" : filter === "todo" && !searching ? "ทุกเครื่องมีสติ๊กเกอร์แล้ว" : "ไม่พบเครื่องที่ตรงกับตัวกรอง"}</b>
                {rows.length === 0 ? "เพิ่มอุปกรณ์ในทะเบียนก่อน แล้วเครื่องจะมาอยู่ที่นี่" : searching ? "ลองค้นด้วยรหัสอุปกรณ์ ชื่อเครื่อง หรือที่ตั้ง" : "สลับไปดู \"เคยพิมพ์แล้ว\" เพื่อพิมพ์ซ้ำดวงที่ชำรุด"}
              </div>
            ) : groups.map((g) => {
              const { targets, onlyTodo } = groupTargets(g.rows);
              const check = groupCheckState(targets, selected);
              const open = opened.has(g.key) || searching;
              const limit = limits[g.key] ?? PAGE;
              return (
                <div key={g.key} className="nxlb-g">
                  <div className="nxlb-gh">
                    <button
                      type="button" className="nxlb-ck" role="checkbox" aria-checked={check.state}
                      aria-label={`เลือก${onlyTodo ? "เครื่องที่ยังไม่เคยพิมพ์" : "ทุกเครื่อง"}ของ ${g.key} ${targets.length} เครื่อง`}
                      onClick={() => toggle(targets.map((r) => r.id), check.state !== "true")}
                    />
                    <button type="button" className="nxlb-gt" aria-expanded={open} onClick={() => toggleGroup(g.key)}>
                      <span className="nm"><b>{g.key}</b><span>ยังไม่พิมพ์ {g.total - g.done} จาก {g.total} เครื่อง</span></span>
                      <span className="nxlb-prop" role="img" aria-label={`พิมพ์แล้ว ${g.done} จาก ${g.total}`} style={{ "--p": `${(g.done / g.total) * 100}%` } as CSSProperties}><u /></span>
                      <ChevronDown aria-hidden="true" />
                    </button>
                    <span className="nxlb-pick">{check.picked > 0 && `เลือกแล้ว ${check.picked}`}</span>
                  </div>
                  {open && (
                    <div className="nxlb-rows">
                      {g.rows.slice(0, limit).map((r) => {
                        const on = selected.has(r.id);
                        const where = [by !== "loc" && r.location, by !== "dept" && r.department, (by === "loc" || (r.name && by !== "cat")) && r.category].filter(Boolean).join(" · ") || "ไม่ระบุที่ตั้ง";
                        return (
                          <div key={r.id} className="nxlb-row">
                            <button type="button" className="nxlb-ck" role="checkbox" aria-checked={on} aria-label={`เลือก ${r.assetId} ${r.name}`.trim()} onClick={() => toggle([r.id], !on)} />
                            {/* ชื่อกดเลือกได้ด้วย (พื้นที่กดใหญ่ขึ้นบนมือถือ) — ตัวควบคุมจริงคือกล่องติ๊กข้างหน้า */}
                            <span className="who" onClick={() => toggle([r.id], !on)}>
                              <b>{r.name || (by === "cat" ? "ไม่มีชื่อเครื่อง" : r.category)}</b>
                              <code translate="no">{r.assetId}</code>
                            </span>
                            <span className="at">{where}</span>
                            <span className={cn("st", r.token && "done")}>
                              <i className="nxlb-dot" style={{ "--c": `var(${r.token ? "--nx-ok" : "--nx-muted"})` } as CSSProperties} />
                              {r.token ? "เคยพิมพ์แล้ว" : "ยังไม่เคยพิมพ์"}
                            </span>
                            <span className="nxlb-ops">
                              <button type="button" className="nxlb-ic" disabled={busy !== null} aria-label={`พิมพ์สติ๊กเกอร์ ${r.assetId} ดวงเดียว`} title="พิมพ์ดวงเดียว" onClick={() => void handlePrint([r], r.id)}>
                                {busy?.kind === "print" && busy.rowId === r.id ? <Loader2 className="spin" aria-hidden="true" /> : <Printer aria-hidden="true" />}
                              </button>
                              {r.token ? (
                                <a className="nxlb-ic" href={`/pm/${r.token}`} target="_blank" rel="noopener" aria-label={`เปิดหน้าที่ QR ของ ${r.assetId} พาไป`} title="เปิดหน้าที่ QR พาไป"><ExternalLink aria-hidden="true" /></a>
                              ) : (
                                <button type="button" className="nxlb-ic" disabled={busy !== null} aria-label={`เปิดหน้าที่ QR ของ ${r.assetId} พาไป`} title="เปิดหน้าที่ QR พาไป" onClick={() => void handlePreview(r)}>
                                  {busy?.kind === "preview" && busy.rowId === r.id ? <Loader2 className="spin" aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
                                </button>
                              )}
                            </span>
                          </div>
                        );
                      })}
                      {g.rows.length > limit && (
                        <button type="button" className="nxlb-more" onClick={() => setLimits((p) => ({ ...p, [g.key]: limit + PAGE * 2 }))}>
                          แสดงอีก {Math.min(PAGE * 2, g.rows.length - limit)} จาก {g.rows.length - limit} เครื่อง
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          <aside className="nx-card nxlb-tray nx-still" aria-label="ม้วนที่จะพิมพ์">
            <h2>{picked.length ? "ม้วนที่จะพิมพ์" : "ตัวอย่างสติ๊กเกอร์"}</h2>
            <div className="nxlb-count">
              <b>{picked.length}<small>ดวง</small></b>
              {picked.length ? (
                <span>ใช้ม้วน <b>{roll.rows} แถว</b><br />{roll.blank ? "แถวสุดท้ายเหลือว่าง 1 ช่อง" : "เต็มทุกแถว"}</span>
              ) : (
                <span>ติ๊กเครื่องจากรายการ<br />หรือติ๊กทั้งกลุ่มที่หัวกลุ่ม</span>
              )}
            </div>
            {sample.length > 0 && (
              <div className="nxlb-roll" role="img" aria-label={picked.length ? `ภาพม้วนสติ๊กเกอร์ ${roll.rows} แถว แถวละ 2 ดวง (ลาย QR เป็นตัวอย่าง)` : "ภาพตัวอย่างสติ๊กเกอร์ 1 ดวง (ลาย QR เป็นตัวอย่าง)"}>
                <div className="nxlb-strip"><SampleLabel row={sample[0]} /><SampleLabel row={sample[1] ?? null} /></div>
                {picked.length > 2 && <div className="nxlb-strip"><SampleLabel row={picked[2]} /><SampleLabel row={picked[3] ?? null} /></div>}
                {picked.length > 4 && <div className="nxlb-strip cut"><SampleLabel row={picked[4]} /><SampleLabel row={picked[5] ?? null} /></div>}
              </div>
            )}
            {picked.length > 6 && <p className="nxlb-rest">และอีก {roll.rows - 3} แถว</p>}
            {mix.length > 0 && (
              <div className="nxlb-mix">
                {mix.slice(0, 6).map((m) => <span key={m.key} className="nxr-tag">{m.key} {m.n}</span>)}
                {mix.length > 6 && <span className="nxr-tag">อีก {mix.length - 6} กลุ่ม</span>}
              </div>
            )}
            <div className="nxlb-do">
              <button type="button" className="nxr-btn pri" disabled={busy !== null} onClick={() => void handlePrint(picked)}>
                {printBusy ? <Loader2 className="spin" aria-hidden="true" /> : <Printer aria-hidden="true" />}{printLabel}
              </button>
              <div>
                <button type="button" className="nxr-btn" disabled={busy !== null} onClick={() => void handleDownload()}>
                  {busy?.kind === "download" ? <Loader2 className="spin" aria-hidden="true" /> : <Download aria-hidden="true" />}ดาวน์โหลด PDF
                </button>
                <button type="button" className="nxr-btn" disabled={picked.length === 0} onClick={() => setSelected(new Set())}>ล้างที่เลือก</button>
              </div>
            </div>
            <p className="nxlb-note">ม้วน <b>80 × 30 มม.</b> แบ่ง 2 ดวงต่อแถว · ตั้งเครื่องพิมพ์ที่ <b>ขนาดจริง 100%</b> ให้ตรงรอยปรุ · พิมพ์แล้วเครื่องจะถูกนับเป็น &quot;เคยพิมพ์แล้ว&quot;</p>
          </aside>
        </div>
      </div>

      {mounted && picked.length > 0 && createPortal(
        <div className={`nxs nxlb-dock ${nxFontVars}`}>
          <span>เลือกแล้ว <b>{picked.length} ดวง</b> · {roll.rows} แถว</span>
          <button type="button" disabled={busy !== null} onClick={() => void handlePrint(picked)}>
            {printBusy ? <Loader2 className="spin" aria-hidden="true" /> : <Printer aria-hidden="true" />}พิมพ์
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
