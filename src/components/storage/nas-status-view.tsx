"use client";

import "@/styles/nx-theme.css";
import "./nas-dark.css";
import { NxFx } from "@/components/nx/nx-fx";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/utils";
import { formatGib } from "@/lib/format-capacity";
import type { DiskHealth, MappedDisk, MappedNas } from "@/lib/nas/dsm-map";
import { NAS_STALE_HOURS } from "@/lib/nas/report-util";
import type { NasFreshnessView } from "@/lib/nas/freshness-view";
import { calcRaid, tbToTib, type RaidLevel } from "@/lib/storage-calc/raid";

/** ข้อมูลที่หน้าจอใช้ — ทุกฟิลด์เป็นชนิดที่ serialize ได้ (ส่งจาก server component ได้ตรง ๆ) */
export type NasViewData = Pick<MappedNas, "model" | "name" | "bayCount" | "dsmVersion" | "disks" | "pools" | "volumes" | "health" | "reasons"> & {
  /** เวลาที่ NAS รายงานล่าสุด (ISO) */
  reportedAt: string | null;
  /** เวลาปัจจุบันจาก server — ห้ามเรียก Date.now() ตอน render ฝั่ง client (DESIGN.md §6) */
  nowMs: number;
  lowSpaceThresholdGb: number;
  /** true = ข้อมูลตัวอย่างโหมดพัฒนา (ยังไม่ได้เชื่อมระบบจริง) */
  preview?: boolean;
  /** ค่าพื้นที่ที่ใช้ย้อนหลังรายวัน (วันละ 1 จุด เวลาเที่ยงคืนไทยแบบ ISO) — ยังไม่มีตาราง = ว่าง */
  history?: { day: string; usedGb: number; sizeGb: number }[];
  /** เหตุการณ์ที่บันทึกตอนสถานะเปลี่ยน (ใหม่สุดก่อนหรือหลังก็ได้ หน้าจอเรียงเอง) */
  events?: { at: string; tone: "ok" | "warn" | "crit"; text: string }[];
  /** อายุประกันดิสก์ (ปี) ไว้เทียบชั่วโมงใช้งาน — ไม่ตั้ง = 3 ปี (Seagate IronWolf รุ่นทั่วไป) */
  diskWarrantyYears?: number;
};

/**
 * หน้าสถานะ NAS แบบดาร์กมินิมอล — หน้าแรกของธีมนี้ (ADR 0025 · ส่วนกลาง: styles/nx-theme.css · เฉพาะหน้า: nas-dark.css)
 * ทุกตัวเลขมาจากข้อมูลจริงที่ NAS รายงาน — ส่วนที่ต้องสะสม (กราฟแนวโน้ม/เหตุการณ์) แสดงสถานะ "กำลังเก็บข้อมูล"
 * แทนการวาดค่าสมมติ · ห้องทดลองดิสก์พังและตัวเลื่อนอัตราโตเป็นการลองเล่นบนหน้าจอ ไม่แตะข้อมูลจริง
 */

/** ต้องมีค่ารายวันอย่างน้อยกี่วันถึงคิดอัตราโตจากข้อมูลจริง */
const MIN_HISTORY_DAYS = 14;
/** padding-bottom ของ .nx-stage (nas-dark.css) — ของที่วางทับภาพตัวเครื่องด้วย % ต้องหักออกก่อน ไม่งั้นเลื่อนต่ำกว่าช่องจริง */
const STAGE_PAD = 30;
const MONTH_MS = 30.44 * 86_400_000;
const RAID_KEY: Record<string, RaidLevel> = { raid_5: "raid5", raid_6: "raid6", raid_1: "raid1", raid_10: "raid10", raid_0: "raid0", basic: "jbod", jbod: "jbod" };
const tempTone = (c: number): Tone => (c <= 45 ? "ok" : c <= 55 ? "warn" : "crit");

/** วัดความกว้างจริงของกล่อง แล้ววาด SVG ด้วย viewBox ขนาดเท่ากัน (1:1) ตัวอักษรจะได้ไม่ถูกย่อเมื่อการ์ดแคบ */
function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const x = Math.round(e.contentRect.width);
      if (x > 0) setW(x);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

type BayState = "ok" | "warn" | "fail" | "rebuild" | "empty";
type Bay = { slot: number; st: BayState; disk: MappedDisk | null; temp: number | null };
type Tone = "ok" | "warn" | "crit";
type CssVars = React.CSSProperties & { [k: `--${string}`]: string | number };

const TONE: Record<Tone, string> = { ok: "var(--nx-ok)", warn: "var(--nx-warn)", crit: "var(--nx-crit)" };
const STALE_HOURS = NAS_STALE_HOURS;
const TZ = "Asia/Bangkok";

const f1 = (n: number) => n.toFixed(1);
const fmtMonth = new Intl.DateTimeFormat("th-TH", { month: "short", year: "numeric", timeZone: TZ });
const fmtShort = new Intl.DateTimeFormat("th-TH", { month: "short", year: "2-digit", timeZone: TZ });

function addMonths(base: number, m: number): Date {
  const d = new Date(base);
  d.setMonth(d.getMonth() + Math.floor(m));
  d.setDate(d.getDate() + Math.round((m % 1) * 30));
  return d;
}

function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 640px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 640px)").matches,
    () => false,
  );
}

type Layout = { vw: number; vh: number; chX: number; chY: number; chW: number; chH: number; x0: number; y0: number; bw: number; bh: number; gx: number; gy: number; cols: number; szx: number };
function layoutFor(narrow: boolean, bayCount: number): Layout {
  const cols = narrow ? 2 : 4;
  const rows = Math.ceil(bayCount / cols);
  const bw = narrow ? 184 : 214, bh = 56, gx = narrow ? 12 : 14, gy = narrow ? 12 : 14;
  const chX = narrow ? 10 : 20, chY = 12, y0 = narrow ? 32 : 46, x0 = narrow ? 30 : 52;
  const chW = narrow ? 420 : 960;
  const chH = y0 - chY + rows * bh + (rows - 1) * gy + 24;
  return { vw: narrow ? 440 : 1000, vh: chY + chH + 12, chX, chY, chW, chH, x0, y0, bw, bh, gx, gy, cols, szx: 62 };
}

function BayG({ b, i, L, pct, onHover, onClick }: { b: Bay; i: number; L: Layout; pct: number; onHover: (slot: number | null, el?: Element) => void; onClick: (slot: number) => void }) {
  const col = i % L.cols, row = Math.floor(i / L.cols);
  const x = L.x0 + col * (L.bw + L.gx), y = L.y0 + row * (L.bh + L.gy), cy = y + L.bh / 2;
  const nominal = b.disk ? `${b.disk.nominalTb} TB` : "";
  const label = `ช่อง ${b.slot} ` + (b.st === "empty" ? "ว่าง" : b.st === "fail" ? "ดิสก์ล้มเหลว" : b.st === "rebuild" ? "กำลังสร้างข้อมูลใหม่" : b.st === "warn" ? `เตือน ${nominal}` : `ปกติ ${nominal}`);
  const pw = L.bw - L.szx - 20;
  const style: CssVars = { "--i": i };
  return (
    <g
      className={`nx-bay nx-st-${b.st}`}
      tabIndex={0}
      role="button"
      aria-label={label}
      style={style}
      onMouseEnter={(e) => onHover(b.slot, e.currentTarget)}
      onFocus={(e) => onHover(b.slot, e.currentTarget)}
      onMouseLeave={() => onHover(null)}
      onBlur={() => onHover(null)}
      onClick={() => onClick(b.slot)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick(b.slot);
        }
      }}
      data-slot={b.slot}
    >
      <rect className="nx-recess" x={x} y={y} width={L.bw} height={L.bh} rx={10} />
      <g className="nx-tray">
        {b.st === "empty" ? (
          <>
            <text className="nx-sn" x={x + 18} y={cy + 4}>{b.slot}</text>
            <text className="nx-lbl" x={x + L.szx} y={cy + 5}>ว่าง</text>
          </>
        ) : (
          <>
            <rect className="nx-face" x={x + 4} y={y + 4} width={L.bw - 8} height={L.bh - 8} rx={7} />
            <rect className="nx-latch" x={x + 12} y={cy - 10} width={3} height={20} rx={1.5} />
            <text className="nx-sn" x={x + 24} y={cy + 4}>{b.slot}</text>
            {(b.st === "ok" || b.st === "warn") && (
              <>
                <text className="nx-sz" x={x + L.szx} y={cy + 8}>{nominal}</text>
                {b.temp != null && <text className="nx-tp" x={x + L.bw - 34} y={cy + 4}>{b.temp}°</text>}
              </>
            )}
            {b.st === "fail" && <text className="nx-lbl" x={x + L.szx} y={cy + 5}>ล้มเหลว</text>}
            {b.st === "rebuild" && (
              <>
                <text className="nx-sz" x={x + L.szx} y={cy + 2} style={{ fontSize: 20 }}>{Math.round(pct)}%</text>
                <rect className="nx-trk" x={x + L.szx} y={cy + 12} width={pw} height={3} rx={1.5} />
                <rect className="nx-prg" x={x + L.szx} y={cy + 12} width={(pw * pct) / 100} height={3} rx={1.5} />
              </>
            )}
            <circle className="nx-led" cx={x + L.bw - 18} cy={cy} r={3.4} />
          </>
        )}
      </g>
    </g>
  );
}

export function NasStatusView({ data, freshness = null }: { data: NasViewData; /** แถบความสดของข้อมูล (สร้างฝั่ง server จาก buildNasFreshnessView) — null = ข้อมูลตัวอย่าง */ freshness?: NasFreshnessView | null }) {
  const { volumes, pools, bayCount } = data;
  const narrow = useNarrow();

  const totalTb = volumes.reduce((s, v) => s + v.sizeGb, 0) / 1024;
  const usedTb = volumes.reduce((s, v) => s + v.usedGb, 0) / 1024;
  const freeTb = Math.max(0, totalTb - usedTb);
  const baseMs = data.reportedAt ? new Date(data.reportedAt).getTime() : data.nowMs;
  const reportedMs = data.reportedAt ? new Date(data.reportedAt).getTime() : null;
  const staleHours = reportedMs != null ? (data.nowMs - reportedMs) / 3_600_000 : null;
  const tolerance = pools[0]?.faultTolerance ?? 1;
  const raidLabel = pools[0]?.raidType ?? "RAID";
  const maxThr = Math.max(1, Math.min(12, Math.floor(totalTb)));

  const [thr, setThr] = useState(() => Math.min(maxThr, Math.round((data.lowSpaceThresholdGb / 1024) * 10) / 10));
  // ค่ารายวันในช่วง 12 เดือนล่าสุด → พิกัดเป็นเดือนเทียบวันรายงาน (0 = วันนี้, -12 = ปีก่อน)
  const hist = useMemo(
    () =>
      (data.history ?? [])
        .map((h) => ({ m: (new Date(h.day).getTime() - baseMs) / MONTH_MS, used: h.usedGb / 1024 }))
        .filter((h) => Number.isFinite(h.m) && h.m >= -12 && h.m <= 0)
        .sort((a, b) => a.m - b.m),
    [data.history, baseMs],
  );
  const enoughHistory = hist.length >= MIN_HISTORY_DAYS;
  // อัตราโตจริง (TB/เดือน) — ความชันแบบกำลังสองน้อยที่สุดของค่ารายวัน
  const fittedRate = useMemo(() => {
    if (hist.length < MIN_HISTORY_DAYS) return null;
    const n = hist.length, mx = hist.reduce((a, h) => a + h.m, 0) / n, my = hist.reduce((a, h) => a + h.used, 0) / n;
    const num = hist.reduce((a, h) => a + (h.m - mx) * (h.used - my), 0), den = hist.reduce((a, h) => a + (h.m - mx) ** 2, 0);
    return den > 0 ? num / den : null;
  }, [hist]);
  const [rate, setRate] = useState(() => (fittedRate != null && fittedRate > 0.05 ? Math.min(1.5, Math.round(fittedRate * 20) / 20) : 0.35));
  const [calcOpen, setCalcOpen] = useState(false);
  const [sim, setSim] = useState(false);
  const [over, setOver] = useState<Record<number, BayState>>({});
  const [pct, setPct] = useState(0);
  const [tip, setTip] = useState<{ slot: number; x: number; y: number } | null>(null);
  const [hl, setHl] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  const [intro, setIntro] = useState(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rackRef = useRef<SVGSVGElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const lbRef = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  const [chartBox, chartW] = useWidth(560);
  const [thermBox, thermW] = useWidth(440);
  const [evBox, evW] = useWidth(440);

  // นับตัวเลขพื้นที่เหลือจาก 0 ตอนเปิดหน้า (ปิดเองเมื่อผู้ใช้ตั้งลดการเคลื่อนไหว)
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      const id = requestAnimationFrame(() => {
        setShown(freeTb);
        setIntro(false);
      });
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1300);
      setShown(freeTb * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const off = setTimeout(() => setIntro(false), 2400);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(off);
    };
  }, [freeTb]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const bays: Bay[] = useMemo(() => {
    const out: Bay[] = [];
    for (let s = 1; s <= bayCount; s++) {
      const disk = data.disks.find((d) => d.slot === s) ?? null;
      const real: BayState = disk ? (disk.health as DiskHealth) : "empty";
      const st = disk && over[s] ? over[s] : real;
      out.push({ slot: s, st, disk, temp: st === "rebuild" ? 31 : disk?.temperatureC ?? null });
    }
    return out;
  }, [bayCount, data.disks, over]);

  const inst = bays.filter((b) => b.st !== "empty").length;
  const fails = bays.filter((b) => b.st === "fail").length;
  const rebuilding = bays.some((b) => b.st === "rebuild");
  const warnDisks = bays.some((b) => b.st === "warn");
  const array: "ok" | "degraded" | "lost" = fails > tolerance ? "lost" : fails > 0 || rebuilding || (!sim && Object.keys(over).length === 0 && data.health === "degraded") ? "degraded" : "ok";
  const level: "low" | "watch" | "ok" = freeTb < thr ? "low" : freeTb < thr * 2 ? "watch" : "ok";

  let tone: Tone = "ok", label = "ทุกอย่างปกติ", msg = "";
  if (array === "lost") {
    tone = "crit"; label = "ข้อมูลหาย";
    msg = `ดิสก์พังเกินที่ ${raidLabel} รับไหว (ทนได้ ${tolerance} ลูก) — ต้องกู้จาก backup`;
  } else if (array === "degraded") {
    tone = "warn"; label = rebuilding ? "กำลังสร้างข้อมูลใหม่" : "ระบบไม่ปกติ";
    msg = rebuilding ? "กำลังสร้างข้อมูลลงดิสก์ใหม่ — ห้ามมีดิสก์พังเพิ่มจนกว่าจะเสร็จ" : fails > 0 ? `ดิสก์พัง ${fails} ลูก ข้อมูลยังอยู่แต่ไม่มีที่ป้องกันเหลือแล้ว — เปลี่ยนดิสก์โดยเร็ว` : data.reasons.join(" · ") || "NAS แจ้งว่ามีส่วนที่ผิดปกติ";
  } else if (level === "low") {
    tone = "crit"; label = "พื้นที่ต่ำกว่าเกณฑ์";
    msg = `พื้นที่เหลือ ${f1(freeTb)} TB ต่ำกว่าเกณฑ์เตือน ${f1(thr)} TB`;
  } else if (level === "watch" || warnDisks) {
    tone = "warn"; label = warnDisks ? "ดิสก์มีข้อควรเฝ้าระวัง" : "ใกล้ถึงเกณฑ์เตือน";
  }
  if (freshness && (freshness.level === "late" || freshness.level === "offline")) {
    // มีแถบความสดของข้อมูลบอกรายละเอียดแล้ว — ที่นี่เปลี่ยนแค่ป้ายสถานะ ไม่ขึ้นแถบเตือนซ้ำ (แถบเตือนเก็บไว้ให้เรื่องดิสก์/พื้นที่)
    tone = tone === "crit" ? "crit" : "warn";
    label = freshness.level === "late" ? "ข้อมูลล่าช้า" : "ข้อมูลไม่สด";
  } else if (!freshness && staleHours != null && staleHours > STALE_HOURS) {
    tone = tone === "crit" ? "crit" : "warn";
    label = "ข้อมูลไม่สด";
    msg = `ไม่ได้รับรายงานจาก NAS มา ${Math.round(staleHours)} ชั่วโมงแล้ว ตัวเลขด้านล่างอาจไม่ตรงปัจจุบัน`;
  }

  // ───── ตัวเครื่อง ─────
  const L = layoutFor(narrow, bayCount);

  function onHover(slot: number | null, el?: Element) {
    setHl(slot);
    if (slot == null || !el || !stageRef.current) { setTip(null); return; }
    const r = el.getBoundingClientRect(), sr = stageRef.current.getBoundingClientRect();
    setTip({ slot, x: r.left - sr.left + r.width / 2, y: r.top - sr.top - 10 });
  }
  function clickBay(slot: number) {
    if (!sim) return;
    const b = bays[slot - 1];
    if (b.st === "ok" || b.st === "warn") setOver((o) => ({ ...o, [slot]: "fail" }));
    else if (b.st === "fail") setOver((o) => ({ ...o, [slot]: "ok" }));
  }
  function swapDisk() {
    const b = bays.find((x) => x.st === "fail");
    if (!b) return;
    setOver((o) => ({ ...o, [b.slot]: "rebuild" }));
    setPct(0);
    if (timer.current) clearInterval(timer.current);
    let p = 0;
    timer.current = setInterval(() => {
      p += 1.3;
      if (p >= 100) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setPct(0);
        setOver((o) => ({ ...o, [b.slot]: "ok" }));
      } else setPct(p);
    }, 90);
  }
  function resetLab() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPct(0); setOver({}); setSim(false); setThr(Math.min(maxThr, Math.round((data.lowSpaceThresholdGb / 1024) * 10) / 10)); setRate(0.35);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerType !== "mouse" || !stageRef.current || !rackRef.current) return;
    const r = stageRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    rackRef.current.style.setProperty("--ry", `${(x * 6).toFixed(2)}deg`);
    rackRef.current.style.setProperty("--rx", `${(-y * 4).toFixed(2)}deg`);
  }
  function onPointerLeave() {
    rackRef.current?.style.setProperty("--ry", "0deg");
    rackRef.current?.style.setProperty("--rx", "0deg");
  }

  // ───── ขีดเกณฑ์ลากได้ ─────
  const notchPct = ((totalTb - thr) / totalTb) * 100;
  useEffect(() => {
    // กันป้ายเกณฑ์ล้นขอบแถบด้านซ้าย/ขวา
    const lb = lbRef.current, bar = barRef.current;
    if (!lb || !bar) return;
    lb.style.setProperty("--sx", "0px");
    const br = bar.getBoundingClientRect(), lr = lb.getBoundingClientRect();
    if (lr.right > br.right) lb.style.setProperty("--sx", `${br.right - lr.right}px`);
    else if (lr.left < br.left) lb.style.setProperty("--sx", `${br.left - lr.left}px`);
  }, [thr, narrow]);
  function dragTo(clientX: number) {
    const bar = barRef.current;
    if (!bar) return;
    const r = bar.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    setThr(Math.round(Math.max(0.5, Math.min(maxThr, totalTb * (1 - frac))) * 10) / 10);
  }

  // ───── กราฟแนวโน้ม: เส้นทึบ = ค่าจริงรายวัน · เส้นประ = คาดการณ์จากอัตราที่เลือก ─────
  const chart = (() => {
    const ml = 14, mr = 14, mt = 16, mb = 30;
    const W = Math.max(260, chartW), H = Math.round(Math.max(210, Math.min(260, W * 0.39))), pw = W - ml - mr, ph = H - mt - mb;
    const X = (m: number) => ml + ((m + 12) / 36) * pw;
    const Y = (v: number) => mt + (1 - v / totalTb) * ph;
    const thrV = totalTb - thr;
    const pts: [number, number][] = hist.map((h) => [X(h.m), Y(h.used)]);
    if (!pts.length || pts[pts.length - 1][0] < X(0)) pts.push([X(0), Y(usedTb)]);
    const line = pts.map((p) => `${p[0]},${p[1]}`).join(" ");
    const x0 = pts[0][0];
    const end = Math.min(24, (totalTb - usedTb) / rate);
    const mc = (thrV - usedTb) / rate;
    let big: React.ReactNode, sub: string, cross: { ax: number; ay: number; text: string; aEnd: boolean } | null = null;
    if (freeTb < thr) { big = "ต่ำกว่าเกณฑ์แล้ว"; sub = "พื้นที่เหลือน้อยกว่าที่ตั้งเตือนไว้"; }
    else if (mc <= 24) {
      const cd = addMonths(baseMs, mc), ax = X(mc);
      big = <>~{Math.round(mc)}<small>เดือน</small></>;
      sub = `ถึงเกณฑ์เตือนราว ${fmtMonth.format(cd)}`;
      cross = { ax, ay: Y(thrV), text: fmtMonth.format(cd), aEnd: ax > W - 120 };
    } else if (mc > 120) { big = "ไม่มีแนวโน้ม"; sub = "ที่อัตรานี้พื้นที่ไม่ถึงเกณฑ์เตือน"; }
    else { big = <>~{Math.round(mc)}<small>เดือน</small></>; sub = "ถึงเกณฑ์เตือนช้ากว่า 2 ปี"; }
    const ticks: [number, "start" | "middle" | "end"][] = W < 420 ? [[-12, "start"], [0, "middle"], [24, "end"]] : [[-12, "start"], [0, "middle"], [12, "middle"], [24, "end"]];
    const svg = (
      <svg className="nx-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="กราฟการใช้พื้นที่ย้อนหลังและคาดการณ์">
        <defs>
          <linearGradient id="nx-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--nx-text)" }} stopOpacity="0.2" />
            <stop offset="1" style={{ stopColor: "var(--nx-text)" }} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 10, 20, 30].filter((v) => v < totalTb).map((v) => <path key={v} className="nx-cgrid" d={`M${ml} ${Y(v)}H${W - mr}`} />)}
        {pts.length > 1 && <polygon points={`${line} ${X(0)},${Y(0)} ${x0},${Y(0)}`} fill="url(#nx-area)" />}
        {pts.length > 1 && <polyline className="nx-hist" points={line} />}
        <circle cx={X(0)} cy={Y(usedTb)} r={4} style={{ fill: "var(--nx-text)" }} />
        <path className="nx-cap" d={`M${ml} ${Y(totalTb)}H${W - mr}`} />
        <text className="nx-ax" x={ml} y={Y(totalTb) - 6}>ความจุ {f1(totalTb)} TB</text>
        <path className="nx-thr" d={`M${ml} ${Y(thrV)}H${W - mr}`} />
        <text className="nx-ax" x={ml} y={Y(thrV) + 15} style={{ fill: "var(--nx-crit)" }}>เกณฑ์เตือน</text>
        <path className="nx-proj" d={`M${X(0)} ${Y(usedTb)}L${X(end)} ${Y(usedTb + rate * end)}`} />
        {cross && (
          <>
            <circle className="nx-halo" cx={cross.ax} cy={cross.ay} r={13} />
            <circle className="nx-dot" cx={cross.ax} cy={cross.ay} r={5} />
            <text className="nx-crosst" x={cross.ax + (cross.aEnd ? -16 : 16)} y={cross.ay - 14} textAnchor={cross.aEnd ? "end" : "start"}>{cross.text}</text>
          </>
        )}
        {ticks.map(([t, anchor]) => (
          <text key={t} className="nx-ax" x={X(t)} y={H - 8} textAnchor={anchor} style={t === 0 ? { fill: "var(--nx-text)" } : undefined}>
            {t === 0 ? "วันนี้" : fmtShort.format(addMonths(baseMs, t))}
          </text>
        ))}
      </svg>
    );
    return { svg, big, sub };
  })();

  // ───── RAID ─────
  const capDisks = bays.filter((b) => b.st !== "empty");
  const rows = 5;
  const raidTitle = array === "lost" ? "ข้อมูลหาย" : array === "degraded" ? (rebuilding ? "กำลังฟื้นคืน" : "เสื่อมสภาพ") : "ปลอดภัย";
  const raidNote = array === "lost" ? `พังเกิน ${tolerance} ลูก — สร้างข้อมูลคืนไม่ได้อีก`
    : array === "degraded" ? (rebuilding ? "แถบเหลืองคือข้อมูลที่สร้างคืนแล้วจากดิสก์ที่เหลือ" : "ข้อมูลของลูกที่พังยังอ่านได้ เพราะคำนวณจากลูกที่เหลือ")
    : tolerance > 0 ? `แถบสว่างคือพาริตี กระจายไปทุกลูก — พังได้ ${tolerance} ลูกโดยไม่เสียข้อมูล` : "ไม่มีพาริตี — ดิสก์ลูกใดพังข้อมูลหาย";

  // ───── การ์ดวอลุ่ม: ช่องละ 1 TB (ถ้าเกิน 60 ช่อง ขยายหน่วยต่อช่อง) ─────
  const vol = volumes[0] ?? null;
  const pool0 = pools[0] ?? null;
  const cellUnit = Math.max(1, Math.ceil(totalTb / 60));
  const cellCount = Math.max(1, Math.ceil(totalTb / cellUnit));
  const cells = Array.from({ length: cellCount }, (_, i) => {
    const from = i * cellUnit;
    return { f: Math.max(0, Math.min(1, (usedTb - from) / cellUnit)), zone: from + cellUnit > totalTb - thr };
  });

  // ───── การ์ดอุณหภูมิ ─────
  const temps = bays.filter((b) => b.st !== "empty" && b.temp != null) as (Bay & { temp: number })[];
  const hottest = temps.reduce<(Bay & { temp: number }) | null>((m, b) => (!m || b.temp > m.temp ? b : m), null);
  const hotCount = temps.filter((b) => b.temp > 45).length;
  const therm = (() => {
    const W = Math.max(260, thermW), tight = W < 420, ml = 30, mr = tight ? 58 : 70, mt = 8, rowH = 28, pw = W - ml - mr, H = mt + rowH * temps.length + 34;
    const X = (c: number) => ml + ((Math.max(20, Math.min(65, c)) - 20) / 45) * pw;
    const bottom = mt + rowH * temps.length;
    const ticks = W < 380 ? [20, 45, 55, 65] : [20, 30, 40, 45, 55, 65];
    return (
      <svg className="nx-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`อุณหภูมิดิสก์ ${temps.map((b) => `ช่อง ${b.slot} ${b.temp} องศา`).join(" ")}`}>
        <rect x={X(20)} y={mt} width={X(45) - X(20)} height={bottom - mt} rx={8} style={{ fill: "var(--nx-ok)", fillOpacity: 0.07 }} />
        <rect x={X(45)} y={mt} width={X(55) - X(45)} height={bottom - mt} style={{ fill: "var(--nx-warn)", fillOpacity: 0.1 }} />
        <rect x={X(55)} y={mt} width={X(65) - X(55)} height={bottom - mt} rx={8} style={{ fill: "var(--nx-crit)", fillOpacity: 0.12 }} />
        {!tight && <text className="nx-ax" x={(X(45) + X(55)) / 2} y={mt + 14} textAnchor="middle" style={{ fill: "var(--nx-warn)" }}>เฝ้าดู</text>}
        {!tight && <text className="nx-ax" x={(X(55) + X(65)) / 2} y={mt + 14} textAnchor="middle" style={{ fill: "var(--nx-crit)" }}>ร้อนเกิน</text>}
        {temps.map((b, i) => {
          const y = mt + rowH * i + rowH / 2, c = TONE[tempTone(b.temp)];
          return (
            <g key={b.slot}>
              <text className="nx-ax" x={6} y={y + 4}>{b.slot}</text>
              <path d={`M${X(20)} ${y}H${X(b.temp)}`} strokeWidth={2} strokeLinecap="round" style={{ stroke: c, strokeOpacity: 0.4 }} />
              <circle cx={X(b.temp)} cy={y} r={9} style={{ fill: c, fillOpacity: 0.18 }} />
              <circle cx={X(b.temp)} cy={y} r={4} style={{ fill: c }} />
              <text className="nx-crosst" x={tight ? W - 4 : X(b.temp) + 16} y={y + 4} textAnchor={tight ? "end" : "start"}>{b.temp} °C</text>
            </g>
          );
        })}
        {ticks.map((c) => <text key={c} className="nx-ax" x={X(c)} y={H - 8} textAnchor="middle">{c}°</text>)}
      </svg>
    );
  })();

  // ───── การ์ด SMART: ชั่วโมงใช้งานเทียบอายุประกัน (SSD ใช้อายุคงเหลือ % ที่ DSM ประเมิน) ─────
  const warrantyYears = data.diskWarrantyYears ?? 3;
  const smartDisks = bays.filter((b) => b.disk);
  const anyHours = smartDisks.some((b) => b.disk?.powerOnHours != null || b.disk?.remainLifePct != null);
  const smartBad = smartDisks.filter((b) => b.st === "warn" || b.st === "fail").length;

  // ───── การ์ดเหตุการณ์ 30 วัน ─────
  const evSince = baseMs - 30 * 86_400_000;
  const events = (data.events ?? [])
    .map((e) => ({ ...e, ms: new Date(e.at).getTime() }))
    .filter((e) => Number.isFinite(e.ms) && e.ms >= evSince && e.ms <= baseMs + 86_400_000)
    .sort((a, b) => b.ms - a.ms);
  const evLine = (() => {
    const pts30 = (data.history ?? []).map((h) => ({ ms: new Date(h.day).getTime(), used: h.usedGb / 1024 })).filter((h) => h.ms >= evSince && h.ms <= baseMs).sort((a, b) => a.ms - b.ms);
    if (pts30.length < 2 && events.length === 0) return null;
    const W = Math.max(260, evW), H = 110, m = 14;
    const X = (ms: number) => m + ((ms - evSince) / (baseMs - evSince)) * (W - 2 * m);
    const lo = Math.min(...pts30.map((p) => p.used), usedTb), hi = Math.max(...pts30.map((p) => p.used), usedTb);
    const Y = (u: number) => (hi - lo < 0.05 ? 50 : 24 + ((hi - u) / (hi - lo)) * 46);
    const yAt = (ms: number) => {
      if (pts30.length === 0) return 50;
      const near = pts30.reduce((a, p) => (Math.abs(p.ms - ms) < Math.abs(a.ms - ms) ? p : a));
      return Y(near.used);
    };
    const line = pts30.map((p) => `${X(p.ms)},${Y(p.used)}`).join(" ");
    return (
      <svg className="nx-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="เส้นเวลาเหตุการณ์ 30 วัน">
        <defs>
          <linearGradient id="nx-ev" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--nx-text)" }} stopOpacity="0.16" />
            <stop offset="1" style={{ stopColor: "var(--nx-text)" }} stopOpacity="0" />
          </linearGradient>
        </defs>
        {pts30.length > 1 && <polygon points={`${line} ${X(pts30[pts30.length - 1].ms)},${H - 22} ${X(pts30[0].ms)},${H - 22}`} fill="url(#nx-ev)" />}
        {pts30.length > 1 && <polyline className="nx-hist" style={{ strokeWidth: 2 }} points={line} />}
        {pts30.length < 2 && <path className="nx-cgrid" d={`M${m} 50H${W - m}`} />}
        {events.map((e, i) => {
          const x = X(e.ms), y = yAt(e.ms), c = TONE[e.tone];
          return (
            <g key={i}>
              <path d={`M${x} ${y}V${H - 22}`} strokeDasharray="2 4" style={{ stroke: c, strokeOpacity: 0.45 }} />
              <circle cx={x} cy={y} r={11} style={{ fill: c, fillOpacity: 0.2 }} />
              <circle cx={x} cy={y} r={4.5} style={{ fill: c }} />
            </g>
          );
        })}
        <text className="nx-ax" x={m} y={H - 6}>30 วันก่อน</text>
        <text className="nx-ax" x={W - m} y={H - 6} textAnchor="end" style={{ fill: "var(--nx-text)" }}>วันนี้</text>
      </svg>
    );
  })();

  // ───── ขยายความจุ: เติมดิสก์ขนาดเท่าลูกใหญ่สุดลงช่องว่างแรก ─────
  const firstEmpty = bays.findIndex((b) => b.st === "empty");
  const raidKey = pool0 ? RAID_KEY[pool0.deviceType] : undefined;
  const poolSizes = data.disks.filter((d) => !pool0 || pool0.diskSlots.includes(d.slot)).map((d) => d.nominalTb);
  const addTb = poolSizes.length ? Math.max(...poolSizes) : 0;
  const expand = (() => {
    if (firstEmpty < 0 || !raidKey || !addTb || sim) return null;
    const now = calcRaid(raidKey, poolSizes), next = calcRaid(raidKey, [...poolSizes, addTb]);
    if (!now.ok || !next.ok) return null;
    const col = firstEmpty % L.cols, row = Math.floor(firstEmpty / L.cols);
    const x = L.x0 + col * (L.bw + L.gx), y = L.y0 + row * (L.bh + L.gy);
    return {
      slot: firstEmpty + 1,
      box: { left: `${(x / L.vw) * 100}%`, top: `calc((100% - ${STAGE_PAD}px) * ${y / L.vh})`, width: `${(L.bw / L.vw) * 100}%`, height: `calc((100% - ${STAGE_PAD}px) * ${L.bh / L.vh})` },
      usable: tbToTib(next.usable),
      gain: tbToTib(next.usable - now.usable),
    };
  })();

  const hoverBay = tip ? bays[tip.slot - 1] : null;
  const usedPct = totalTb > 0 ? Math.round((usedTb / totalTb) * 100) : 0;
  const gapTb = freeTb - thr;
  const canSwap = fails === 1 && !rebuilding;
  const style = (i: number): CssVars => ({ "--i": i });
  const rv = "nx-rv";

  return (
    <div className="nasx">
      <NxFx />
      <div className={`nx-wrap nxn${intro ? " nx-intro" : ""}${level === "low" ? " nx-pulse" : ""}`} style={{ "--nx-tone": TONE[tone] } as CssVars}>
        <header className={`nx-top ${rv}`} style={style(0)}>
          <div>
            <p className="nx-name">{data.name ?? data.model}</p>
            <p className="nx-meta">{data.model}{data.dsmVersion ? ` · DSM ${data.dsmVersion}` : ""} · อัปเดต {data.reportedAt ? formatDateTime(data.reportedAt) : "ยังไม่มีเวลารายงาน"}</p>
          </div>
          <p className="nx-pill" role="status">{label}</p>
        </header>

        {freshness && (
          <section className={`nxnf ${freshness.level} ${rv}`} style={style(0)} aria-label="ความสดของข้อมูล NAS">
            <div className="nxnf-head">
              <span className={`nxnf-pill ${freshness.level}`}><i aria-hidden="true" />{freshness.pill}</span>
              <div className="nxnf-when"><b>{freshness.when}{freshness.age && <em>{freshness.age}</em>}</b><span>{freshness.sub}</span></div>
            </div>
            <ol className="nxnf-path" aria-label="เส้นทางของข้อมูล">
              {freshness.steps.map((s) => (
                <li key={s.title} className={s.state}>
                  <span className="nxnf-mark" aria-hidden="true">{s.state === "ok" ? "✓" : s.state === "bad" ? "✕" : "?"}</span>
                  <b>{s.title}<span className="nxnf-sr"> — {s.state === "ok" ? "ปกติ" : s.state === "bad" ? "มีปัญหา" : "ไม่ทราบ"}</span></b>
                  <small>{s.detail}</small>
                </li>
              ))}
            </ol>
            {freshness.fix && <p className="nxnf-fix"><b>{freshness.fix[0]}</b> — {freshness.fix[1]}</p>}
          </section>
        )}

        {msg && <div className="nx-banner" role="alert" style={{ "--bc": TONE[tone] } as CssVars}>{msg}</div>}

        <section className={`nx-hero ${rv}`} style={style(1)} aria-labelledby="nx-hk">
          <p className="nx-k" id="nx-hk">พื้นที่เหลือ</p>
          <p className={`nx-num${level === "low" ? " low" : level === "watch" ? " watch" : ""}`}><b>{f1(shown)}</b><span>TB</span></p>
          <p className="nx-sub">จากทั้งหมด <b>{f1(totalTb)} TB</b> · ใช้ไปแล้ว <b>{f1(usedTb)} TB</b> ({usedPct}%)</p>
          <p className="nx-gap">{gapTb >= 0 ? `ห่างเกณฑ์เตือนอีก ${f1(gapTb)} TB` : `ต่ำกว่าเกณฑ์เตือนอยู่ ${f1(-gapTb)} TB`}</p>
          <div className="nx-barbox">
            <div className="nx-bar" ref={barRef}>
              <div className="nx-zone" style={{ width: `${100 - notchPct}%` }} />
              <div className="nx-fill" style={{ width: `${totalTb > 0 ? (usedTb / totalTb) * 100 : 0}%` }} />
              <div
                className="nx-notch"
                style={{ left: `${notchPct}%` }}
                aria-hidden="true"
                onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); }}
                onPointerMove={(e) => { if (dragging.current) dragTo(e.clientX); }}
                onPointerUp={() => { dragging.current = false; }}
                onPointerCancel={() => { dragging.current = false; }}
              >
                <span className="nx-lb" ref={lbRef}>เตือนที่ {f1(thr)} TB</span>
                <span className="nx-ln" />
              </div>
            </div>
          </div>
          <div className="nx-ctl">
            <label htmlFor="nx-thr"><span>เกณฑ์เตือนเมื่อเหลือต่ำกว่า (ลากขีดบนแถบก็ได้ · ปรับเพื่อดูเท่านั้น ยังไม่บันทึก)</span><b>{f1(thr)} TB</b></label>
            <input id="nx-thr" type="range" min={0.5} max={maxThr} step={0.1} value={thr} onChange={(e) => setThr(+e.target.value)} />
          </div>
        </section>

        <section className={`nx-stagewrap ${rv}`} style={style(2)} aria-label="ตัวเครื่อง NAS">
          <div className="nx-stage" ref={stageRef} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
            <svg className="nx-rack" ref={rackRef} viewBox={`0 0 ${L.vw} ${L.vh}`} role="img" aria-label={`ภาพหน้าเครื่อง NAS ${bayCount} ช่อง`}>
              <defs>
                <linearGradient id="nx-ti" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#454952" /><stop offset="0.06" stopColor="#363a42" /><stop offset="0.55" stopColor="#1e2025" /><stop offset="1" stopColor="#131518" /></linearGradient>
                <linearGradient id="nx-edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity="0.5" /><stop offset="0.15" stopColor="#ffffff" stopOpacity="0.08" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></linearGradient>
                <linearGradient id="nx-tray-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a2d34" /><stop offset="1" stopColor="#191b1f" /></linearGradient>
              </defs>
              <rect x={L.chX} y={L.chY} width={L.chW} height={L.chH} rx={20} fill="url(#nx-ti)" />
              <rect x={L.chX + 0.75} y={L.chY + 0.75} width={L.chW - 1.5} height={L.chH - 1.5} rx={19.5} fill="none" stroke="url(#nx-edge)" strokeWidth={1.5} />
              <text className="nx-plate" x={L.chX + L.chW / 2} y={L.chY + 27} textAnchor="middle">{(data.model.split(" ")[0] || "NAS").toUpperCase()}</text>
              {bays.map((b, i) => <BayG key={b.slot} b={b} i={i} L={L} pct={pct} onHover={onHover} onClick={clickBay} />)}
            </svg>
            <div className="nx-glow" aria-hidden="true" />
            {expand && (
              <>
                <button type="button" className="nx-addcap" style={expand.box} aria-expanded={calcOpen} onClick={() => setCalcOpen((v) => !v)}>
                  + ขยายความจุ<br />ช่อง {expand.slot}
                </button>
                {calcOpen && (
                  <div className="nx-calcbox" role="status" style={{ left: `calc(${expand.box.left} + ${expand.box.width} / 2)`, top: expand.box.top }}>
                    <b>เติมดิสก์ {addTb} TB อีก 1 ลูก</b>
                    <br />
                    {raidLabel} ใช้ได้ราว <b>{f1(expand.usable)} TB</b> (เพิ่ม ~{f1(expand.gain)} TB) · ค่าประมาณก่อนหักระบบไฟล์
                    <br />
                    <a href="/tools/raid-calculator">เปิดเครื่องคำนวณ RAID →</a>
                  </div>
                )}
              </>
            )}
            <div className={`nx-tip${tip && hoverBay ? " on" : ""}`} role="tooltip" style={tip ? { left: tip.x, top: tip.y } : undefined}>
              {hoverBay && (hoverBay.st === "empty" ? (
                <><b>ช่อง {hoverBay.slot}</b><br /><span className="m">ว่าง — ใส่ดิสก์ได้อีก {bayCount - inst} ช่อง</span></>
              ) : hoverBay.st === "fail" ? (
                <><b>ช่อง {hoverBay.slot} · ล้มเหลว</b><br /><span className="m">{hoverBay.disk?.model ?? "ดิสก์"}</span></>
              ) : hoverBay.st === "rebuild" ? (
                <><b>ดิสก์ใหม่</b><br /><span className="m">สร้างข้อมูลคืน {Math.round(pct)}%</span></>
              ) : (
                <><b>{[hoverBay.disk?.vendor, hoverBay.disk?.model].filter(Boolean).join(" ") || "ดิสก์"}</b><br /><span className="m">{hoverBay.disk?.nominalTb} TB (DSM {formatGib(hoverBay.disk?.sizeGb)}) · {hoverBay.temp != null ? `${hoverBay.temp} °C` : "ไม่มีอุณหภูมิ"} · SMART {hoverBay.disk?.smartStatus ?? "ไม่ทราบ"}</span></>
              ))}
            </div>
          </div>
          <p className="nx-caption"><b>{inst} / {bayCount}</b> ช่อง · {raidLabel} · ทนดิสก์พังได้ {tolerance} ลูก{sim ? " · กดช่องเพื่อทำให้ดิสก์พัง" : ""}</p>
          <div className="nx-bench" role="group" aria-label="ห้องทดลอง">
            <span className="nx-seg" role="group" aria-label="โหมด">
              <button type="button" aria-pressed={!sim} onClick={() => setSim(false)}>ดูสถานะ</button>
              <button type="button" aria-pressed={sim} onClick={() => setSim(true)}>ทดลองดิสก์พัง</button>
            </span>
            <button type="button" className="nx-chip" disabled={!canSwap} onClick={swapDisk}>ใส่ดิสก์ใหม่</button>
            <button type="button" className="nx-chip" onClick={resetLab}>คืนค่า</button>
          </div>
        </section>

        <section className={`nx-cards ${rv}`} style={style(3)}>
          <article className="nx-card nxn-tr" aria-labelledby="nx-tr">
            <h2 id="nx-tr">แนวโน้มการใช้พื้นที่</h2>
            <p className="nx-big" aria-live="polite">{chart.big}</p>
            <p className="nx-note">{chart.sub}</p>
            <div ref={chartBox}>{chart.svg}</div>
            <div className="nx-ctl" style={{ width: "100%" }}>
              <label htmlFor="nx-rate"><span>{fittedRate != null ? `อัตราโตจากข้อมูลจริง ~${fittedRate.toFixed(2)} TB/เดือน · ลองปรับได้` : "สมมติว่าข้อมูลโตต่อเดือน"}</span><b>+{rate.toFixed(2)} TB</b></label>
              <input id="nx-rate" type="range" min={0.05} max={1.5} step={0.05} value={rate} onChange={(e) => setRate(+e.target.value)} />
            </div>
            {!enoughHistory && <p className="nx-note">กำลังเก็บข้อมูลจริง {hist.length} / {MIN_HISTORY_DAYS} วัน — ระหว่างนี้เส้นประคือการคาดการณ์จากอัตราที่เลือกเอง</p>}
          </article>
          <article className="nx-card nxn-rd" aria-labelledby="nx-rd">
            <h2 id="nx-rd">{raidLabel} · การป้องกัน</h2>
            <p className="nx-big">{raidTitle}</p>
            <p className="nx-note">{raidNote}</p>
            <div className="nx-caps">
              {capDisks.map((b, c) => {
                const par = tolerance >= 1 && /RAID [56]|SHR/i.test(raidLabel);
                const pr = (rows - 1 - c) % rows;
                const pr2 = (pr + 1) % rows;
                const bad = b.st === "fail" || b.st === "rebuild";
                return (
                  <div key={b.slot} className={`nx-capcol${bad ? " fail" : ""}`}>
                    <div className="nx-capsule">
                      {Array.from({ length: rows }, (_, r) => {
                        const isP = par && b.st !== "fail" && b.st !== "rebuild" && (r === pr || (tolerance >= 2 && r === pr2));
                        const rb = b.st === "rebuild" && pct > (rows - 1 - r) * (100 / rows);
                        return <i key={r} className={`nx-segb${isP ? " p" : ""}${rb ? " rb" : ""}`} />;
                      })}
                    </div>
                    <span>{b.st === "fail" ? "—" : b.slot}</span>
                  </div>
                );
              })}
            </div>
            <p className="nx-lgd"><span><i className="nx-dp" />พาริตี</span><span><i className="nx-dd" />ข้อมูล</span><span><i className="nx-dx" />ดิสก์ที่พัง</span></p>
          </article>
        </section>

        <section className={`nx-cards3 ${rv}`} style={style(4)}>
          <article className="nx-card nxn-s3" aria-labelledby="nx-vl">
            <h2 id="nx-vl">{vol?.name ?? "วอลุ่ม"}{vol?.fsType ? ` · ${vol.fsType}` : ""}</h2>
            <p className="nx-big">{f1(usedTb)}<small>จาก {f1(totalTb)} TB</small></p>
            <p className="nx-note">หนึ่งช่องคือ {cellUnit} TB · ช่องลายแดงคือเขตเตือน {f1(thr)} TB สุดท้าย</p>
            <div className="nx-cells" role="img" aria-label={`ใช้แล้ว ${f1(usedTb)} จาก ${f1(totalTb)} TB`}>
              {cells.map((c, i) => <i key={i} className={`nx-cell${c.zone && c.f < 1 ? " z" : ""}${c.f >= 1 ? " full" : ""}`} style={{ "--f": `${c.f * 100}%`, "--i": i } as CssVars} />)}
            </div>
            <p className="nx-lgd">
              <span><i className="nx-dp" />ใช้แล้ว</span><span><i className="nx-dd" />ว่าง</span><span><i className="nx-dz" />เขตเตือน</span>
              {pool0 && <span className={`nx-okdot${pool0.ok && vol?.ok !== false ? "" : " bad"}`}>{pool0.name} · {pool0.raidType} · {pool0.ok && vol?.ok !== false ? "ปกติ" : "ผิดปกติ"}</span>}
            </p>
          </article>

          <article className="nx-card nxn-s3" aria-labelledby="nx-tm">
            <h2 id="nx-tm">อุณหภูมิดิสก์</h2>
            {hottest ? (
              <>
                <p className="nx-big">{hottest.temp}°<small>สูงสุด · ช่อง {hottest.slot}</small></p>
                <p className="nx-note">{hotCount === 0 ? "ทุกลูกอยู่ในช่วงปกติ (ไม่เกิน 45 °C)" : `${hotCount} ลูกร้อนกว่า 45 °C — ตรวจการระบายอากาศ`}</p>
                <div ref={thermBox}>{therm}</div>
              </>
            ) : (
              <div className="nx-note" ref={thermBox}>NAS ไม่ได้ส่งอุณหภูมิดิสก์มา</div>
            )}
          </article>

          <article className="nx-card nxn-s3" aria-labelledby="nx-sm">
            <h2 id="nx-sm">สุขภาพดิสก์ (SMART)</h2>
            <p className="nx-big">{smartBad === 0 ? "ดี" : "ควรตรวจ"}<small>{smartBad === 0 ? `ทั้ง ${smartDisks.length} ลูก` : `${smartBad} จาก ${smartDisks.length} ลูก`}</small></p>
            <p className="nx-note">
              {anyHours ? `วงแหวนคือชั่วโมงใช้งานเทียบอายุประกัน ${warrantyYears} ปี · SSD ใช้อายุคงเหลือที่ DSM ประเมิน` : "ยังไม่มีชั่วโมงใช้งาน — รอสคริปต์บน NAS รุ่นที่อ่าน SMART"}
            </p>
            <div className="nx-rings">
              {smartDisks.map((b, i) => {
                const d = b.disk!;
                const r = 24, C = 2 * Math.PI * r;
                const ssd = d.remainLifePct != null;
                const frac = ssd ? d.remainLifePct! / 100 : d.powerOnHours != null ? Math.min(1, d.powerOnHours / (warrantyYears * 8760)) : 0;
                const center = ssd ? `${d.remainLifePct}%` : d.powerOnHours != null ? `${f1(d.powerOnHours / 8760)} ปี` : "—";
                const over = !ssd && d.powerOnHours != null && d.powerOnHours >= warrantyYears * 8760;
                const bad = b.st === "warn" || b.st === "fail";
                return (
                  <div key={b.slot} className={`nx-ring${bad ? " bad" : over ? " over" : ""}`}>
                    <svg viewBox="0 0 64 64" aria-hidden="true">
                      <circle cx={32} cy={32} r={r} fill="none" strokeWidth={4} className="nx-ringt" />
                      {frac > 0 && <circle className="nx-arc" cx={32} cy={32} r={r} fill="none" strokeWidth={4} strokeLinecap="round" strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 32 32)" style={{ "--i": i } as CssVars} />}
                      <text x={32} y={37} textAnchor="middle" className="nx-ringn">{center}</text>
                    </svg>
                    <b>ช่อง {b.slot}</b>
                    <span>{bad ? (d.note ?? "ผิดปกติ") : ssd ? "อายุคงเหลือ" : d.powerOnHours != null ? `${(d.powerOnHours / 1000).toFixed(1)}k ชม.` : "SMART ปกติ"}</span>
                  </div>
                );
              })}
            </div>
          </article>

          <article className="nx-card nxn-ev" aria-labelledby="nx-ev">
            <h2 id="nx-ev">เหตุการณ์ 30 วัน</h2>
            <p className="nx-big">{events.length}<small>เหตุการณ์</small></p>
            <p className="nx-note">{evLine ? "เส้นคือพื้นที่ที่ใช้ จุดคือเหตุการณ์" : "เริ่มบันทึกตั้งแต่วันที่เชื่อม NAS — ยังไม่มีข้อมูลย้อนหลัง"}</p>
            <div ref={evBox}>{evLine}</div>
            {events.length > 0 && (
              <ol className="nx-evl">
                {events.slice(0, 5).map((e, i) => (
                  <li key={i} className={e.tone}><time>{formatDateTime(e.at)}</time><span>{e.text}</span></li>
                ))}
              </ol>
            )}
          </article>
        </section>

        <section className={`nxn-disks ${rv}`} style={style(5)} aria-labelledby="nx-dk">
          <ul className="nx-list">
            <h2 id="nx-dk">ดิสก์ในเครื่อง</h2>
            {bays.filter((b) => b.st !== "empty").map((b) => (
              <li key={b.slot} className={`nx-row${hl === b.slot ? " hl" : ""}`} onMouseEnter={() => setHl(b.slot)} onMouseLeave={() => setHl(null)}>
                <span className="nx-rn">{b.slot}</span>
                <span className="nx-rm">
                  <b>{[b.disk?.vendor, b.disk?.model].filter(Boolean).join(" ") || "ดิสก์"}</b>
                  <span>{b.disk?.nominalTb} TB · DSM แสดง {formatGib(b.disk?.sizeGb)} · {b.disk?.isSsd ? "SSD" : "HDD"}{b.disk?.diskType ? ` ${b.disk.diskType}` : ""}{b.disk?.note && b.st === "warn" ? ` · ${b.disk.note}` : ""}</span>
                </span>
                <span className="nx-rt">{b.temp != null ? `${b.temp} °C` : "—"}</span>
                <span className={`nx-rs${b.st === "fail" ? " crit" : b.st === "rebuild" || b.st === "warn" ? " warn" : ""}`}>
                  {b.st === "ok" ? "ปกติ" : b.st === "warn" ? "เตือน" : b.st === "fail" ? "ล้มเหลว" : "กำลังสร้างข้อมูล"}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <p className="nx-foot">
          {data.preview ? "ข้อมูลตัวอย่างโหมดพัฒนา (ยังไม่ได้เชื่อม NAS จริง) · " : ""}
          ข้อมูลจาก NAS เมื่อ {data.reportedAt ? formatDateTime(data.reportedAt) : "—"} · ตัวเลื่อนเกณฑ์/อัตราโตและโหมดทดลองดิสก์พังเป็นการลองบนหน้าจอ ไม่บันทึกและไม่แตะ NAS
        </p>
      </div>
    </div>
  );
}
