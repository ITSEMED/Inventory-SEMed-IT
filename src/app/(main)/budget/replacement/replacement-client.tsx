"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Download, Pencil, Settings2 } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-replacement.css";
import { NxFx } from "@/components/nx/nx-fx";
import { setAssetPurchaseYear, sendToBudgetPlan } from "@/lib/actions/budget-replacement";
import { downloadXlsxSingle } from "@/lib/export/xlsx";
import type { ReplacementRow } from "@/lib/lifecycle/candidates";
import type { ReplacementConfig } from "@/lib/lifecycle/replacement.pure";
import type { AgeSource } from "@/lib/lifecycle/age-estimate.pure";
import type { BudgetDocStatus } from "@prisma/client";
import { ReplacementConfigDialog } from "@/components/budget/replacement-config-dialog";
import { selectedSendable } from "@/lib/lifecycle/replacement-plan.pure";

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const PER_PAGE = 20;
/** แหล่งอายุ → [ป้ายสั้น, หยาบ?, คำอธิบายเต็ม] */
const SRC: Record<AgeSource, [string, boolean, string]> = {
  manual: ["กรอกเอง", false, "ปีที่ซื้อกรอกเอง"],
  bios: ["BIOS", false, "เดาจากวันที่ BIOS (Agent)"],
  cpu: ["CPU", false, "เดาจากปีที่ CPU รุ่นนั้นออกขาย + 1 ปี"],
  warranty: ["ประกัน", true, "เดาจากวันหมดประกัน − ระยะประกันของหมวด (หยาบที่สุด)"],
  added: ["วันรับเข้า", true, "จากวันที่รับเข้าทะเบียน (มักเป็นวันลงทะเบียน ไม่ใช่วันซื้อ)"],
};
type Bucket = "replace" | "watch" | "unknown" | "plan";
type SortKey = "score" | "age" | "price";
const STATUS_TH: Record<BudgetDocStatus, string> = { draft: "ร่าง", submitted: "จัดทำ", reviewing: "ตรวจสอบ", approved: "อนุมัติ" };

const baht = (n: number) => "฿" + Math.round(n).toLocaleString("en-US");
const inBucket = (r: ReplacementRow, b: Bucket) =>
  b === "plan" ? r.inPlanYear != null : r.inPlanYear == null && (b === "unknown" ? r.bucket === "unknown" : r.bucket === b);

export function ReplacementClient(props: {
  year: number;
  minYear: number;
  maxYear: number;
  planStatus: BudgetDocStatus | null;
  rows: ReplacementRow[];
  config: ReplacementConfig;
  usefulLife: Record<string, number>;
  medians: Record<string, number>;
  budgetCategories: { id: number; nameTh: string; code: string }[];
  sites: { code: string; name: string }[];
  canSend: boolean;
  canEditYear: boolean;
  canEditConfig: boolean;
}) {
  const { year, rows, config } = props;
  const router = useRouter();
  const [pending, startTx] = useTransition();
  const [bucket, setBucket] = useState<Bucket>("replace");
  const [catF, setCatF] = useState("all");
  const [query, setQuery] = useState("");
  const [siteF, setSiteF] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [pageNo, setPageNo] = useState(0);
  const [sel, setSel] = useState<Set<number>>(() => new Set());
  const [editY, setEditY] = useState<{ id: number; value: string; error?: string } | null>(null);
  const [editP, setEditP] = useState<{ id: number; value: string } | null>(null);
  const [priceOv, setPriceOv] = useState<Record<number, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [month, setMonth] = useState(1);
  const [bcat, setBcat] = useState(() => props.budgetCategories.find((c) => c.code === "HW")?.id ?? props.budgetCategories[0]?.id ?? 0);
  const [cfgOpen, setCfgOpen] = useState(false);

  const priceOf = (r: ReplacementRow) => priceOv[r.id] ?? r.standardPrice;
  const yearOk = year >= props.minYear && year <= props.maxYear;
  const siteName = (code: string | null) => props.sites.find((s) => s.code === code)?.name ?? code ?? "ไม่ระบุสาขา";

  const counts = useMemo(() => {
    const c = { replace: 0, watch: 0, unknown: 0, plan: 0 } as Record<Bucket, number>;
    for (const r of rows) for (const b of ["replace", "watch", "unknown", "plan"] as Bucket[]) if (inBucket(r, b)) c[b]++;
    return c;
  }, [rows]);

  const inB = useMemo(() => rows.filter((r) => inBucket(r, bucket)), [rows, bucket]);
  const catCounts = useMemo(() => {
    const m = new Map<string, { nameTh: string; n: number }>();
    for (const r of inB) { const x = m.get(r.categoryCode) ?? { nameTh: r.categoryNameTh, n: 0 }; x.n++; m.set(r.categoryCode, x); }
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [inB]);

  const list = useMemo(() => {
    let L = inB;
    if (catF !== "all") L = L.filter((r) => r.categoryCode === catF);
    if (siteF !== "all") L = L.filter((r) => r.siteCode === siteF);
    const k = query.trim().toLowerCase();
    if (k) L = L.filter((r) => `${r.assetId} ${r.name} ${r.departmentName ?? ""} ${r.deviceType ?? ""}`.toLowerCase().includes(k));
    const cmp = sortKey === "score"
      ? (a: ReplacementRow, b: ReplacementRow) => (b.score ?? -1) - (a.score ?? -1) || (b.ageYears ?? 0) - (a.ageYears ?? 0)
      : sortKey === "age"
        ? (a: ReplacementRow, b: ReplacementRow) => (b.ageYears ?? -1) - (a.ageYears ?? -1)
        : (a: ReplacementRow, b: ReplacementRow) => (priceOv[b.id] ?? b.standardPrice) - (priceOv[a.id] ?? a.standardPrice);
    return [...L].sort(cmp);
  }, [inB, catF, siteF, query, sortKey, priceOv]);

  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const curPage = Math.min(pageNo, pages - 1);
  const shown = list.slice(curPage * PER_PAGE, curPage * PER_PAGE + PER_PAGE);

  // ตัดเครื่องที่อยู่ในแผนของปีนี้แล้ว (เปลี่ยนปี / มีคนส่งไปก่อน) — ไม่งั้นปุ่มส่งโดนปฏิเสธค้าง
  const chosen = useMemo(() => selectedSendable(sel, rows), [rows, sel]);
  const groups = useMemo(() => {
    const m = new Map<string, ReplacementRow[]>();
    for (const r of chosen) m.set(r.categoryCode, [...(m.get(r.categoryCode) ?? []), r]);
    return [...m].sort(([a], [b]) => a.localeCompare(b));
  }, [chosen]);
  const total = chosen.reduce((s, r) => s + priceOf(r), 0);
  const noPrice = chosen.filter((r) => !priceOf(r)).length;

  const toggle = (id: number, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const resetPage = () => setPageNo(0);

  function saveYear() {
    if (!editY) return;
    const { id, value } = editY;
    startTx(async () => {
      const res = await setAssetPurchaseYear({ assetId: id, yearBE: value });
      if (res.ok) { setEditY(null); toast.success("บันทึกปีที่ซื้อแล้ว"); router.refresh(); }
      else setEditY({ id, value, error: res.error });
    });
  }
  function savePrice() {
    if (!editP) return;
    const v = Number(editP.value.replace(/,/g, ""));
    if (Number.isFinite(v) && v >= 0) setPriceOv((p) => ({ ...p, [editP.id]: v }));
    setEditP(null);
  }
  function send() {
    startTx(async () => {
      const res = await sendToBudgetPlan({ budgetYearBE: year, month, budgetCategoryId: bcat, items: chosen.map((r) => ({ assetId: r.id, price: priceOf(r) })) });
      if (res.ok) {
        toast.success(`เพิ่ม ${res.lines} แถว (${chosen.length} เครื่อง) เข้าแผนงบ ${year} แล้ว · เปิดดูที่ “วางแผนงบ”`);
        setSel(new Set());
        setCartOpen(false);
        router.refresh();
      } else {
        toast.error(res.error ?? "ส่งเข้าแผนงบไม่สำเร็จ");
        router.refresh(); // สถานะแผน/เครื่องที่คนอื่นเพิ่งส่ง อาจเปลี่ยนไปแล้ว
      }
    });
  }
  function exportXlsx() {
    downloadXlsxSingle(`replacement-${year}.xlsx`, `เปลี่ยนเครื่อง ${year}`, chosen.map((r) => ({
      รหัส: r.assetId, ชื่อ: r.name, หมวด: r.categoryNameTh, ชนิด: r.deviceType ?? "", สาขา: siteName(r.siteCode), แผนก: r.departmentName ?? "",
      "อายุ (ปี)": r.ageYears == null ? "" : Math.round(r.ageYears * 10) / 10, แหล่งอายุ: r.ageSource ? SRC[r.ageSource][2] : "",
      คะแนน: r.score ?? "", เหตุผล: r.reasons.map((x) => x.text).join(" · "), "ราคาประมาณ (บาท)": priceOf(r),
    })), [12, 30, 16, 12, 14, 22, 9, 30, 8, 60, 14]);
  }

  const planNote = !yearOk
    ? `ส่งเข้าแผนได้เฉพาะปี ${props.minYear}–${props.maxYear} — เปลี่ยนปีที่แถบด้านบน`
    : props.planStatus == null
      ? `ปีงบ ${year} ยังไม่มีแผน — ระบบจะสร้างแผนร่างให้ แล้วเพิ่ม ${groups.length || "…"} แถว`
      : props.planStatus === "approved"
        ? `แผนงบ ${year} อนุมัติแล้ว ส่งเพิ่มไม่ได้ — ต้องยื่นคำขอแก้ไขแผนที่หน้าวางแผนงบ`
        : `เพิ่มเข้าแผนงบ ${year} (สถานะ: ${STATUS_TH[props.planStatus]}) — ถ้ามีแถว “เปลี่ยน…” ของหมวดเดียวกันอยู่แล้ว จะบวกยอดเข้าแถวเดิม`;
  const sendBlocked = !props.canSend || !yearOk || props.planStatus === "approved" || chosen.length === 0 || noPrice > 0;
  const sendTitle = !props.canSend ? "ต้องมีสิทธิ์สร้างรายการงบ (budget:create)" : noPrice ? "ยังมีเครื่องที่ไม่มีราคา" : undefined;

  const fcell = (b: Bucket, label: string, color: string, sub: string) => (
    <button type="button" className="nxbr-f" aria-pressed={bucket === b} style={{ ["--c" as string]: color }} onClick={() => { setBucket(b); setCatF("all"); resetPage(); }}>
      <span><i />{label}</span><b>{counts[b]}</b><small>{sub}</small>
    </button>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <div className="nxbr-top">
            <div>
              <h1>วางแผนเปลี่ยนเครื่อง</h1>
              <p>เรียงตามคะแนนความจำเป็น จากอายุเครื่อง ประกัน ค่าซ่อมจริง และสุขภาพดิสก์ · อายุเป็น <b style={{ fontWeight: 500, color: "var(--nx-text)" }}>ค่าประมาณ</b> ทุกแถวบอกว่ามาจากแหล่งไหน กรอกปีที่ซื้อจริงทับได้</p>
            </div>
            <div className="acts">
              <button type="button" className="nxbg-btn" onClick={() => setCfgOpen(true)}><Settings2 aria-hidden /> ตั้งเกณฑ์</button>
            </div>
          </div>

          <div className="nxbr-fs" role="group" aria-label="กรองตามผลประเมิน">
            {fcell("replace", "ควรเปลี่ยน", "var(--nx-crit)", `คะแนน ≥ ${config.cut.replace}`)}
            {fcell("watch", "เฝ้าดู", "var(--nx-warn)", `คะแนน ${config.cut.watch}–${config.cut.replace - 1}`)}
            {fcell("unknown", "ไม่ทราบอายุ", "var(--nx-soft)", "กรอกปีที่ซื้อเพื่อประเมิน")}
            {fcell("plan", `อยู่ในแผนงบ ${year} แล้ว`, "var(--nx-ok)", "ส่งเข้าแผนแล้ว ไม่นับซ้ำ")}
          </div>

          <div className="nxbr-tools">
            <div className="nxbg-chips" role="group" aria-label="กรองตามหมวด">
              <button type="button" className="nxbg-chip" aria-pressed={catF === "all"} onClick={() => { setCatF("all"); resetPage(); }}>ทุกหมวด <b>{inB.length}</b></button>
              {catCounts.map(([code, c]) => (
                <button key={code} type="button" className="nxbg-chip" aria-pressed={catF === code} onClick={() => { setCatF(code); resetPage(); }}>{c.nameTh} <b>{c.n}</b></button>
              ))}
            </div>
            <input className="nxbg-in q" type="search" placeholder="ค้นหารหัส ชื่อเครื่อง แผนก" aria-label="ค้นหา" value={query} onChange={(e) => { setQuery(e.target.value); resetPage(); }} />
            <Select className="nxbg-in" aria-label="สาขา" value={siteF} onChange={(e) => { setSiteF(e.target.value); resetPage(); }}>
              <option value="all">ทุกสาขา</option>
              {props.sites.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </Select>
            <Select className="nxbg-in" aria-label="เรียงตาม" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
              <option value="score">เรียง: คะแนน</option>
              <option value="age">เรียง: อายุ</option>
              <option value="price">เรียง: ราคา</option>
            </Select>
          </div>

          <div className="nxbr-split">
            <section className="nx-card nxbr-list nx-still" aria-label="รายการเครื่อง">
              {shown.length === 0 && <p className="nxbg-empty">ไม่มีเครื่องในกลุ่มนี้</p>}
              {shown.map((r) => {
                const cls = r.score == null ? "na" : r.score >= config.cut.replace ? "hi" : r.score >= config.cut.watch ? "md" : "lo";
                const src = r.ageSource ? SRC[r.ageSource] : null;
                const p = priceOf(r);
                const on = sel.has(r.id);
                return (
                  <div key={r.id} className={`nxbr-row${on ? " sel" : ""}${r.inPlanYear ? " inplan" : ""}`}>
                    <label className="nxbr-ck"><input type="checkbox" checked={on} disabled={r.inPlanYear != null} onChange={(e) => toggle(r.id, e.target.checked)} aria-label={`เลือก ${r.assetId} ${r.name}`} /></label>
                    <div className={`nxbr-sc ${cls}`} style={{ ["--p" as string]: r.score ?? 0 }} role="img" aria-label={`คะแนน ${r.score ?? "ไม่มี"} จาก 100`}><span>{r.score ?? "–"}</span></div>
                    <div className="nxbr-main">
                      <div className="t"><b>{r.name}</b><a href={`/assets/item/${encodeURIComponent(r.assetId)}`}>{r.assetId}</a></div>
                      <div className="m">{r.categoryNameTh}{r.deviceType ? ` · ${r.deviceType}` : ""} · {siteName(r.siteCode)}{r.departmentName ? ` · ${r.departmentName}` : ""}</div>
                      {r.inPlanYear
                        ? <span className="nxbr-plan">อยู่ในแผนงบ {r.inPlanYear} แล้ว · แถว “เปลี่ยน{r.categoryNameTh}”</span>
                        : r.reasons.length > 0 && <ul className="nxbr-why">{r.reasons.map((w) => <li key={w.text} className={w.strong ? "k" : ""}>{w.text}</li>)}</ul>}
                    </div>
                    <div className="nxbr-age">
                      {editY?.id === r.id ? (
                        <>
                          <div className="nxbr-inl">
                            <input className="nxbg-in" inputMode="numeric" placeholder="พ.ศ." autoFocus value={editY.value} aria-label={`ปีที่ซื้อ (พ.ศ.) ของ ${r.assetId}`} aria-invalid={!!editY.error}
                              onChange={(e) => setEditY({ id: r.id, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") saveYear(); if (e.key === "Escape") setEditY(null); }} />
                            <button type="button" className="nxbg-btn" disabled={pending} onClick={saveYear}>บันทึก</button>
                          </div>
                          {editY.error ? <span className="nxbr-need" role="alert">{editY.error}</span> : <span className="nxbr-src">เว้นว่าง = ล้างค่าที่กรอก</span>}
                        </>
                      ) : (
                        <>
                          <button type="button" className="nxbr-edit" disabled={!props.canEditYear} title={props.canEditYear ? "กรอกปีที่ซื้อ" : "ต้องมีสิทธิ์แก้ไขอุปกรณ์"} aria-label={`กรอกปีที่ซื้อของ ${r.assetId}`}
                            onClick={() => setEditY({ id: r.id, value: r.ageSource === "manual" && r.purchaseYear ? String(r.purchaseYear + 543) : "" })}>
                            <b>{r.ageYears == null ? "ไม่ทราบอายุ" : `≈ ${r.ageYears.toFixed(1)} ปี`}</b><Pencil aria-hidden />
                          </button>
                          <span className={`nxbr-src${src?.[1] ? " low" : ""}`} title={src?.[2]}>
                            {r.ageYears == null || r.purchaseYear == null ? "กดเพื่อกรอกปีที่ซื้อ" : `ซื้อ ≈ ${r.purchaseYear + 543} · ${src?.[0]}`}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="nxbr-price">
                      {editP?.id === r.id ? (
                        <div className="nxbr-inl">
                          <input className="nxbg-in" inputMode="numeric" autoFocus value={editP.value} aria-label={`ราคาประมาณของ ${r.assetId}`}
                            onChange={(e) => setEditP({ id: r.id, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") savePrice(); if (e.key === "Escape") setEditP(null); }} />
                          <button type="button" className="nxbg-btn" onClick={savePrice}>ตกลง</button>
                        </div>
                      ) : (
                        <>
                          <button type="button" className="nxbr-edit" aria-label={`แก้ราคาของ ${r.assetId}`} onClick={() => setEditP({ id: r.id, value: p ? String(p) : "" })}>
                            {p ? <b>{baht(p)}</b> : <span className="nxbr-need">ยังไม่ตั้งราคา</span>}<Pencil aria-hidden />
                          </button>
                          <span className="nxbr-src">{priceOv[r.id] != null ? "แก้รายเครื่อง" : p ? "ราคามาตรฐาน" : "ตั้งใน “ตั้งเกณฑ์”"}</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {list.length > PER_PAGE && (
                <div className="nxbg-pager">
                  <span>{curPage * PER_PAGE + 1}–{Math.min(list.length, curPage * PER_PAGE + PER_PAGE)} จาก {list.length} เครื่อง</span>
                  <span>
                    <button type="button" className="nxbg-btn" disabled={curPage === 0} onClick={() => setPageNo(curPage - 1)}>ก่อนหน้า</button>
                    <button type="button" className="nxbg-btn" disabled={curPage >= pages - 1} onClick={() => setPageNo(curPage + 1)}>ถัดไป</button>
                  </span>
                </div>
              )}
              {shown.length > 0 && bucket !== "plan" && (
                <div className="nxbg-pager" style={{ justifyContent: "flex-start" }}>
                  <button type="button" className="nxbg-btn" onClick={() => setSel((s) => { const n = new Set(s); for (const r of shown) if (r.inPlanYear == null) n.add(r.id); return n; })}>
                    เลือกทั้งหน้านี้ ({shown.filter((r) => r.inPlanYear == null).length})
                  </button>
                  {sel.size > 0 && <button type="button" className="nxbg-btn" onClick={() => setSel(new Set())}>ล้างที่เลือก</button>}
                </div>
              )}
            </section>

            <section id="nxbr-cart" className={`nx-card nxbr-cart${cartOpen ? "" : " collapsed"}`} aria-label="ตะกร้าแผนงบ">
              <h2 className="nxbg-head" style={{ margin: 0 }}>ตะกร้าแผนงบ {year} <small>{chosen.length} เครื่อง</small></h2>
              <p className="nx-big">{baht(total)}</p>
              {chosen.length ? (
                <ul className="nxbr-lines">
                  {groups.map(([code, rs]) => {
                    const t = new Map<string, number>();
                    for (const r of rs) { const k = r.deviceType || r.categoryNameTh; t.set(k, (t.get(k) ?? 0) + 1); }
                    return (
                      <li key={code}>
                        <b>เปลี่ยน{rs[0].categoryNameTh} {rs.length} เครื่อง</b><u>{baht(rs.reduce((s, r) => s + priceOf(r), 0))}</u>
                        <small>{[...t].map(([k, v]) => `${k} ${v}`).join(" · ")}</small>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="nxbr-empty">ติ๊กเครื่องทางซ้ายเพื่อเริ่ม — แต่ละหมวดจะรวมเป็น 1 แถวในแผนงบ (CAPEX)</p>}
              {noPrice > 0 && <p className="nxbr-note warn">{noPrice} เครื่องยังไม่มีราคา — ยอดนี้ยังไม่รวม ตั้งราคามาตรฐานหรือแก้รายเครื่องก่อนส่ง</p>}
              <div className="nxbr-form">
                <label>ลงเดือน
                  <Select aria-label="ลงเดือน" className="nxbg-in" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m} {year}</option>)}
                  </Select>
                </label>
                <label>หมวดงบ
                  <Select aria-label="หมวดงบ" className="nxbg-in" value={bcat} onChange={(e) => setBcat(Number(e.target.value))}>
                    {props.budgetCategories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
                  </Select>
                </label>
              </div>
              <p className={`nxbr-note${!yearOk || props.planStatus === "approved" ? " warn" : ""}`}>{planNote}</p>
              <button type="button" className="nxbg-btn solid" disabled={sendBlocked || pending} title={sendTitle} onClick={send}>
                ส่งเข้าแผนงบ {year} <ArrowRight aria-hidden />
              </button>
              <button type="button" className="nxbg-btn" disabled={chosen.length === 0} onClick={exportXlsx}><Download aria-hidden /> รายการเครื่องที่เลือก (Excel)</button>
            </section>
          </div>

          <div className="nxbr-dock">
            <span>ตะกร้า <b>{chosen.length}</b> เครื่อง · <b>{baht(total)}</b></span>
            <button type="button" className="nxbg-btn" aria-expanded={cartOpen} aria-controls="nxbr-cart" onClick={() => setCartOpen((v) => !v)}>{cartOpen ? "ซ่อนตะกร้า" : "ดูตะกร้าและส่ง"}</button>
          </div>

          <p className="nx-note">
            คะแนน = อายุเทียบเกณฑ์ (สูงสุด {config.weights.age}) + หมดประกัน {config.weights.warranty} + ค่าซ่อมจริงสะสมเทียบราคา (สูงสุด {config.weights.repair}) + ดิสก์ไม่ปกติ {config.weights.disk} · อายุที่มาจาก “ประกัน” = วันหมดประกัน − ระยะประกันของหมวด จึงหยาบที่สุด · ค่าซ่อมนับเฉพาะค่าใช้จ่ายจริงตอนปิดใบ ไม่ใช้ค่าประมาณการ
          </p>
        </div>
      </div>

      <ReplacementConfigDialog
        open={cfgOpen}
        onClose={() => setCfgOpen(false)}
        onSaved={() => { setCfgOpen(false); router.refresh(); }}
        canEdit={props.canEditConfig}
        config={config}
        usefulLife={props.usefulLife}
        medians={props.medians}
      />
    </div>
  );
}
