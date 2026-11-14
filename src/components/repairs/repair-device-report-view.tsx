"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { REPORT_OUTCOME_SHORT } from "@/lib/repair-report";
import {
  DEVICE_FOCUS_LABEL, daysBetween, matchesDeviceFocus, rankDevices, repairDays, spanLabel, summarizeDevice,
  type DeviceFocus, type DeviceListItem, type DeviceTicket,
} from "@/lib/repair-device-report";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-repair-report.css";
import "./nx-repair-device-report.css";

export type ReportDevice = { assetId: string; name: string; category: string; department: string | null; user: string | null };

const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
const STATUS_TONE: Record<string, string> = { open: "var(--nx-info)", in_progress: "var(--nx-warn)", waiting_parts: "var(--nx-warn)", returned: "var(--nx-ok)", completed: "var(--nx-ok)" };
const tone = (status: string) => STATUS_TONE[status] ?? "var(--nx-muted)";

/**
 * หน้ารายงานประวัติซ่อมรายเครื่อง (ธีม nx) — แบบที่อนุมัติ: docs/mockups/repair-device-report-nx-minimal-b.html
 * ยังไม่เลือกเครื่อง (หรือกำลังพิมพ์คำค้น) = จัดอันดับเครื่องที่ซ่อมบ่อย · เลือกแล้ว = แฟ้มเครื่อง + เส้นเวลาการซ่อม
 * ตัวเลขทั้งหมดมาจาก lib/repair-device-report.ts ชุดเดียวกับที่ page.tsx ใช้สร้าง PDF — ที่นี่ไม่คำนวณสูตรเอง
 * วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว (ticket.startLabel / endLabel)
 */
export function RepairDeviceReportView({ devices, device, tickets, repeatWarning, generatedAt, pdfActions }: {
  /** เครื่องทั้งหมดที่มีใบซ่อมหรือใบช่างเข้าหน้างาน (ไม่นับใบที่ยกเลิก/ลบ) — ใช้ทั้งหน้าเลือกเครื่องและตอนค้นหาเปลี่ยนเครื่อง */
  devices: DeviceListItem[];
  device: ReportDevice | null;
  /** เรียงจากครั้งแรกไปล่าสุด (seq 1 → n) */
  tickets: DeviceTicket[];
  /** ข้อความเตือนซ่อมซ้ำจาก report-insights.ts (แหล่งเดียวกับ PDF) — null = ยังไม่ถึงเกณฑ์ */
  repeatWarning: string | null;
  generatedAt: string;
  /** ปุ่ม PDF — มีเฉพาะเมื่อเลือกเครื่องแล้ว */
  pdfActions: ReactNode;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState<DeviceFocus | null>(null);
  const [newestFirst, setNewestFirst] = useState(true);
  const [hit, setHit] = useState<number | null>(null);

  const ranked = useMemo(() => rankDevices(devices, q), [devices, q]);
  const sum = useMemo(() => summarizeDevice(tickets), [tickets]);
  const picking = !device || q.trim() !== "";

  function choose(id: number) { setQ(""); setFocus(null); router.push(`/repairs/device-report?assetId=${id}`); }
  function jump(seq: number) {
    setFocus(null);
    setHit(seq);
    window.setTimeout(() => setHit((cur) => (cur === seq ? null : cur)), 1800);
    // รอให้ตัวกรองถูกเอาออกก่อน (ครั้งที่จะไปอาจถูกกรองซ่อนอยู่) แล้วค่อยเลื่อน
    requestAnimationFrame(() => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(`nxrp-ev-${seq}`)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    });
  }

  const search = (
    <label className="nxr-search nxrp-dv-find">
      <Search aria-hidden="true" />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเครื่อง: รหัส ชื่อ S/N หรือผู้ใช้" aria-label="ค้นหาเครื่องที่มีประวัติซ่อม" />
    </label>
  );

  if (picking) {
    const max = Math.max(1, ...ranked.map((d) => d.repairs));
    return (
      <div className="nxr nxrp">
        <div className="nxr-wrap nx-enter">
          <div className="nxrp-bar">{search}</div>
          <div className="nxrp-dv-pick">
            <h1>รายงานประวัติซ่อมรายเครื่อง</h1>
            <p>เลือกเครื่องเพื่อเปิดแฟ้มประวัติการซ่อม · เรียงจากเครื่องที่ซ่อมบ่อยที่สุด</p>
            <section className="nxrp-box nx-still">
              <div className="nxrp-bh"><h2>เครื่องที่มีประวัติซ่อม · {ranked.length} เครื่อง</h2><span>แถบ = จำนวนครั้งที่ซ่อม · ขวาสุด = ค่าซ่อมรวม</span></div>
              {ranked.length ? (
                <div className="nxrp-dv-rank">
                  {ranked.map((d, i) => (
                    <button key={d.id} type="button" className={cn("nxrp-dv-r", d.repairs >= 3 && "hot")} onClick={() => choose(d.id)}>
                      <i>{i + 1}</i>
                      <span className="who">
                        <b>{d.label}</b>
                        <span><span className="nxrp-id" translate="no">{d.assetId}</span> · {d.category}{d.user ? ` · ${d.user}` : ""}</span>
                      </span>
                      <span className="t" aria-hidden="true"><u style={{ "--p": `${(d.repairs / max) * 100}%` } as CSSProperties} /></span>
                      <em className="n">{d.repairs} ครั้ง</em>
                      <em className="c">{d.cost ? baht(d.cost) : "—"}</em>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="nxrp-none">
                  <b>{devices.length ? "ไม่พบเครื่องที่ตรงกับคำค้น" : "ยังไม่มีเครื่องที่มีประวัติซ่อม"}</b>
                  {devices.length ? "ลองค้นด้วยรหัสอุปกรณ์หรือชื่อผู้ใช้" : "เปิดใบซ่อมหรือใบช่างเข้าหน้างาน แล้วเครื่องจะมาอยู่ที่นี่"}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  const shown = tickets.filter((t) => matchesDeviceFocus(t, focus));
  const ordered = newestFirst ? [...shown].reverse() : shown;
  const costed = tickets.filter((t) => (t.cost ?? 0) > 0);
  const shade = (k: number) => 1 - (k * 0.6) / Math.max(1, costed.length);
  // แถวสรุปในแฟ้มเครื่อง — ฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const fact = (label: string, value: ReactNode, target?: DeviceFocus | false) =>
    target ? (
      <button key={label} type="button" className="nxrp-dv-fact" aria-pressed={focus === target} onClick={() => setFocus(focus === target ? null : target)}><span>{label}</span><b>{value}</b></button>
    ) : (
      <div key={label} className="nxrp-dv-fact"><span>{label}</span><b>{value}</b></div>
    );

  return (
    <div className="nxr nxrp">
      <div className="nxr-wrap nx-enter">
        <div className="nxrp-bar">{search}{pdfActions}</div>

        <div className="nxrp-dv-cols">
          <aside className="nx-card nxrp-dv-file" aria-label="แฟ้มเครื่อง">
            <div>
              <h1>{device.name}</h1>
              <p><Link href={`/assets/item/${device.assetId}`} className="nxrp-id" translate="no" style={{ color: "var(--nx-text)" }}>{device.assetId}</Link> · {device.category}</p>
            </div>
            <div className="nxrp-dv-big"><b>{sum.returned}</b><span>ครั้งที่ซ่อมจบแล้ว<br />จากงานทั้งหมด {sum.n} งาน</span></div>
            {repeatWarning && <p className="nxrp-dv-warn" role="status"><AlertTriangle aria-hidden="true" /><span>{repeatWarning}</span></p>}
            <p className="nxrp-dv-sec">สรุปการซ่อม · กดเพื่อดูเฉพาะกลุ่ม</p>
            <div className="nxrp-dv-facts">
              {fact("ซ่อมจบแล้ว", `${sum.returned} ครั้ง`, sum.returned > 0 && "returned")}
              {fact("ยังไม่จบ", `${sum.open} งาน`, sum.open > 0 && "open")}
              {fact("เคลมประกัน", `${sum.claims} ครั้ง`, sum.claims > 0 && "claim")}
              {fact("ค่าซ่อมรวม", sum.cost ? baht(sum.cost) : "—", sum.costedCount > 0 && "costed")}
              {fact("เฉลี่ยต่อใบที่มีค่าใช้จ่าย", sum.costedCount ? baht(sum.cost / sum.costedCount) : "—")}
              {fact("ซ่อมครั้งแรก", sum.first?.startLabel ?? "—")}
              {fact("ครั้งล่าสุด", sum.last?.startLabel ?? "—")}
              {sum.avgGapDays != null && fact("ระยะห่างเฉลี่ยระหว่างครั้ง", spanLabel(sum.avgGapDays))}
            </div>
            <p className="nxrp-dv-sec">เครื่องนี้</p>
            <div className="nxrp-dv-facts">
              {fact("แผนก", device.department ?? "ไม่ระบุแผนก")}
              {fact("ผู้ใช้", device.user ?? "ไม่มีผู้ใช้ประจำ")}
              {fact("ข้อมูล ณ", generatedAt)}
            </div>
          </aside>

          <div className="nxrp-dv-main">
            {costed.length > 0 && (
              <section className="nx-card nxrp-dv-share">
                <header><h2>ค่าซ่อมแต่ละครั้ง · กดเพื่อไปที่ครั้งนั้น</h2><b>{baht(sum.cost)}</b></header>
                <div className="nxrp-dv-seg" role="group" aria-label="สัดส่วนค่าซ่อมแต่ละครั้ง">
                  {costed.map((t, k) => (
                    <button key={t.seq} type="button" aria-label={`ครั้งที่ ${t.seq} ${baht(t.cost ?? 0)}`} title={`ครั้งที่ ${t.seq} · ${baht(t.cost ?? 0)}`}
                      style={{ "--v": t.cost ?? 0, "--o": shade(k) } as CSSProperties} onClick={() => jump(t.seq)} />
                  ))}
                </div>
                <div className="nxrp-dv-legend">
                  {costed.map((t, k) => (
                    <button key={t.seq} type="button" style={{ "--o": shade(k) } as CSSProperties} onClick={() => jump(t.seq)}>
                      <i />ครั้งที่ {t.seq} <b>{baht(t.cost ?? 0)}</b> {Math.round(((t.cost ?? 0) / sum.cost) * 100)}%
                    </button>
                  ))}
                </div>
              </section>
            )}

            <div className="nxrp-dv-tlh">
              <h2 style={{ fontSize: 15, color: "var(--nx-text)" }}>เส้นเวลาการซ่อม · {focus ? `${shown.length} จาก ${sum.n} ครั้ง` : `${sum.n} ครั้ง`}</h2>
              <div className="nxrp-bh-r">
                {focus && (
                  <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${DEVICE_FOCUS_LABEL[focus]} ออก`} onClick={() => setFocus(null)}>{DEVICE_FOCUS_LABEL[focus]}<X aria-hidden="true" /></button>
                )}
                <div className="nx-seg" role="group" aria-label="ลำดับเส้นเวลา">
                  <button type="button" aria-pressed={newestFirst} onClick={() => setNewestFirst(true)}>ล่าสุดก่อน</button>
                  <button type="button" aria-pressed={!newestFirst} onClick={() => setNewestFirst(false)}>ครั้งแรกก่อน</button>
                </div>
              </div>
            </div>

            {ordered.length ? (
              <ol className="nxrp-dv-tl">
                {ordered.flatMap((t, k) => {
                  const used = repairDays(t);
                  const items = [
                    <li key={t.seq} className="ev" style={{ "--c": tone(t.status) } as CSSProperties}>
                      <article className={cn("nxrp-dv-ev", hit === t.seq && "hit")} id={`nxrp-ev-${t.seq}`}>
                        <header>
                          <span className="seq">ครั้งที่ {t.seq}</span>
                          <span>{t.startLabel}</span>
                          <Link href={t.href} className="nxrp-id" translate="no">{t.no}</Link>
                          <span className="nxr-tag">{t.typeLabel}</span>
                          <span className="nxrp-pill" style={{ "--c": tone(t.status) } as CSSProperties} title={t.outcome ? REPAIR_OUTCOME_LABEL[t.outcome] : undefined}>
                            {t.statusLabel}{t.outcome ? ` · ${REPORT_OUTCOME_SHORT[t.outcome]}` : ""}
                          </span>
                        </header>
                        <h3>{t.symptom || "ไม่ได้ระบุอาการ"}</h3>
                        <dl className="nxrp-dv-kv">
                          <div><dt>ผลการซ่อม</dt><dd>{t.resolution || <span className="nxrp-dash">ยังไม่ได้บันทึก</span>}</dd></div>
                          <div><dt>ร้าน / ช่าง</dt><dd>{t.vendor || <span className="nxrp-dash">—</span>}</dd></div>
                          <div>
                            <dt>รับคืน</dt>
                            <dd className="num">{t.endLabel ? <>{t.endLabel}{used != null && <small>{used === 0 ? "รับคืนในวันเดียวกัน" : `ใช้เวลา ${spanLabel(used)}`}</small>}</> : <span className="nxrp-dash">ยังไม่เสร็จ</span>}</dd>
                          </div>
                          <div>
                            <dt>ค่าซ่อม</dt>
                            <dd className={cn("num", (t.cost ?? 0) > 0 && "big")}>{(t.cost ?? 0) > 0 ? baht(t.cost ?? 0) : t.cost === 0 ? <span className="nxrp-dash">ไม่มีค่าใช้จ่าย</span> : <span className="nxrp-dash">—</span>}</dd>
                          </div>
                        </dl>
                      </article>
                    </li>,
                  ];
                  if (k > 0) items.unshift(<li key={`g${t.seq}`} className="gap">ห่างกัน {spanLabel(Math.abs(daysBetween(ordered[k - 1].startDay, t.startDay)))}</li>);
                  return items;
                })}
              </ol>
            ) : (
              <div className="nxrp-none">
                <b>{sum.n ? "ไม่มีรายการในกลุ่มที่เลือก" : "เครื่องนี้ยังไม่มีประวัติการซ่อม"}</b>
                {sum.n ? "กดป้ายตัวกรองด้านบนเพื่อเอาออก" : "ใบที่ถูกยกเลิกไม่นับเป็นประวัติ"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
