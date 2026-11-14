"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { KeyRound, MoreHorizontal, Plus, Search, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NX_DIALOG } from "@/components/design/design-actions";
import { SoftwareFormDialog, type SoftwareFormInit } from "@/app/(main)/software/software-form-dialog";
import { LicenseKeysDialog, type KeyLite } from "@/app/(main)/software/license-keys-dialog";
import { useCancelSoftware, useDeleteSoftware } from "@/app/(main)/software/software-row-actions";
import type { SeatConsumer } from "@/lib/software/seat-source";
import {
  entitledSeats, licenseVerdict, matchesLicenseFilter, shortThaiDate, summarizeLicenses, termBar, termElapsedPct, termWindow, usedSeats,
  type LicenseCore, type LicenseFilter, type LicenseVerdictKind,
} from "@/lib/software/license-view.pure";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-software.css";
import { usePolicy } from "@/components/policy-provider";

/** ใบสิทธิ์ 1 ใบ — ประกอบฝั่ง server ที่ software/page.tsx (แผนย่อยรวมเข้าใบแม่แล้ว วันที่จัดรูปแล้ว) */
export type LicenseCard = LicenseCore & {
  name: string;
  /** ป้ายในตัวเลือก "แผนแม่" ของฟอร์ม (ชื่อ + รุ่น) */
  optionLabel: string;
  logoUrl: string | null;
  publisher: string | null;
  licenseType: string | null;
  cycleLabel: string | null;
  vendor: string | null;
  startLabel: string | null;
  endLabel: string | null;
  /** ราคาที่จ่ายครั้งเดียว (ซื้อขาด) */
  oneTime: number | null;
  /** ฐานที่ใช้นับที่นั่ง เช่น "เครื่องที่ติดตั้ง EDR" · null = ไม่ได้ผูกแหล่งนับ */
  basis: string | null;
  keys: KeyLite[];
  /** มีคีย์แบบเก่าที่เก็บในตัวลิขสิทธิ์ (ไม่อยู่ในคลังคีย์) */
  hasLegacyKey: boolean;
  /** รายชื่อผู้ใช้ที่นั่ง แยกตามแผน — เฉพาะแผนที่ผูกแหล่งนับ */
  seatLists: { plan: string; consumers: SeatConsumer[] }[];
  form: SoftwareFormInit;
  hasChildren: boolean;
  /** แพ็กเสริมที่ยังมีผล (ทุกแผนของใบ) */
  addons: { name: string; tag: string | null }[];
};

type Computer = { id: number; assetId: string; deviceName: string | null };

const money = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
const vars = (v: Record<string, string>) => v as CSSProperties;
/** คลาสของจุด/แถบ ตามลำดับแผนของใบ — สีจริงอยู่ที่ .nxsw-hue ใน nx-software.css (ใช้เฉพาะใบที่มีมากกว่า 1 แผน) */
const PLAN_CLASS = ["", "b", "c"];
const planClass = (i: number) => PLAN_CLASS[Math.min(i, PLAN_CLASS.length - 1)];
const TONE: Record<LicenseVerdictKind, string> = {
  ok: "var(--nx-ok)", expiring: "var(--nx-warn)", over: "var(--nx-crit)", expired: "var(--nx-crit)", cancelled: "var(--nx-muted)",
};
/** สีของส่วนอายุที่เหลือ — เป็นกลางจนกว่าจะเข้าเขตเตือน (สีสดใช้บอกสถานะเท่านั้น) */
function termTone(days: number | null, LICENSE_EXPIRING_DAYS: number): string | null {
  if (days == null) return null;
  if (days <= 30) return "var(--nx-crit)";
  if (days <= LICENSE_EXPIRING_DAYS) return "var(--nx-warn)";
  return null;
}
function daysText(days: number | null, cancelled: boolean): string {
  if (cancelled) return "ยกเลิกแล้ว";
  if (days == null) return "ไม่มีวันหมดอายุ";
  return days < 0 ? `หมดอายุแล้ว ${-days} วัน` : `เหลือ ${days} วัน`;
}

const FILTERS: { key: LicenseFilter; label: string; tone: string; hint?: string }[] = [
  { key: "all", label: "ทั้งหมด", tone: "var(--nx-muted)" },
  { key: "over", label: "ใช้เกินสิทธิ์", tone: "var(--nx-crit)" },
  { key: "expired", label: "หมดอายุแล้ว", tone: "var(--nx-crit)" },
  { key: "expiring", label: "ใกล้หมดอายุ", tone: "var(--nx-warn)", hint: "เหลือไม่เกิน {n} วัน" },
  { key: "cancelled", label: "ยกเลิกแล้ว", tone: "var(--nx-muted)" },
];

/** ทะเบียนลิขสิทธิ์ซอฟต์แวร์ `/software` — แบบ: docs/mockups/software-nx-minimal-b.html */
export function SoftwareNxView({ cards, todayISO, departments, computers, licenseTypes }: {
  cards: LicenseCard[];
  /** "วันนี้" ตามเวลาไทย คิดฝั่ง server (ห้ามใช้เวลาของเบราว์เซอร์ตอน render) */
  todayISO: string;
  departments: { id: number; name: string }[];
  computers: Computer[];
  licenseTypes: string[];
}) {
  const LICENSE_EXPIRING_DAYS = usePolicy().alertWindows.license;
  const router = useRouter();
  const [filter, setFilter] = useState<LicenseFilter>("all");
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<LicenseCard | null>(null);
  const [keysFor, setKeysFor] = useState<LicenseCard | null>(null);
  const [drill, setDrill] = useState<LicenseCard | null>(null);
  const del = useDeleteSoftware();
  const cancel = useCancelSoftware();

  const summary = useMemo(() => summarizeLicenses(cards), [cards]);
  const win = useMemo(() => termWindow(cards, todayISO), [cards, todayISO]);
  const termRows = useMemo(() => cards.filter((c) => c.startISO || c.endISO), [cards]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((c) => matchesLicenseFilter(c, filter))
      .filter((c) => !q || [c.name, c.publisher, c.licenseType].some((v) => v?.toLowerCase().includes(q)));
  }, [cards, filter, search]);

  // ตัวเลือก "แผนแม่" ของฟอร์ม — ใบที่มีแผนย่อยอยู่แล้วเลือกแม่ไม่ได้ และไม่เป็นตัวเลือกให้ใบอื่น (กันลึกเกิน 1 ชั้น
  // — ดู validateParentLicense ใน lib/actions/software.ts) เพิ่มแผนใต้ใบที่มีแผนย่อยแล้วทำที่หน้ารายละเอียดของใบนั้น
  const parentOptionsFor = (self?: LicenseCard) =>
    self?.hasChildren ? [] : cards.filter((c) => c.id !== self?.id && !c.hasChildren).map((c) => ({ id: c.id, label: c.optionLabel }));

  const bad = summary.over + summary.expired;
  const heroTone = bad ? " low" : summary.expiring ? " watch" : "";

  return (
    <div className="nxr nxrp nxsw">
      {del.dialog}
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>ลิขสิทธิ์ซอฟต์แวร์</h1>
            <p>สิทธิ์ที่ซื้อ เทียบกับที่ใช้จริง และอายุของสิทธิ์</p>
          </div>
          <div>
            <button type="button" className="nxr-btn pri" onClick={() => setAddOpen(true)}><Plus aria-hidden="true" />เพิ่มลิขสิทธิ์</button>
          </div>
        </header>

        <div className="nxsw-top">
          <section className="nx-hero" aria-label="สรุปสถานะสิทธิ์">
            <p className="nx-k">ลิขสิทธิ์ที่อยู่ในสิทธิ์</p>
            <p className={`nx-num${heroTone}`}><b>{summary.inRights}</b><span>จาก {summary.active} รายการ</span></p>
            <p className="nx-sub">
              {summary.over > 0 && <span style={{ color: "var(--nx-crit)" }}>ใช้เกินสิทธิ์ {summary.over}</span>}
              {summary.expired > 0 && <span style={{ color: "var(--nx-crit)" }}>หมดอายุแล้ว {summary.expired}</span>}
              {summary.expiring > 0 && <span style={{ color: "var(--nx-warn)" }}>ใกล้หมดอายุ {summary.expiring}</span>}
              {bad + summary.expiring === 0 && <span>{summary.active === 0 ? "ยังไม่มีลิขสิทธิ์ที่ใช้งานอยู่" : "ไม่มีรายการเกินสิทธิ์หรือหมดอายุ"}</span>}
              {summary.expiring === 0 && summary.nextRenewalDays != null && <span>ต่ออายุครั้งถัดไปอีก <b>{summary.nextRenewalDays}</b> วัน</span>}
            </p>
          </section>

          <section className="nx-card nxsw-terms">
            <div className="nxsw-th">
              <h2>อายุสิทธิ์</h2>
              <span>วันเริ่มสิทธิ์ถึงวันหมดอายุ · ส่วนสว่างคือเวลาที่เหลือ</span>
            </div>
            <div className="nxsw-gantt">
              {termRows.length === 0 ? (
                <p className="nxsw-empty">ยังไม่มีลิขสิทธิ์ที่ระบุวันเริ่มหรือวันหมดอายุ</p>
              ) : (
                <>
                  <div className="nxsw-ticks" aria-hidden="true">
                    {win.ticks.map((t) => <i key={t.label} style={{ left: `${t.pct}%` }}><span>{t.label}</span></i>)}
                    <i className="now" style={{ left: `${win.todayPct}%` }}><span>วันนี้</span></i>
                  </div>
                  {termRows.map((c) => {
                    const bar = termBar(c, win, todayISO);
                    const tone = c.cancelled ? "rgb(var(--nx-w) / 0.3)" : termTone(c.daysToExpiry, LICENSE_EXPIRING_DAYS);
                    return (
                      <Link key={c.id} href={`/software/${c.id}`} className="nxsw-term" aria-label={`${c.name} ${c.endLabel ? `หมดอายุ ${c.endLabel}` : "ไม่มีวันหมดอายุ"}`}>
                        <span className="nm"><span>{c.name}</span><small>{daysText(c.daysToExpiry, c.cancelled)}</small></span>
                        <span className="tr">
                          <span className={`bar${bar.expired ? " exp" : bar.open ? " inf" : ""}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }}>
                            {bar.remainPct > 0 && <i style={vars({ width: `${bar.remainPct}%`, ...(tone ? { "--c": tone } : {}) })} />}
                          </span>
                          {c.endISO && <span className="end" style={{ left: `${bar.left + bar.width}%` }}>{shortThaiDate(c.endISO)}</span>}
                        </span>
                      </Link>
                    );
                  })}
                </>
              )}
            </div>
            <div className="nxsw-tot">
              <div><small>ค่าลิขสิทธิ์ที่ต้องต่อทุกปี</small><b>{money(summary.yearlyTotal)}</b></div>
              <div><small>ที่นั่งที่ใช้อยู่</small><b>{summary.used}<span>จากสิทธิ์ {summary.entitled}</span></b></div>
              <div><small>สิทธิ์ที่ซื้อแล้วยังว่าง</small><b>{summary.free}<span>ที่นั่ง · {money(summary.freeCostYear)} ต่อปี</span></b></div>
            </div>
          </section>
        </div>

        <div className="nxsw-bar">
          <div className="nx-card nxsw-strip" role="group" aria-label="กรองรายการ">
            {FILTERS.map((f) => {
              const n = cards.filter((c) => matchesLicenseFilter(c, f.key)).length;
              return (
                <button key={f.key} type="button" title={f.hint?.replace("{n}", String(LICENSE_EXPIRING_DAYS))} aria-pressed={filter === f.key} onClick={() => setFilter(filter === f.key && f.key !== "all" ? "all" : f.key)}>
                  <b>{n}</b>
                  <span style={vars({ "--c": n > 0 || f.key === "all" ? f.tone : "var(--nx-muted)" })}>{f.label}</span>
                </button>
              );
            })}
          </div>
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ ผู้ผลิต หรือประเภท" aria-label="ค้นหาลิขสิทธิ์" />
          </label>
        </div>

        <div className="nxsw-list">
          {shown.length === 0 ? (
            <p className="nx-card nxsw-empty">
              {cards.length === 0 ? "ยังไม่มีลิขสิทธิ์ในทะเบียน กด “เพิ่มลิขสิทธิ์” เพื่อบันทึกใบแรก" : search.trim() ? "ไม่พบลิขสิทธิ์ที่ตรงกับคำค้น" : "ไม่มีรายการในกลุ่มนี้"}
            </p>
          ) : shown.map((c) => {
            const v = licenseVerdict(c);
            const used = usedSeats(c);
            const entitled = entitledSeats(c);
            const elapsed = termElapsedPct(c, todayISO);
            const tone = termTone(c.daysToExpiry, LICENSE_EXPIRING_DAYS);
            const expired = c.daysToExpiry != null && c.daysToExpiry < 0;
            const keyFree = c.keys.filter((k) => k.status === "available").length;
            return (
              <article
                key={c.id}
                className={`nx-card nxsw-lic${c.cancelled ? " off" : ""}${c.plans.length > 1 ? " nxsw-hue" : ""}`}
                // กดที่ว่างของใบ = เปิดรายละเอียด (ปุ่ม "รายละเอียด" คือทางเข้าของคีย์บอร์ด) · เมนูถูก portal ออกไปแต่ event ของ React ยังไหลขึ้นมา จึงต้องกัน role=menu ด้วย
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("button,a,input,[role=menu],[role=menuitem],[role=dialog]")) return;
                  if (window.getSelection()?.toString()) return;
                  router.push(`/software/${c.id}`);
                }}
              >
                <div className="nxsw-stub">
                  <div className="nxsw-id">
                    <span className="nxsw-logo" aria-hidden="true">
                      {c.logoUrl
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={c.logoUrl} alt="" />
                        : c.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <h3>{c.name}</h3>
                      <p>{[c.publisher, c.licenseType, c.cycleLabel].filter(Boolean).join(" · ") || "ไม่ได้ระบุผู้ผลิต"}</p>
                    </div>
                  </div>
                  <span className="nxsw-verdict" style={vars({ "--c": TONE[v.kind] })}>{v.label}</span>
                </div>

                <div className="nxsw-body">
                  <div>
                    <p className="nxsw-h">
                      <span>สิทธิ์ที่ซื้อเทียบกับที่ใช้</span>
                      <span><b>{used}</b>{entitled != null ? ` จาก ${entitled} ที่นั่ง` : " ที่นั่ง"}</span>
                    </p>
                    {c.plans.map((p, pi) => {
                      const dot = c.plans.length > 1 ? <i className={`dot ${planClass(pi)}`.trim()} aria-hidden="true" /> : null;
                      if (p.total == null) {
                        return (
                          <div key={p.id} className="nxsw-plan">
                            <span className="pn">{dot}{p.name}</span>
                            <span />
                            <span className="pv">{p.used}<small>ไม่ได้ระบุจำนวนสิทธิ์</small></span>
                          </div>
                        );
                      }
                      const max = Math.max(p.used, p.total, 1) * 1.04;
                      const over = p.used > p.total;
                      // ส่วนที่แพ็กเสริมเพิ่มเป็นลายขีด + ขีดบางแบ่ง (แบบเดียวกับหน้าใบสิทธิ์)
                      const split = p.baseTotal != null && p.baseTotal < p.total ? p.baseTotal : null;
                      return (
                        <div key={p.id} className="nxsw-plan">
                          <span className="pn">{dot}{p.name}</span>
                          <span className="nxsw-meter" role="img" aria-label={`ใช้ ${p.used} จากสิทธิ์ ${p.total}${split != null ? ` (แพ็กหลัก ${split} แพ็กเสริม ${p.total - split})` : ""}`}>
                            {split != null && <b className="ad" style={{ left: `${(split / max) * 100}%`, width: `${((p.total - split) / max) * 100}%` }} />}
                            <i className={planClass(pi) || undefined} style={{ width: `${(Math.min(p.used, p.total) / max) * 100}%` }} />
                            {split != null && <u className="cut" style={{ left: `${(split / max) * 100}%` }} />}
                            {over && <i className="over" style={{ left: `${(p.total / max) * 100}%`, width: `${((p.used - p.total) / max) * 100}%` }} />}
                            <u style={{ left: `${(p.total / max) * 100}%` }} />
                          </span>
                          <span className="pv">
                            {p.used} / {p.total}
                            {over ? <small className="over">เกิน {p.used - p.total}</small> : <small>ว่าง {p.total - p.used}</small>}
                          </span>
                        </div>
                      );
                    })}
                    {c.addons.length > 0 && (
                      <p className="nxsw-adsum">
                        {c.plans.length === 1 && c.plans[0].baseTotal != null && `แพ็กหลัก ${c.plans[0].baseTotal} + `}
                        <b>แพ็กเสริม {c.addons.length} รายการ</b>: {c.addons.map((a) => a.name).join(" · ")}
                      </p>
                    )}
                    {c.seatLists.length > 0 && (
                      <button type="button" className="nxsw-who" onClick={() => setDrill(c)}><Users className="nxsw-ic" aria-hidden="true" />ดูรายชื่อผู้ใช้ที่นั่ง</button>
                    )}
                  </div>

                  <div className="nxsw-life">
                    <p className="nxsw-h"><span>อายุสิทธิ์</span></p>
                    {c.endISO == null ? (
                      <>
                        <div className="nxsw-span none" />
                        <div className="dates"><span>{c.startLabel ?? "—"}</span><span>ไม่มีวันหมดอายุ</span></div>
                        <p className="left">{c.cycleLabel ?? "ไม่มีวันหมดอายุ"}{c.oneTime != null && <small>{money(c.oneTime)}</small>}</p>
                      </>
                    ) : (
                      <>
                        <div className={`nxsw-span${expired ? " exp" : ""}`} role="img" aria-label={elapsed != null ? `อายุสิทธิ์ผ่านไป ${Math.round(elapsed)}%` : `หมดอายุ ${c.endLabel}`}>
                          {!expired && elapsed != null && (
                            <>
                              <i style={vars({ left: `${elapsed}%`, ...(tone && !c.cancelled ? { "--c": tone } : {}) })} />
                              <u style={{ left: `${elapsed}%` }} />
                            </>
                          )}
                        </div>
                        <div className="dates"><span>{c.startLabel ?? "—"}</span><span>{c.endLabel}</span></div>
                        <p className="left" style={tone && !c.cancelled ? { color: tone } : undefined}>
                          {daysText(c.daysToExpiry, false)}
                          {c.yearly != null && <small>{money(c.yearly)} ต่อปี</small>}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="nxsw-foot">
                    <div className="nxsw-kv">
                      <small>คีย์ลิขสิทธิ์</small>
                      {c.keys.length > 0 ? (
                        <span className="key"><KeyRound className="nxsw-ic" aria-hidden="true" />{c.keys[0].masked}{c.keys.length > 1 && ` · ${c.keys.length} คีย์ ว่าง ${keyFree}`}</span>
                      ) : (
                        <span>{c.hasLegacyKey ? "บันทึกไว้แล้ว" : "ยังไม่ได้บันทึก"}</span>
                      )}
                    </div>
                    {c.basis && <div className="nxsw-kv"><small>นับที่นั่งจาก</small><span>{c.basis}</span></div>}
                    <div className="nxsw-kv"><small>ผู้ขาย</small><span>{c.vendor ?? "—"}</span></div>
                    <div className="nxsw-do">
                      <Link href={`/software/${c.id}`} className="nxr-btn">รายละเอียด</Link>
                      <DropdownMenu>
                        <DropdownMenuTrigger className="nxsw-more" aria-label={`การจัดการอื่นของ ${c.name}`}><MoreHorizontal className="nxsw-ic" aria-hidden="true" /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => setKeysFor(c)}>จัดการคีย์ลิขสิทธิ์</DropdownMenuItem>
                          <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => setEditing(c)}>แก้ไขข้อมูล</DropdownMenuItem>
                          <DropdownMenuItem className="min-h-11 text-sm" disabled={cancel.pending} onSelect={() => cancel.toggle(c.id, c.cancelled)}>
                            {c.cancelled ? "เปิดใช้งานอีกครั้ง" : "ยกเลิกการใช้งาน"}
                          </DropdownMenuItem>
                          <DropdownMenuItem className="min-h-11 text-sm text-destructive focus:text-destructive" disabled={del.pending} onSelect={() => void del.remove(c.id, c.name)}>
                            ลบ (ย้ายไปถังขยะ)
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* หน้าต่างเดิมของโมดูล — เปิดจากปุ่ม/เมนูของหน้านี้ (key ให้ค่าตั้งต้นของฟอร์มเริ่มใหม่ทุกครั้งที่เปลี่ยนใบ) */}
      <SoftwareFormDialog open={addOpen} onOpenChange={setAddOpen} departments={departments} licenseTypes={licenseTypes} parentOptions={parentOptionsFor()} computers={computers} />
      {editing && (
        <SoftwareFormDialog key={`e${editing.id}`} open onOpenChange={(o) => { if (!o) setEditing(null); }} init={editing.form}
          departments={departments} licenseTypes={licenseTypes} parentOptions={parentOptionsFor(editing)} computers={computers} />
      )}
      {keysFor && (
        <LicenseKeysDialog key={`k${keysFor.id}`} open onOpenChange={(o) => { if (!o) setKeysFor(null); }}
          licenseId={keysFor.id} softwareName={keysFor.name}
          // หลังเพิ่ม/ผูกคีย์ หน้า refresh แล้วได้รายการคีย์ชุดใหม่ — อ่านจากข้อมูลล่าสุดของใบเดียวกัน ไม่ใช่สำเนาตอนกดเปิด
          keys={cards.find((c) => c.id === keysFor.id)?.keys ?? keysFor.keys} computers={computers} />
      )}

      <Dialog open={!!drill} onOpenChange={(o) => { if (!o) setDrill(null); }}>
        <DialogContent className={`${NX_DIALOG} max-h-[80dvh] max-w-md overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle>ผู้ใช้ที่นั่งของ {drill?.name}</DialogTitle>
            <DialogDescription>
              {drill ? `ใช้ ${usedSeats(drill)}${entitledSeats(drill) != null ? ` จากสิทธิ์ ${entitledSeats(drill)}` : ""} ที่นั่ง${drill.basis ? ` · นับจาก${drill.basis}` : ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          {drill?.seatLists.map((g) => (
            <div key={g.plan} className="space-y-1">
              {drill.seatLists.length > 1 && <p className="text-sm font-medium text-foreground">{g.plan} · {g.consumers.length} ที่นั่ง</p>}
              {g.consumers.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">ยังไม่มีใครใช้ที่นั่งนี้</p>
              ) : g.consumers.map((s, i) => (
                <div key={i} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2 text-sm">
                  <span className="min-w-0 break-words text-foreground">{s.label}</span>
                  {s.sub && <span className="shrink-0 text-xs text-muted-foreground">{s.sub}</span>}
                </div>
              ))}
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </div>
  );
}
