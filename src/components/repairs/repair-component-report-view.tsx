"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { daysBetween, spanLabel } from "@/lib/repair-device-report";
import {
  batteryLife, batteryTone, groupPartsByDevice, matchesPartFocus, samePartFocus, summarizeParts,
  type PartFocus, type PartRow, type PartStatus,
} from "@/lib/repair-component-report";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-repair-report.css";
import "./nx-repair-device-report.css";
import "./nx-repair-component-report.css";

export type ComponentReportMode = "component" | "ups";
export type ComponentReportSource = "manual" | "agent_sync";

const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const STATUS_TONE: Record<PartStatus, string> = { active: "var(--nx-ok)", removed: "var(--nx-muted)", replaced: "var(--nx-warn)", ticket: "var(--nx-info)", cycle: "var(--nx-ok)" };
const ticketHref = (no: string) => `/repairs/${no}`;

/**
 * หน้ารายงานอัพเกรด / เปลี่ยนชิ้นส่วน และแบตเตอรี่ UPS (ธีม nx)
 * แบบที่อนุมัติ: docs/mockups/repair-component-report-nx-minimal-b.html — ผู้ใช้สั่งเพิ่ม: ค่าเริ่มต้นเรียงตามวันที่ + การ์ดเครื่องที่เปลี่ยนมากที่สุด
 * สามรายงาน (อัพเกรดจริง · Agent เพิ่มอัตโนมัติ · แบตเตอรี่ UPS) ใช้หน้าจอเดียวกัน ต่างกันที่ถ้อยคำและการ์ดอายุแบตเตอรี่
 * ตัวเลขทั้งหมดมาจาก lib/repair-component-report.ts ชุดเดียวกับที่ page.tsx ใช้สร้าง PDF — ที่นี่ไม่คำนวณสูตรเอง
 */
export function RepairComponentReportView({ mode, source, rows, warnings, title, periodLabel, rangeLabel, generatedAt, todayDay, rangeQuery, toolbar }: {
  mode: ComponentReportMode;
  source: ComponentReportSource;
  rows: PartRow[];
  /** คำเตือนเครื่องที่เปลี่ยนซ้ำ ≥3 ครั้ง จาก report-insights.ts (แหล่งเดียวกับ PDF) */
  warnings: { assetId: string; text: string }[];
  title: string;
  periodLabel: string; rangeLabel: string; generatedAt: string;
  /** วันนี้ตามปฏิทินไทย "YYYY-MM-DD" จาก server — ใช้คิดอายุแบตเตอรี่ที่เหลือ */
  todayDay: string;
  /** query ของช่วงเวลาที่ต้องคงไว้ตอนสลับรายงาน เช่น "period=year" */
  rangeQuery: string;
  toolbar: ReactNode;
}) {
  const router = useRouter();
  const [focus, setFocus] = useState<PartFocus | null>(null);
  const [byDevice, setByDevice] = useState(false);

  const ups = mode === "ups", agent = !ups && source === "agent_sync";
  const sum = useMemo(() => summarizeParts(rows), [rows]);
  const shown = useMemo(() => rows.filter((r) => matchesPartFocus(r, focus)), [rows, focus]);
  const unit = ups ? "ครั้ง" : "รายการ";
  const top = sum.groups[0];
  const hotCount = sum.devices.filter((d) => d.n >= 3).length;

  function toList() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("nxrp-cp-list")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }
  function pick(next: PartFocus | null) {
    const value = samePartFocus(focus, next) ? null : next;
    setFocus(value);
    if (value) toList();
  }
  const on = (f: PartFocus) => samePartFocus(focus, f);
  const go = (q: string) => router.push(`/repairs/component-report?${q}&${rangeQuery}`);
  const shade = (k: number) => 1 - (k * 0.62) / Math.max(1, sum.groups.length);
  const focusText = !focus ? "" : focus.by === "group" ? sum.groups.find((g) => g.key === focus.key)?.label ?? focus.key
    : focus.by === "asset" ? `${focus.assetId} ${sum.devices.find((d) => d.assetId === focus.assetId)?.device ?? ""}`.trim() : "ระบุราคา";
  const deviceMax = Math.max(1, ...sum.devices.map((d) => d.n));
  const batteries = ups ? [...rows].filter((r) => r.endDay).sort((a, b) => ((a.endDay ?? "") < (b.endDay ?? "") ? -1 : 1)) : [];

  const pill = (r: PartRow) => <span className="nxrp-pill" style={{ "--c": STATUS_TONE[r.status] } as CSSProperties}>{r.statusLabel}</span>;
  const tickets = (r: PartRow) => r.tickets.map((t) => <Link key={t.no} href={ticketHref(t.no)} className="nxrp-id" translate="no">{t.no}</Link>);
  const dash = <span className="nxrp-dash">—</span>;

  // การ์ดจัดอันดับเครื่อง — ฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const rankCard = (two: boolean) => (
    <section className="nx-card nxrp-cp-card">
      <h2>{ups ? "UPS ที่เปลี่ยนแบตเตอรี่มากที่สุด" : "เครื่องที่เปลี่ยนมากที่สุด"}<span>จำนวน · มูลค่า</span></h2>
      <div className={cn("nxrp-dv-rank", two && "two")}>
        {sum.devices.slice(0, 6).map((d) => (
          <button key={d.assetId} type="button" className="nxrp-dv-r" aria-pressed={on({ by: "asset", assetId: d.assetId })} onClick={() => pick({ by: "asset", assetId: d.assetId })}>
            <span className="who"><b>{d.device}</b><span><span className="nxrp-id" translate="no">{d.assetId}</span></span></span>
            <span className="t" aria-hidden="true"><u style={{ "--p": `${(d.n / deviceMax) * 100}%` } as CSSProperties} /></span>
            <em className="n">{d.n} ครั้ง</em>
            <em className="c">{d.cost ? baht(d.cost) : "—"}</em>
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <div className="nxr nxrp">
      <div className="nxr-wrap nx-enter">
        <div className="nxrp-cp-switch">
          <div className="nx-seg" role="group" aria-label="รายงาน">
            <button type="button" aria-pressed={!ups} onClick={() => go("type=component")}>ชิ้นส่วนคอม</button>
            <button type="button" aria-pressed={ups} onClick={() => go("type=ups")}>แบตเตอรี่ UPS</button>
          </div>
          {!ups && (
            <>
              <div className="nx-seg" role="group" aria-label="แหล่งข้อมูล">
                <button type="button" aria-pressed={!agent} onClick={() => go("type=component&source=manual")}>อัพเกรดจริง</button>
                <button type="button" aria-pressed={agent} onClick={() => go("type=component&source=agent_sync")}>Agent เพิ่มอัตโนมัติ</button>
              </div>
              <span>{agent ? "รายการที่ agent สแกนเจอแล้วเพิ่มให้เอง ไม่ใช่การอัพเกรด" : "เฉพาะที่คนกรอกเอง"}</span>
            </>
          )}
        </div>
        {toolbar}

        <header className="nxrp-title">
          <div><h1>{title}</h1></div>
          <p>ข้อมูล ณ {generatedAt}</p>
        </header>

        <section className="nx-card nxrp-cp-hero">
          <div className="nxrp-cp-top">
            <button type="button" className="nxrp-cp-num" aria-label={`${sum.n} ${unit} กดเพื่อดูทั้งหมด`} onClick={() => { setFocus(null); toList(); }}>
              <b>{sum.n}</b>
              <span>{ups ? "ครั้งที่เปลี่ยนแบตเตอรี่" : agent ? "รายการที่ agent เพิ่มให้" : "รายการที่เปลี่ยน / อัพเกรด"}<small>{periodLabel} · {rangeLabel}</small></span>
            </button>
            <div className="nxrp-cp-stats">
              <button type="button" className="nxrp-cp-stat" aria-pressed={on({ by: "priced" })} disabled={!sum.pricedCount} onClick={() => pick({ by: "priced" })}>
                <span className="k">มูลค่ารวม</span>
                <span className="v">{sum.pricedCount ? baht(sum.total) : "—"}</span>
                <span className="s">{sum.pricedCount ? `จาก ${sum.pricedCount} รายการที่ระบุราคา` : "ไม่มีรายการที่ระบุราคา"}</span>
              </button>
              <button type="button" className="nxrp-cp-stat" onClick={() => { setByDevice(true); toList(); }}>
                <span className="k">{ups ? "UPS ที่ได้รับผลกระทบ" : "อุปกรณ์ที่ได้รับผลกระทบ"}</span>
                <span className="v">{sum.devices.length} เครื่อง</span>
                <span className="s">{hotCount ? `เปลี่ยนซ้ำ 3 ครั้งขึ้นไป ${hotCount} เครื่อง` : "ไม่มีเครื่องที่เปลี่ยนซ้ำถี่"}</span>
              </button>
              <button type="button" className="nxrp-cp-stat" aria-pressed={top ? on({ by: "group", key: top.key }) : false} disabled={!top} onClick={() => top && pick({ by: "group", key: top.key })}>
                <span className="k">{ups ? "ยี่ห้อที่เปลี่ยนบ่อยสุด" : "ประเภทที่เปลี่ยนบ่อยสุด"}</span>
                <span className="v">{top ? top.label : "—"}</span>
                <span className="s">{top ? `${top.n} ${unit} · ${Math.round((top.n / sum.n) * 100)}% ของทั้งหมด` : "ไม่มีรายการในช่วงนี้"}</span>
              </button>
            </div>
          </div>
          {sum.groups.length > 0 && (
            <div>
              <div className={cn("nxrp-cp-seg", focus?.by === "group" && "dim")} role="group" aria-label={`สัดส่วนตาม${ups ? "ยี่ห้อแบตเตอรี่" : "ประเภทชิ้นส่วน"}`}>
                {sum.groups.map((g, k) => (
                  <button key={g.key} type="button" aria-pressed={on({ by: "group", key: g.key })} aria-label={`${g.label} ${g.n} ${unit}`} title={`${g.label} · ${g.n} ${unit}`}
                    style={{ "--v": g.n, "--c": "var(--nx-fill-b)", "--o": shade(k) } as CSSProperties} onClick={() => pick({ by: "group", key: g.key })} />
                ))}
              </div>
              <div className="nxrp-cp-legend" style={{ marginTop: 12 }}>
                {sum.groups.map((g, k) => (
                  <button key={g.key} type="button" aria-pressed={on({ by: "group", key: g.key })} style={{ "--c": "var(--nx-fill-b)", "--o": shade(k) } as CSSProperties} onClick={() => pick({ by: "group", key: g.key })}>
                    <i />{g.label} <b>{g.n}</b><em>{g.cost ? baht(g.cost) : "—"}</em>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {warnings.length > 0 && (
          <div className="nxrp-cp-warns">
            {warnings.map((w) => (
              <button key={w.assetId} type="button" className="nxrp-cp-warn" aria-pressed={on({ by: "asset", assetId: w.assetId })} onClick={() => pick({ by: "asset", assetId: w.assetId })}>
                <AlertTriangle aria-hidden="true" /><span>{w.text}</span>
              </button>
            ))}
          </div>
        )}

        {sum.n > 0 && (ups && batteries.length > 0 ? (
          <div className="nxrp-cp-pair">
            <section className="nx-card nxrp-cp-life">
              <header><h2>อายุแบตเตอรี่ที่เหลือของแต่ละเครื่อง</h2><span>เต็มแท่ง = เพิ่งเปลี่ยน · หมดแท่ง = ถึงกำหนดเปลี่ยน</span></header>
              <div className="nxrp-cp-caps">
                {batteries.map((r) => {
                  const life = batteryLife(r.startDay, r.endDay, todayDay);
                  if (!life) return null;
                  return (
                    <button key={r.id} type="button" className={cn("nxrp-cp-cap", batteryTone(life.fraction))} aria-pressed={on({ by: "asset", assetId: r.assetId })}
                      aria-label={`${r.device} เหลือ ${spanLabel(life.leftDays)}`} onClick={() => pick({ by: "asset", assetId: r.assetId })}>
                      <span className="cap" style={{ "--h": `${life.fraction * 100}%` } as CSSProperties}><i /></span>
                      <b>{r.device}</b>
                      <span className="nxrp-id" translate="no">{r.assetId}</span>
                      <em>{life.leftDays > 0 ? `เหลือ ${spanLabel(life.leftDays)}` : "ถึงกำหนดแล้ว"}</em>
                      <span>ครบกำหนด {r.endLabel}</span>
                    </button>
                  );
                })}
              </div>
            </section>
            {rankCard(false)}
          </div>
        ) : rankCard(true))}

        <div className="nxrp-cp-lh nxrp-cp-anchor" id="nxrp-cp-list">
          <h2>{byDevice ? "แยกตามเครื่อง" : "เรียงตามวันที่"} · {focus ? `${shown.length} จาก ${sum.n} ${unit}` : `${sum.n} ${unit}`}</h2>
          <div className="nxrp-bh-r">
            {focus && <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${focusText} ออก`} onClick={() => setFocus(null)}>{focusText}<X aria-hidden="true" /></button>}
            <div className="nx-seg" role="group" aria-label="การจัดรายการ">
              <button type="button" aria-pressed={!byDevice} onClick={() => setByDevice(false)}>เรียงตามวันที่</button>
              <button type="button" aria-pressed={byDevice} onClick={() => setByDevice(true)}>แยกตามเครื่อง</button>
            </div>
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="nxrp-none">
            <b>{sum.n ? "ไม่มีรายการในกลุ่มที่เลือก" : ups ? "ไม่มีการเปลี่ยนแบตเตอรี่ UPS ในช่วงนี้" : "ไม่มีการเปลี่ยน/อัพเกรดชิ้นส่วนในช่วงนี้"}</b>
            {sum.n ? "กดป้ายตัวกรองด้านบนเพื่อเอาออก" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้"}
          </div>
        ) : byDevice ? (
          <div className="nxrp-cp-devs">
            {groupPartsByDevice(shown).map((d) => (
              <article key={d.assetId} className="nxrp-cp-dev">
                <header>
                  <h3>{d.device}<Link href={`/assets/item/${d.assetId}`} className="nxrp-id" translate="no">{d.assetId}</Link></h3>
                  <p>{d.rows.length} {unit}<b>{d.cost ? baht(d.cost) : "—"}</b></p>
                </header>
                {d.rows.filter((r) => r.replacedBy).map((r) => {
                  const used = r.endDay ? daysBetween(r.startDay, r.endDay) : -1;
                  return (
                    <p key={`s${r.id}`} className="nxrp-cp-swap">
                      {r.groupLabel} <s>{r.name}</s> <ArrowRight aria-hidden="true" /> <b>{r.replacedBy?.name}</b>
                      <span>เปลี่ยนเมื่อ {r.replacedBy?.dateLabel}{used > 0 ? ` · ชิ้นเดิมใช้มา ${spanLabel(used)}` : ""}</span>
                    </p>
                  );
                })}
                <ul className="nxrp-cp-parts">
                  {d.rows.map((r) => (
                    <li key={r.id} className={cn("nxrp-cp-part", (r.status === "replaced" || r.status === "removed") && "old")}>
                      <div className="ty"><span className="nxr-tag">{r.tag}</span>{pill(r)}</div>
                      <div className="nm">
                        <span className="k">{ups ? "แบตเตอรี่" : "ชิ้นส่วน"}</span>
                        <span className="v b">{r.name}</span>
                        {r.serialNo && <small>S/N <span className="nxrp-id" translate="no">{r.serialNo}</span></small>}
                      </div>
                      <div className="vend">
                        <span className="k">ร้าน{ups ? " / ผู้ดำเนินการ" : ""}</span>
                        <span className="v">{r.vendor ?? dash}</span>
                        {r.performer && <small>โดย {r.performer}</small>}
                      </div>
                      <div>
                        <span className="k">{ups ? "เปลี่ยนเมื่อ" : "ติดตั้ง"}</span>
                        <span className="v num">{r.startLabel}</span>
                        {!ups && r.endLabel && <small>ถอด {r.endLabel}</small>}
                      </div>
                      <div><span className="k">ราคา</span><span className={cn("v num", (r.price ?? 0) > 0 && "b")}>{(r.price ?? 0) > 0 ? baht(r.price ?? 0) : dash}</span></div>
                      <div>
                        <span className="k">{ups ? "ครบกำหนดถัดไป" : "ใบเคลม"}</span>
                        <span className="v num">{ups ? r.endLabel ?? dash : r.tickets.length ? tickets(r) : dash}</span>
                        {ups && r.tickets.length > 0 && <small>ใบซ่อม {tickets(r)}</small>}
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <section className="nxrp-box nx-still">
            <table className={cn("nxrp-list cp", ups && "ups")}>
              <thead>
                <tr>
                  <th className="w-no">รหัสอุปกรณ์</th><th>{ups ? "แบตเตอรี่" : "ชิ้นส่วน"}</th><th className="w-a">{ups ? "UPS" : "อุปกรณ์"}</th>
                  <th className="w-v">ร้าน{ups ? " / ผู้ดำเนินการ" : ""}</th><th className="w-d">{ups ? "เปลี่ยน – ครบกำหนด" : "ติดตั้ง – ถอด"}</th>
                  <th className="w-c r">ราคา</th><th className="w-s">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {[...shown].sort((a, b) => b.sortMs - a.sortMs || a.id - b.id).map((r) => (
                  <tr key={r.id} className={cn("row", (r.status === "replaced" || r.status === "removed") && "off")}>
                    <td className="c-no"><Link href={`/assets/item/${r.assetId}`} className="nxrp-id" translate="no">{r.assetId}</Link></td>
                    <td className="c-m">
                      <span className="nxr-tag">{r.tag}</span>
                      <b title={r.name}>{r.name}</b>
                      {r.serialNo && <small>S/N <span className="nxrp-id" translate="no">{r.serialNo}</span></small>}
                    </td>
                    <td className="c-a"><b>{r.device}</b></td>
                    <td className="c-v"><span className="k">ร้าน</span>{r.vendor ?? dash}{r.performer && <small>โดย {r.performer}</small>}</td>
                    <td className="c-d">
                      <span className="k">{ups ? "เปลี่ยน / ครบกำหนด" : "ติดตั้ง / ถอด"}</span>
                      <span>{r.startLabel}</span>
                      <span className="to">{ups ? (r.endLabel ? `ครบกำหนด ${r.endLabel}` : "ไม่ระบุวันครบกำหนด") : r.endLabel ? `ถอด ${r.endLabel}` : "ยังใช้งานอยู่"}</span>
                    </td>
                    <td className="c-c r">{(r.price ?? 0) > 0 ? baht(r.price ?? 0) : dash}</td>
                    <td className="c-s">
                      {pill(r)}
                      {r.tickets.length > 0 && <small>{r.tickets[0].kind === "claim" ? "ใบเคลม" : "ใบซ่อม"} {tickets(r)}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
