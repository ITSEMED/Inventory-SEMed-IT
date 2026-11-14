"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { TH_TIME_ZONE } from "@/lib/utils";
import { RESOLVED_DEVICE_TYPE_LABEL } from "@/lib/agent-computers/device-type";
import { formatMbAsGb } from "@/lib/agent-computers/health-thresholds";
import {
  SILENCE_TIERS, batteryView, formatSilence, groupByOs, groupByTier, hardwareAgeNote, ramView, runChecks,
  type CheckKey, type OverviewDevice, type SilenceTier,
} from "@/lib/agent-computers/overview-view.pure";
import type { AgentOverviewData } from "@/lib/agent-computers-query";
import "@/styles/nx-theme.css";
import "./nx-agent.css";
import { AGENT_HEARTBEAT_MINUTES, ONLINE_THRESHOLD_MINUTES } from "@/lib/agent-computers/thresholds.pure";

/**
 * หน้าภาพรวม Agent ในธีม nx — แบบ A "สัญญาณชีพ" (docs/mockups/agent-overview-nx-minimal.html)
 * ทุกตัวเลขกดแล้วเห็นเครื่องที่นับในการ์ดเดียวกัน (ไม่เปิดหน้าต่าง ไม่พาไปหน้ารายการที่ไม่มีตัวกรอง)
 * การนับและเรียงทั้งหมดอยู่ที่ lib/agent-computers/overview-view.pure.ts · กฎของโดเมนตัดสินฝั่ง server แล้ว
 */

const DEVICES_HREF = "/agent-computers/devices";
const Chev = () => <ChevronRight className="nxag-ic" aria-hidden="true" />;

function Hosts({ list, sub, cap, tone, moreHref = DEVICES_HREF }: { list: OverviewDevice[]; sub: (d: OverviewDevice) => string; cap: number; tone?: string; /** ลิงก์ของ "อีก N เครื่อง" — ส่งตัวกรองของแท็บรายการเครื่องมาด้วยเมื่อมี */ moreHref?: string }) {
  return (
    <div className="nxag-hosts">
      {list.slice(0, cap).map((d) => (
        <Link key={d.id} href={`/agent-computers/${d.id}`} className="nxag-host" style={tone ? ({ "--c": tone } as React.CSSProperties) : undefined}>
          <b>{d.hostname}</b>
          <small>{sub(d)}</small>
        </Link>
      ))}
      {list.length > cap && (
        <Link href={moreHref} className="nxag-more">อีก {list.length - cap} เครื่อง ในรายการเครื่อง<Chev /></Link>
      )}
    </div>
  );
}

function Silent({ d }: { d: OverviewDevice }) {
  return d.tier === "online"
    ? <span className="nxag-st on">ออนไลน์</span>
    : <span className="nxag-st">{d.silentMinutes == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(d.silentMinutes)}`}</span>;
}

const HOUR = 60 * 60 * 1000;
const TH_OFFSET = 7 * HOUR;

/** กราฟเส้น 72 ชม. — วัดความกว้างจริงแล้ววาด viewBox 1:1 · ป้ายแกนเป็น HTML ขนาดคงที่ (DESIGN.md §15) */
function HeartbeatChart({ startMs, counts, total }: { startMs: number; counts: number[]; total: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    // แท็บที่เปิดไว้เบื้องหลัง ResizeObserver ยังไม่ทำงาน — วัดครั้งแรกเองให้กราฟพร้อมตอนสลับมาดู
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const H = 116, PT = 8;
  const peak = Math.max(0, ...counts);
  const max = Math.max(1, total, peak);
  const x = (i: number) => (i * w) / Math.max(1, counts.length - 1);
  const y = (v: number) => PT + (H - PT - 1) * (1 - v / max);
  const line = counts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  // เส้นแบ่งวัน = เที่ยงคืนตามเวลาไทย
  const midnights = counts.map((_, i) => i).filter((i) => i > 0 && (startMs + i * HOUR + TH_OFFSET) % (24 * HOUR) === 0);
  const dayLabel = (i: number) =>
    new Date(startMs + i * HOUR).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: TH_TIME_ZONE });

  return (
    <div className="nxag-hb">
      <h2><span>เครื่องที่รายงานตัว ย้อนหลัง 72 ชม.</span><b>สูงสุด {peak} เครื่อง</b></h2>
      <div ref={box}>
        <svg
          viewBox={`0 0 ${Math.max(1, w)} ${H}`} role="img"
          aria-label={`กราฟจำนวนเครื่องที่รายงานตัวรายชั่วโมงย้อนหลัง 72 ชั่วโมง สูงสุด ${peak} จาก ${total} เครื่อง`}
        >
          {w > 0 && (
            <>
              <defs>
                <linearGradient id="nxag-g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={{ stopColor: "var(--nx-text)", stopOpacity: 0.2 }} />
                  <stop offset="1" style={{ stopColor: "var(--nx-text)", stopOpacity: 0 }} />
                </linearGradient>
              </defs>
              <line className="cap" x1={0} x2={w} y1={y(total)} y2={y(total)} />
              <line className="gd" x1={0} x2={w} y1={H - 0.5} y2={H - 0.5} />
              {midnights.map((i) => <line key={i} className="gd" x1={x(i)} x2={x(i)} y1={PT} y2={H} />)}
              <path className="ar" d={`${line} L${w} ${H} L0 ${H} Z`} />
              <path className="ln" d={line} />
              <circle className="pt" r={3.5} cx={w - 1} cy={y(counts[counts.length - 1] ?? 0)} />
            </>
          )}
        </svg>
      </div>
      <div className="nxag-ax" aria-hidden="true">
        {w > 0 && midnights.filter((i) => x(i) < w - 150).map((i) => <span key={i} style={{ left: x(i) + 6 }}>{dayLabel(i)}</span>)}
        <span>ชั่วโมงล่าสุด</span>
      </div>
    </div>
  );
}

const DETAIL_CAP = 8;
const DETAIL_MAX = 40;

export function AgentOverviewNxView({ data }: { data: AgentOverviewData }) {
  const { devices, thresholds, currentAgentVersion, registryTotal, registryInstalled, criticalChangesLast7d, heartbeat } = data;
  const total = devices.length;
  const dense = total > 60;

  const tiers = useMemo(() => groupByTier(devices), [devices]);
  const checks = useMemo(() => runChecks(devices, currentAgentVersion), [devices, currentAgentVersion]);
  const os = useMemo(() => groupByOs(devices), [devices]);
  const battery = useMemo(() => batteryView(devices, thresholds.batteryHealthMinPercent), [devices, thresholds.batteryHealthMinPercent]);
  const ram = useMemo(() => ramView(devices, thresholds.ramMinMb), [devices, thresholds.ramMinMb]);

  // ค่าเริ่มต้น = กลุ่มที่น่าห่วงที่สุดที่มีเครื่องอยู่
  const worstTier = [...SILENCE_TIERS].reverse().find((t) => tiers[t.key].length > 0)?.key ?? "online";
  const [tierSel, setTierSel] = useState<SilenceTier | null>(null);
  const [checkSel, setCheckSel] = useState<CheckKey | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [osSel, setOsSel] = useState<string | null | undefined>(undefined);
  const [hw, setHw] = useState<"battery" | "ram">("battery");

  const tierKey = tierSel && tiers[tierSel].length > 0 ? tierSel : worstTier;
  const tierMeta = SILENCE_TIERS.find((t) => t.key === tierKey)!;
  const curCheck = checks.open.find((c) => c.key === checkSel) ?? checks.open[0] ?? null;
  const osKey = osSel === undefined ? (os.groups.find((g) => g.eos > 0) ?? os.groups[0])?.osName ?? null : osSel;
  const osGroup = os.groups.find((g) => g.osName === osKey) ?? null;

  const online = tiers.online.length;
  const over72 = tiers.offline_over_72h.length;
  const unlinked = devices.filter((d) => !d.linked).length;
  const notInstalled = Math.max(0, registryTotal - registryInstalled);
  const coverage = registryTotal > 0 ? (registryInstalled / registryTotal) * 100 : 0;
  const eosCount = devices.filter((d) => d.eos).length;
  const osMax = Math.max(1, ...os.groups.map((g) => g.devices.length));
  const clearLabels = [...checks.clear.map((c) => c.clearLabel), ...(criticalChangesLast7d === 0 ? ["การเปลี่ยนแปลงระดับ critical ใน 7 วัน"] : [])];
  const batMin = thresholds.batteryHealthMinPercent;
  const ramMinLabel = formatMbAsGb(thresholds.ramMinMb);

  if (total === 0) {
    return (
      <div className="nxag">
        <div className="nxag-wrap">
          <section className="nx-card">
            <h2>ยังไม่มีเครื่องรายงานตัว</h2>
            <p className="nxag-lead" style={{ marginTop: 12 }}><span>ติดตั้ง Agent ให้เครื่องแรกก่อน ตัวเลขของหน้านี้จะขึ้นหลัง heartbeat แรก (ภายใน ~{AGENT_HEARTBEAT_MINUTES} นาที)</span></p>
            <div className="nxag-lks" style={{ marginTop: 16 }}>
              <Link href="/agent-computers/rollout" className="nxag-lk"><span>ไปหน้าความคืบหน้าติดตั้ง</span><Chev /></Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <section className="nxag-cov" aria-label="ความครอบคลุมของ Agent">
          <div>
            <p className="t">
              <span>ติดตั้ง Agent แล้ว <b>{registryInstalled}</b> จาก <b>{registryTotal}</b> เครื่องในทะเบียน</span>
              <small>{Math.round(coverage)}% · ตัวเลขในหน้านี้มาจากเครื่องที่ติดตั้งแล้วเท่านั้น</small>
            </p>
            <span className="nxag-meter" role="img" aria-label={`ติดตั้งแล้ว ${Math.round(coverage)}%`}><i style={{ width: `${coverage}%` }} /></span>
          </div>
          <div className="nxag-lks">
            {notInstalled > 0 && (
              <Link href="/agent-computers/rollout" className="nxag-lk"><span>ยังไม่ติดตั้ง <b>{notInstalled}</b> เครื่อง</span><Chev /></Link>
            )}
            {unlinked > 0 && (
              <Link href="/agent-computers/link" className="nxag-lk"><span>รายงานตัวแล้วแต่ยังไม่ผูกทะเบียน <b>{unlinked}</b> เครื่อง</span><Chev /></Link>
            )}
          </div>
        </section>

        <div className="nxag-top">
          <section className="nxag-now" aria-label="สถานะตอนนี้">
            <div className="nx-hero">
              <p className="nx-k">รายงานตัวอยู่ตอนนี้</p>
              <p className="nx-num"><b>{online}</b><span>จาก {total} เครื่อง</span></p>
              <p className="nx-sub">
                <span>เงียบอยู่ <b>{total - online}</b> เครื่อง</span>
                {over72 > 0 && <span style={{ color: "var(--nx-crit)" }}>เกิน 72 ชม. {over72} เครื่อง</span>}
              </p>
            </div>
            <HeartbeatChart startMs={heartbeat.startMs} counts={heartbeat.counts} total={total} />
          </section>

          <section className="nx-card nxag-sil">
            <div className="nxag-ch"><h2>เงียบมานานแค่ไหน</h2><span>1 ช่อง = 1 เครื่อง · กดแถวเพื่อดูชื่อเครื่อง</span></div>
            <div>
              {SILENCE_TIERS.map((t) => {
                const n = tiers[t.key].length;
                return (
                  <button key={t.key} type="button" className={`nxag-tier${n ? "" : " z"}`} aria-pressed={tierKey === t.key} disabled={n === 0} onClick={() => setTierSel(t.key)}>
                    <span className="l">{t.label}</span>
                    <span className={`nxag-cells${dense ? " dense" : ""}`} aria-hidden="true">
                      {n ? tiers[t.key].map((d) => <i key={d.id} className={t.cell} />) : <i className="none" />}
                    </span>
                    <span className="n">{n}<small>เครื่อง</small></span>
                  </button>
                );
              })}
            </div>
            <div className="nxag-pick">
              <p className="ph">
                <b>{tierKey === "online" ? `รายงานตัวภายใน ${ONLINE_THRESHOLD_MINUTES} นาที` : tierMeta.label} · {tiers[tierKey].length} เครื่อง</b>
                <small>{tierKey === "online" ? "เรียงตามชื่อ" : "เงียบนานสุดขึ้นก่อน"}</small>
              </p>
              <Hosts
                list={tiers[tierKey]} cap={dense ? 8 : 12} moreHref={`${DEVICES_HREF}?f=${tierKey === "online" ? "online" : "silent"}`}
                sub={(d) => (tierKey === "online" ? RESOLVED_DEVICE_TYPE_LABEL[d.deviceType] : d.silentMinutes == null ? "ไม่เคยรายงานตัว" : `ล่าสุด ${formatSilence(d.silentMinutes)}ที่แล้ว`)}
              />
            </div>
          </section>
        </div>

        <section className="nx-card nxag-att" aria-label="ต้องจัดการ">
          <div className="nxag-al">
            <div className="nxag-ch"><h2>ต้องจัดการ</h2><span>{checks.open.length ? `${checks.open.length} ข้อ · กดข้อเพื่อดูเครื่อง` : ""}</span></div>
            {checks.open.map((c) => (
              <button key={c.key} type="button" className="nxag-chk" aria-pressed={curCheck?.key === c.key} onClick={() => { setCheckSel(c.key); setShowMore(false); }}>
                <span className="q">{c.title}<small>{c.hint}</small></span>
                <span className="nxag-meter" role="img" aria-label={`${c.devices.length} จาก ${total} เครื่อง`}><i style={{ width: `${(c.devices.length / total) * 100}%` }} /></span>
                <span className="c">{c.devices.length}</span>
                <Chev />
              </button>
            ))}
            {criticalChangesLast7d > 0 && (
              <Link href="/agent-computers/changes" className="nxag-chk">
                <span className="q">การเปลี่ยนแปลงสำคัญ<small>ระดับ critical ใน 7 วันล่าสุด · เปิดหน้าการเปลี่ยนแปลง</small></span>
                <span />
                <span className="c">{criticalChangesLast7d}</span>
                <Chev />
              </Link>
            )}
            {clearLabels.length > 0 && <p className="nxag-okline">ไม่พบ: {clearLabels.join(" · ")}</p>}
          </div>
          <div className="nxag-ad">
            {curCheck ? (
              <>
                <p className="ph">
                  <b>{curCheck.title}</b>
                  <small>{curCheck.devices.length} จาก {total} เครื่อง · ออนไลน์อยู่ {curCheck.devices.filter((d) => d.tier === "online").length}</small>
                </p>
                <p className="do"><small>สิ่งที่ต้องทำ</small>{curCheck.action}</p>
                {curCheck.devices.slice(0, showMore ? DETAIL_MAX : DETAIL_CAP).map((d) => (
                  <Link key={d.id} href={`/agent-computers/${d.id}`} className="nxag-dv" aria-label={`เปิดเครื่อง ${d.hostname}`}>
                    <b>{d.hostname}</b>
                    <span className="v">{curCheck.detail(d)}</span>
                    <Silent d={d} />
                    <Chev />
                  </Link>
                ))}
                {curCheck.devices.length > DETAIL_CAP && !showMore && (
                  <button type="button" className="nxag-all" onClick={() => setShowMore(true)}>
                    แสดงอีก {Math.min(curCheck.devices.length, DETAIL_MAX) - DETAIL_CAP} เครื่อง
                  </button>
                )}
                {showMore && curCheck.devices.length > DETAIL_MAX && (
                  <Link href={`${DEVICES_HREF}?f=${curCheck.key}`} className="nxag-all">ดูทั้ง {curCheck.devices.length} เครื่องในรายการเครื่อง<Chev /></Link>
                )}
              </>
            ) : (
              <p className="nxag-okline">ไม่มีข้อที่ต้องจัดการ</p>
            )}
          </div>
        </section>

        <div className="nxag-two">
          <section className="nx-card">
            <div className="nxag-ch"><h2>Windows ที่ใช้อยู่</h2><span>แถบเข้ม = ออนไลน์อยู่</span></div>
            <p className="nxag-lead">
              <b>{eosCount}</b>
              <span className={eosCount ? "crit" : ""}>จาก {total} เครื่อง หมดการสนับสนุนแล้ว</span>
            </p>
            <div style={{ display: "grid", alignContent: "start" }}>
              <div>
                {os.groups.map((g) => (
                  <button key={g.osName} type="button" className="nxag-os" aria-pressed={osKey === g.osName} onClick={() => setOsSel(osKey === g.osName ? null : g.osName)}>
                    <span className="l">
                      {g.osName}
                      {g.eos > 0
                        ? <small className="eos">หมดการสนับสนุน{g.eos === g.devices.length ? "" : ` ${g.eos} เครื่อง`}</small>
                        : <small>ยังได้รับการสนับสนุน</small>}
                    </span>
                    <span className="nxag-bar" role="img" aria-label={`ออนไลน์ ${g.online} เงียบ ${g.devices.length - g.online}`} style={{ width: `${(g.devices.length / osMax) * 100}%` }}>
                      {g.online > 0 && <i style={{ flex: g.online }} />}
                      {g.devices.length - g.online > 0 && <i className="off" style={{ flex: g.devices.length - g.online }} />}
                    </span>
                    <span className="n">{g.devices.length}</span>
                  </button>
                ))}
                {os.groups.length === 0 && <p className="nxag-okline">ยังไม่มีเครื่องที่รายงาน OS เข้ามา</p>}
              </div>
              {os.unknown > 0 && <p className="nx-note">อีก {os.unknown} เครื่องยังไม่มีข้อมูล OS (รอสแกนเต็มครั้งแรก)</p>}
              {osGroup && (
                <div className="nxag-pick" style={{ marginTop: 12 }}>
                  <p className="ph"><b>{osGroup.osName} · {osGroup.devices.length} เครื่อง</b><small>ออนไลน์ {osGroup.online}</small></p>
                  <Hosts list={osGroup.devices} cap={8} moreHref={osGroup.eos === osGroup.devices.length ? `${DEVICES_HREF}?f=eos` : DEVICES_HREF} sub={(d) => (d.tier === "online" ? "ออนไลน์" : d.silentMinutes == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(d.silentMinutes)}`)} />
                </div>
              )}
            </div>
          </section>

          <section className="nx-card">
            <div className="nxag-ch"><h2>สุขภาพฮาร์ดแวร์</h2><span>ข้อมูลสำหรับตั้งงบ ไม่ใช่งานวันนี้</span></div>
            <div className="nxag-hw">
              <button type="button" className="nxag-hwb" aria-pressed={hw === "battery"} onClick={() => setHw("battery")}>
                <span className="hh">
                  <span>สุขภาพแบตเตอรี่<small> · 1 จุด = 1 เครื่อง</small></span>
                  <span className={`c${battery.failing.length ? " bad" : ""}`}>ต่ำกว่าเกณฑ์ {battery.failing.length} เครื่อง</span>
                </span>
                <span className="nxag-plot" role="img" aria-label={`สุขภาพแบตของ ${battery.readable.length} เครื่องที่อ่านค่าได้ ต่ำกว่า ${batMin}% ${battery.failing.length} เครื่อง`}>
                  <span className="trk"><i style={{ width: `${batMin}%` }} /></span>
                  <u style={{ left: `${batMin}%` }} />
                  {battery.readable.map((d) => {
                    const v = Math.min(100, Math.max(0, d.batteryHealth as number));
                    return <b key={d.id} className={v < batMin ? "bad" : ""} style={{ left: `${v}%` }} />;
                  })}
                </span>
                <span className="nxag-scale" aria-hidden="true">
                  <span>0%</span><span className="m" style={{ left: `${batMin}%` }}>เกณฑ์ {batMin}%</span><span>100%</span>
                </span>
                <span className="hh">
                  <small>
                    อ่านค่าได้ {battery.readable.length} จาก {battery.withBattery} เครื่องที่มีแบต
                    {battery.unreadable > 0 && ` · อีก ${battery.unreadable} เครื่องเฟิร์มแวร์ไม่รายงานค่า (ไม่นับว่าปกติ)`}
                  </small>
                </span>
              </button>
              <button type="button" className="nxag-hwb" aria-pressed={hw === "ram"} onClick={() => setHw("ram")}>
                <span className="hh">
                  <span>RAM ที่ติดตั้ง<small> · 1 ช่อง = 1 เครื่อง</small></span>
                  <span className={`c${ram.failing.length ? " bad" : ""}`}>ต่ำกว่าเกณฑ์ {ram.failing.length} เครื่อง</span>
                </span>
                <span className="nxag-ram">
                  {ram.groups.map((g, i) => (
                    <span key={g.mb} style={{ display: "contents" }}>
                      {i > 0 && !g.below && ram.groups[i - 1].below && <span className="lim" title={`เกณฑ์ ${ramMinLabel}`} />}
                      <span className="g">
                        <span className={`nxag-cells${dense ? " dense" : ""}`} aria-hidden="true" style={{ maxWidth: dense ? 132 : 200 }}>
                          {Array.from({ length: g.count }, (_, k) => <i key={k} className={g.below ? "bad" : ""} />)}
                        </span>
                        <small>{formatMbAsGb(g.mb)} · {g.count}</small>
                      </span>
                    </span>
                  ))}
                </span>
                <span className="hh"><small>เส้นตั้ง = เกณฑ์ {ramMinLabel} · เกณฑ์ทั้งสองตั้งได้ในแท็บตั้งค่า</small></span>
              </button>
            </div>
            <div className="nxag-pick">
              {hw === "battery" ? (
                <>
                  <p className="ph"><b>สุขภาพแบตต่ำกว่า {batMin}% · {battery.failing.length} เครื่อง</b><small>แย่สุดขึ้นก่อน</small></p>
                  {battery.failing.length
                    ? <Hosts list={battery.failing} cap={8} sub={(d) => `เหลือ ${d.batteryHealth}%${hardwareAgeNote(d)}`} />
                    : <p className="nxag-okline">ไม่มีเครื่องที่ต่ำกว่าเกณฑ์</p>}
                </>
              ) : (
                <>
                  <p className="ph"><b>RAM ต่ำกว่า {ramMinLabel} · {ram.failing.length} เครื่อง</b><small>นับทุกประเภทเครื่อง</small></p>
                  {ram.failing.length
                    ? <Hosts list={ram.failing} cap={8} sub={(d) => `${formatMbAsGb(d.ramMb as number)} · ${RESOLVED_DEVICE_TYPE_LABEL[d.deviceType]}${hardwareAgeNote(d)}`} />
                    : <p className="nxag-okline">ไม่มีเครื่องที่ต่ำกว่าเกณฑ์</p>}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
