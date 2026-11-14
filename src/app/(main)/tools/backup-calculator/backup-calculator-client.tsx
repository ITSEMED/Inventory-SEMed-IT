"use client";

import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import "@/components/storage/nx-backup-calculator.css";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { FS_OVERHEAD, tbToTib, type RaidLevel } from "@/lib/storage-calc/raid";
import { BACKUP_PRESETS, DEFAULT_BACKUP_INPUT, backupUsageAt, calcBackup, recommendDrives, type BackupInput, type BackupStrategy, type BackupUsage } from "@/lib/storage-calc/backup";
import { buildRaidShareQuery } from "@/lib/storage-calc/raid-share";

/**
 * เครื่องคำนวณพื้นที่ Backup — ธีม nx แบบ B "เส้นเวลาการเติมที่เก็บ" (docs/mockups/backup-calculator-nx-minimal-b.html)
 * บน: พื้นที่ที่ต้องมี + กราฟพื้นที่ที่ใช้จริงรายเดือนจนถึงปลายแผน · ล่างซ้าย: นโยบายสำเร็จรูป + ช่องกรอก · ล่างขวา: ดิสก์ที่ควรใช้
 * สูตรทั้งหมดอยู่ที่ src/lib/storage-calc/backup.ts (calcBackup, backupUsageAt, recommendDrives) — หน้านี้ไม่คำนวณพื้นที่เอง
 * แถวคำแนะนำดิสก์และปุ่ม "ดูว่า RAID ชนิดไหนพอ" เปิดหน้าคำนวณ RAID พร้อมชุดนั้นผ่าน buildRaidShareQuery
 * หน้านี้ไม่แตะข้อมูลในระบบ: ไม่มี action ไม่มีการบันทึก
 */

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1).replace(/\.0$/, "") : n.toFixed(2).replace(/\.?0+$/, ""));

type NumKey = Exclude<keyof BackupInput, "strategy">;
/** ค่าในฟอร์มเก็บเป็นข้อความ — พิมพ์ลบจนว่างได้โดยไม่เด้งเป็น 0 แล้วค่อยแปลงตอนคำนวณ */
type Draft = Record<NumKey, string> & { strategy: BackupStrategy };

const NUM_KEYS: NumKey[] = ["sourceTb", "dailyChangePct", "annualGrowthPct", "planYears", "dailyKeep", "weeklyFulls", "monthlyFulls", "yearlyFulls", "compressionPct", "dedupeRatio", "workspacePct"];
const WHOLE_KEYS: NumKey[] = ["dailyKeep", "weeklyFulls", "monthlyFulls", "yearlyFulls"];

const toDraft = (i: BackupInput): Draft => ({ ...(Object.fromEntries(NUM_KEYS.map((k) => [k, String(i[k])])) as Record<NumKey, string>), strategy: i.strategy });
const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
function fromDraft(d: Draft): BackupInput {
  const out = { strategy: d.strategy } as BackupInput;
  for (const k of NUM_KEYS) out[k] = WHOLE_KEYS.includes(k) ? Math.floor(num(d[k])) : num(d[k]);
  return out;
}

type FieldDef = { key: NumKey; label: string; unit: string; gfsOnly?: boolean; hint?: string };
const GROUPS: { title: string; strategySwitch?: boolean; fields: FieldDef[] }[] = [
  {
    title: "ข้อมูลต้นทาง",
    fields: [
      { key: "sourceTb", label: "ขนาดข้อมูล", unit: "TB" },
      { key: "dailyChangePct", label: "เปลี่ยนแปลงต่อวัน", unit: "%" },
      { key: "annualGrowthPct", label: "ข้อมูลโตต่อปี", unit: "%" },
      { key: "planYears", label: "วางแผนล่วงหน้า", unit: "ปี" },
    ],
  },
  {
    title: "วิธี backup และการเก็บย้อนหลัง",
    strategySwitch: true,
    fields: [
      { key: "dailyKeep", label: "เก็บ incremental รายวัน", unit: "วัน" },
      { key: "weeklyFulls", label: "full รายสัปดาห์", unit: "ชุด", gfsOnly: true },
      { key: "monthlyFulls", label: "full รายเดือน", unit: "ชุด", gfsOnly: true },
      { key: "yearlyFulls", label: "full รายปี", unit: "ชุด", gfsOnly: true },
    ],
  },
  {
    title: "การลดขนาดและพื้นที่ทำงาน",
    fields: [
      { key: "compressionPct", label: "ประหยัดจากการบีบอัด", unit: "%" },
      { key: "dedupeRatio", label: "อัตรา dedupe", unit: "เท่า" },
      { key: "workspacePct", label: "พื้นที่ทำงาน", unit: "%", hint: "เผื่อ merge/ซ่อมข้อมูล" },
    ],
  },
];

const PRESET_KEYS = ["dailyKeep", "weeklyFulls", "monthlyFulls", "yearlyFulls"] as const;

export function BackupCalculatorClient() {
  const [d, setD] = useState<Draft>(() => toDraft(DEFAULT_BACKUP_INPUT));
  const [parity, setParity] = useState<1 | 2>(2);
  const [fsKey, setFsKey] = useState("xfs");

  const input = fromDraft(d);
  const result = calcBackup(input);
  const fs = FS_OVERHEAD.find((f) => f.key === fsKey) ?? FS_OVERHEAD[0];
  const recs = result.ok ? recommendDrives(result.requiredTb, parity, fs.pct) : [];
  const gfs = d.strategy === "gfs";
  // ปัดลงก่อนส่งไปหน้า RAID — ปัดขึ้นแล้วชุดที่ "พอแบบพอดี" จะขึ้นว่าขาด 0.01 TB ที่หน้าโน้น
  const needTb = result.ok ? Math.floor(result.requiredTb * 100) / 100 : null;

  const presetOn = (p: (typeof BACKUP_PRESETS)[number]) => p.strategy === d.strategy && PRESET_KEYS.every((k) => p[k] == null || String(p[k]) === d[k]);
  function applyPreset(p: (typeof BACKUP_PRESETS)[number]) {
    setD((prev) => {
      const next = { ...prev, strategy: p.strategy };
      for (const k of PRESET_KEYS) if (p[k] != null) next[k] = String(p[k]);
      return next;
    });
  }

  function raidHref(bays: number, driveTb: number) {
    const level: RaidLevel = parity === 2 ? "raid6" : bays === 2 ? "raid1" : "raid5";
    return `/tools/raid-calculator?${buildRaidShareQuery({ bayCount: bays, sizes: Array<number>(bays).fill(driveTb), level, fsKey, spares: 0, needTb, prices: {} })}`;
  }

  return (
    <div className="nxrd">
      <div className="nxbk nx-enter">
        <div className="nxbk-top">
          <section className="nxrd-hero nx-hero" aria-labelledby="nxbk-h-need">
            <p className="nx-k" id="nxbk-h-need">ที่เก็บ backup ต้องมีพื้นที่ใช้ได้</p>
            <p className="nx-num" aria-live="polite">
              <b>{result.ok ? fmt(result.requiredTb) : "—"}</b>
              <span>TB</span>
            </p>
            {result.ok ? (
              <>
                <p className="nx-sub">
                  ≈ <b>{fmt(tbToTib(result.requiredTb))} TiB</b> · ข้อมูลต้นทางจะโตเป็น <b>{fmt(result.projectedSourceTb)} TB</b> ใน {fmt(input.planYears)} ปี
                </p>
                <Link className="nxbk-go" href={`/tools/raid-calculator?need=${needTb}`}>ดูว่า RAID ชนิดไหนพอ →</Link>
              </>
            ) : (
              <p className="nxrd-err" role="alert">{result.error}</p>
            )}
          </section>
          {result.ok && <UsageTimeline input={input} requiredTb={result.requiredTb} fullTarget={result.fullCount} />}
        </div>

        <div className="nxbk-two">
          <section className="nxbk-col" aria-label="ข้อมูลที่ใช้คำนวณ">
            <div className="nxbk-rset">
              <h2 id="nxbk-h-pre">นโยบายสำเร็จรูป</h2>
              <div className="nxrd-opts" role="group" aria-labelledby="nxbk-h-pre">
                {BACKUP_PRESETS.map((p) => (
                  <button key={p.key} type="button" className="nxrd-opt" aria-pressed={presetOn(p)} onClick={() => applyPreset(p)}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="nxbk-card">
              {GROUPS.map((g) => (
                <Fragment key={g.title}>
                  <h3>{g.title}</h3>
                  {g.strategySwitch && (
                    <div className="nxbk-seg">
                      <span className="nx-seg" role="group" aria-label="วิธี backup">
                        <button type="button" aria-pressed={gfs} onClick={() => setD((prev) => ({ ...prev, strategy: "gfs" }))}>GFS (full + incremental)</button>
                        <button type="button" aria-pressed={!gfs} onClick={() => setD((prev) => ({ ...prev, strategy: "forever" }))}>Forever-incremental</button>
                      </span>
                    </div>
                  )}
                  {g.fields.filter((f) => gfs || !f.gfsOnly).map((f) => {
                    const bad = !result.ok && result.field === f.key;
                    return (
                      <label key={f.key} className="nxbk-row">
                        <span>
                          {f.label}
                          {f.hint && <small>{f.hint}</small>}
                        </span>
                        <span className="nxbk-box">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={d[f.key]}
                            aria-invalid={bad}
                            aria-describedby={bad ? `nxbk-e-${f.key}` : undefined}
                            onChange={(e) => setD((prev) => ({ ...prev, [f.key]: e.target.value.replace(/[^\d.]/g, "") }))}
                          />
                          <i>{f.unit}</i>
                        </span>
                        {bad && <small className="err" id={`nxbk-e-${f.key}`}>{result.error}</small>}
                      </label>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </section>

          <section className="nxbk-col" aria-label="ดิสก์ที่ควรใช้">
            <div className="nxbk-rset">
              <h2 id="nxbk-h-par">ดิสก์ลูกละเท่าไร — การป้องกัน</h2>
              <div className="nxrd-opts" role="group" aria-labelledby="nxbk-h-par">
                {([1, 2] as const).map((p) => (
                  <button key={p} type="button" className="nxrd-opt" aria-pressed={p === parity} onClick={() => setParity(p)}>
                    ทนพัง {p} ลูก
                  </button>
                ))}
              </div>
            </div>
            <div className="nxbk-rset">
              <h2 id="nxbk-h-fs">หักพื้นที่ filesystem (ประมาณ)</h2>
              <div className="nxrd-opts" role="group" aria-labelledby="nxbk-h-fs">
                {FS_OVERHEAD.map((f) => (
                  <button key={f.key} type="button" className="nxrd-opt" aria-pressed={f.key === fsKey} onClick={() => setFsKey(f.key)}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="nxbk-card">
              {result.ok ? (
                recs.map((r) =>
                  r.driveTb != null ? (
                    <Link key={r.bays} className="nxbk-rec" href={raidHref(r.bays, r.driveTb)}>
                      <span>{r.bays} ช่อง</span>
                      <span>
                        <b>ลูกละ {r.driveTb} TB</b>
                        <small>
                          ใช้ได้ {fmt(r.usableTb!)} TB · เหลือ {fmt(r.usableTb! - result.requiredTb)} TB
                        </small>
                      </span>
                      <span className="go">ลองในหน้าคำนวณ RAID →</span>
                    </Link>
                  ) : (
                    <div key={r.bays} className="nxbk-rec na">
                      <span>{r.bays} ช่อง</span>
                      <span className="why">ไม่พอ ต้องเพิ่มช่องหรือแบ่งหลายเครื่อง</span>
                    </div>
                  ),
                )
              ) : (
                <div className="nxbk-rec na">
                  <span>—</span>
                  <span className="why">แก้ช่องที่ขึ้นข้อความสีแดงก่อน</span>
                </div>
              )}
            </div>
            <div className="nx-banner nxbk-rule">
              <span>
                ควรมี backup อย่างน้อย <b>3 ชุด</b> บนสื่อ <b>2 ชนิด</b> และ <b>1 ชุด</b>อยู่นอกสถานที่หรือแก้ไขไม่ได้ (กฎ 3-2-1)
              </span>
            </div>
            <div className="nxrd-foot">
              <p>
                ตัวเลขเป็นค่าประมาณ ซอฟต์แวร์ backup แต่ละตัวคำนวณต่างกัน · ตัวเลขใหญ่คิดจากขนาดข้อมูลปลายแผนและสำเนาครบตามนโยบาย จึงเผื่อไว้ทางมาก · กราฟคิดจำนวนสำเนาที่มีจริงในเดือนนั้นและขนาดข้อมูลของเดือนนั้น
              </p>
              <Link href="/tools/raid-calculator">คำนวณ RAID →</Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** ค่าขีดแกนตั้งที่อ่านง่าย (1 · 2 · 5 × 10^n) */
function niceStep(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  const f = v / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

/**
 * กราฟพื้นที่ที่ใช้จริงรายเดือน (backupUsageAt) เทียบกับเส้นพื้นที่ที่ต้องมี — วาดตามความกว้างจริงของกล่อง
 * เพื่อให้ตัวอักษรบนแกนไม่ถูกย่อจนอ่านไม่ออกบนจอแคบ (SVG ที่ย่อด้วย viewBox ย่อตัวอักษรตาม)
 * ค่าในกราฟซ้ำอยู่ในคำอธิบายสีและตัวเลข 3 จุดด้านล่างเป็นข้อความ
 */
function UsageTimeline({ input, requiredTb, fullTarget }: { input: BackupInput; requiredTb: number; fullTarget: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = width;
  const H = Math.round(Math.min(300, Math.max(210, W * 0.42)));
  const L = 46, R = 12, T = 22, B = 30;
  const months = Math.max(12, Math.ceil(input.planYears * 12));
  const steps = Math.min(240, months * 8);
  const pts: { m: number; u: BackupUsage }[] = [];
  for (let k = 0; k <= steps; k++) {
    const m = (months * k) / steps;
    const u = backupUsageAt(input, m);
    if (u) pts.push({ m, u });
  }
  if (pts.length === 0) return null;

  const top = Math.max(requiredTb, ...pts.map((p) => p.u.totalTb)) * 1.12;
  const x = (m: number) => L + ((W - L - R) * m) / months;
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const area = (lo: (u: BackupUsage) => number, hi: (u: BackupUsage) => number) =>
    `M${pts.map((p) => `${x(p.m).toFixed(1)},${y(hi(p.u)).toFixed(1)}`).join("L")}L${[...pts].reverse().map((p) => `${x(p.m).toFixed(1)},${y(lo(p.u)).toFixed(1)}`).join("L")}Z`;

  // จอแคบ: ป้ายแกนนอนห่างเป็นสองเท่า ไม่งั้นป้ายสองตัวท้ายทับกัน
  const tickStep = (months <= 12 ? 3 : months <= 36 ? 6 : 12) * (W < 420 ? 2 : 1);
  const xTicks: number[] = [];
  for (let m = 0; m <= months; m += tickStep) xTicks.push(m);
  const yStep = niceStep(top / 4);
  const yTicks: number[] = [];
  for (let v = 0; v <= top; v += yStep) yTicks.push(v);

  const first = pts[0].u;
  const end = pts[pts.length - 1].u;
  const full = pts.find((p) => p.u.fullCount >= fullTarget);
  const fullMonth = full ? full.m : null;
  const mid = backupUsageAt(input, months > 12 ? 12 : months / 2);
  const month1 = backupUsageAt(input, 1);
  const needY = y(requiredTb);

  const legend = [
    { cls: "nxrd-s-use", label: `full ${end.fullCount} ชุด (ปลายแผน)`, tb: end.fullsTb },
    { cls: "nxrd-s-prot", label: `incremental ${end.incrementalCount} วัน (ปลายแผน)`, tb: end.incrementalsTb },
    { cls: "nxrd-s-fs", label: `พื้นที่ทำงาน ${fmt(input.workspacePct)}% (ปลายแผน)`, tb: end.workspaceTb },
  ];

  return (
    <section className="nxbk-chart" aria-label="พื้นที่ที่ใช้ในแต่ละเดือน">
      <div className="nxrd-lvh">
        <h2>ที่เก็บจะเต็มแค่ไหนในแต่ละเดือน</h2>
        <p>{fullMonth == null ? `สำเนายังไม่ครบตามนโยบายภายใน ${months} เดือน` : fullMonth <= 0.5 ? "สำเนาครบตามนโยบายตั้งแต่ต้น" : `สำเนาครบตามนโยบายในเดือนที่ ${Math.ceil(fullMonth)}`}</p>
      </div>
      <div ref={boxRef}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`พื้นที่ที่ใช้เพิ่มจาก ${fmt(first.totalTb)} TB ในวันแรก เป็น ${fmt(end.totalTb)} TB ในเดือนที่ ${months} เทียบกับพื้นที่ที่ต้องมี ${fmt(requiredTb)} TB`}>
          <defs>
            <pattern id="nxbk-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="2" height="6" style={{ fill: "var(--nx-inv)", opacity: 0.55 }} />
            </pattern>
          </defs>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="nxbk-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text className="nxbk-ax" x={L - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {xTicks.map((m) => (
            <text key={m} className="nxbk-ax" x={x(m)} y={H - 8} textAnchor={m === 0 ? "start" : m === months ? "end" : "middle"}>
              {m === 0 ? "วันแรก" : months > 12 && m % 12 === 0 ? `ปีที่ ${m / 12}` : `ด. ${m}`}
            </text>
          ))}
          <path className="nxbk-a-full" d={area(() => 0, (u) => u.fullsTb)} />
          <path className="nxbk-a-inc" d={area((u) => u.fullsTb, (u) => u.fullsTb + u.incrementalsTb)} />
          <path className="nxbk-a-ws" d={area((u) => u.fullsTb + u.incrementalsTb, (u) => u.totalTb)} />
          {full && fullMonth != null && fullMonth > 0 && fullMonth < months * 0.97 && <line className="nxbk-mark" x1={x(fullMonth)} x2={x(fullMonth)} y1={y(full.u.totalTb)} y2={H - B} />}
          <line className="nxbk-need" x1={L} x2={W - R} y1={needY} y2={needY} />
          <text className="nxbk-needt" x={L + 8} y={needY - 7}>ต้องมี {fmt(requiredTb)} TB</text>
        </svg>
      </div>
      <ul className="nxrd-lg">
        {legend.map((p) => (
          <li key={p.cls} className={p.tb > 0 ? undefined : "zero"}>
            <i className={p.cls} aria-hidden />
            <span>{p.label}</span>
            <b>{fmt(p.tb)} TB</b>
          </li>
        ))}
      </ul>
      <ul className="nxbk-pts">
        {[
          { label: "เดือนแรก", tb: month1?.totalTb ?? 0 },
          { label: months > 12 ? "สิ้นปีแรก" : `เดือนที่ ${Math.round(months / 2)}`, tb: mid?.totalTb ?? 0 },
          { label: `ปลายแผน (เดือนที่ ${months})`, tb: end.totalTb },
        ].map((p) => (
          <li key={p.label}>
            <span>{p.label}</span>
            <b>
              {fmt(p.tb)}
              <small>TB</small>
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}
