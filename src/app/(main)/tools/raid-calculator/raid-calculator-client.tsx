"use client";

import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import { useRef, useState } from "react";
import Link from "next/link";
import { FS_OVERHEAD, RAID_LEVELS, calcRaid, survives, tbToTib, type RaidLevel } from "@/lib/storage-calc/raid";
import { BAY_OPTIONS, DRIVE_SIZES_TB } from "@/lib/storage-calc/backup";

/**
 * เครื่องคำนวณ RAID — ธีม nx แบบ A "โต๊ะประกอบเครื่อง" (docs/mockups/raid-calculator-nx-minimal.html)
 * ซ้าย: ตัวเครื่อง — เลือกขนาดดิสก์จากชั้นแล้วแตะช่องว่างเพื่อใส่ แตะดิสก์เพื่อถอด (โหมดจำลอง: แตะดิสก์เพื่อทำให้พัง)
 * ขวา: พื้นที่ที่ใช้ได้ + แถบพื้นที่ 4 ส่วน + ตารางเทียบ RAID ทุกชนิดจากดิสก์ชุดเดียวกัน (แถว = ปุ่มเลือก)
 * สูตรทั้งหมดอยู่ที่ src/lib/storage-calc/raid.ts — หน้านี้ไม่คำนวณความจุเอง
 */

type Mode = "edit" | "simulate";
type CssVars = React.CSSProperties & { [k: `--${string}`]: string | number };

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ""));
/** ตัวเครื่อง rack ใส่ดิสก์ 3.5" ได้ 4 ลูกต่อแถว — เครื่องตั้งโต๊ะ ≤5 ช่องเรียงแถวเดียว 6 ช่องเป็น 3×2 */
const columnsFor = (bayCount: number) => (bayCount <= 5 ? bayCount : bayCount === 6 ? 3 : 4);

export function RaidCalculatorClient() {
  const [bayCount, setBayCount] = useState(8);
  // ขนาดดิสก์ (TB ตามฉลาก) ต่อช่อง — null = ว่าง · เริ่มต้นใส่ 6 ลูก ×16TB เป็นตัวอย่างที่ใกล้เคียงการใช้งานจริง
  const [sizes, setSizes] = useState<(number | null)[]>(() => Array.from({ length: 24 }, (_, i) => (i < 6 ? 16 : null)));
  const [level, setLevel] = useState<RaidLevel>("raid6");
  const [fsKey, setFsKey] = useState("btrfs");
  const [mode, setMode] = useState<Mode>("edit");
  /** ขนาดดิสก์ที่ "ถืออยู่" — แตะช่องว่างแล้วใส่ขนาดนี้ และใช้กับปุ่มใส่ทุกช่อง */
  const [holdTb, setHoldTb] = useState(16);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const stageRef = useRef<HTMLDivElement>(null);
  const chassisRef = useRef<HTMLDivElement>(null);
  const levelsRef = useRef<HTMLDivElement>(null);

  const slots = sizes.slice(0, bayCount);
  const filledSlots = slots.map((s, i) => (s != null ? i + 1 : null)).filter((x): x is number => x != null);
  const diskSizes = filledSlots.map((slot) => slots[slot - 1] as number);
  const diskCount = diskSizes.length;

  const result = calcRaid(level, diskSizes);
  const fs = FS_OVERHEAD.find((f) => f.key === fsKey) ?? FS_OVERHEAD[0];
  const levelMeta = RAID_LEVELS.find((l) => l.key === level)!;

  const failedIdx = filledSlots.map((slot, i) => (failed.has(slot) ? i : -1)).filter((i) => i >= 0);
  const failedCount = failedIdx.length;
  const alive = survives(level, diskCount, failedIdx);
  const sim = mode === "simulate";
  const health = failedCount === 0 ? "ok" : alive ? "warn" : "fail";

  function changeBayCount(next: number) {
    setBayCount(next);
    setFailed((f) => new Set([...f].filter((x) => x <= next)));
  }

  function tapBay(slot: number) {
    const has = slots[slot - 1] != null;
    if (sim) {
      if (!has) return;
      setFailed((f) => {
        const n = new Set(f);
        if (n.has(slot)) n.delete(slot);
        else n.add(slot);
        return n;
      });
      return;
    }
    setSizes((prev) => prev.map((x, i) => (i === slot - 1 ? (has ? null : holdTb) : x)));
    setFailed((f) => {
      const n = new Set(f);
      n.delete(slot);
      return n;
    });
  }

  function fillAll() {
    setSizes((prev) => prev.map((x, i) => (i < bayCount ? holdTb : x)));
    setFailed(new Set());
  }

  function clearAll() {
    setSizes((prev) => prev.map((x, i) => (i < bayCount ? null : x)));
    setFailed(new Set());
  }

  // ลูกศรในกลุ่มเลือกชนิด RAID (radiogroup) — เลื่อนแล้วเลือกทันทีและย้ายโฟกัสตาม
  function onLevelKey(e: React.KeyboardEvent) {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = RAID_LEVELS.findIndex((l) => l.key === level);
    const next = RAID_LEVELS[(i + step + RAID_LEVELS.length) % RAID_LEVELS.length].key;
    setLevel(next);
    levelsRef.current?.querySelector<HTMLElement>(`[data-level="${next}"]`)?.focus();
  }

  // ตัวเครื่องเอียงตามเมาส์เล็กน้อย (เฉพาะเมาส์จริง) แก้ CSS variable ตรง ๆ ไม่ผ่าน state · ปิดเองเมื่อผู้ใช้ตั้งลดการเคลื่อนไหว (CSS)
  function onTilt(e: React.PointerEvent) {
    if (e.pointerType !== "mouse") return;
    const box = stageRef.current?.getBoundingClientRect();
    const el = chassisRef.current;
    if (!box || !el) return;
    el.style.setProperty("--ry", `${(((e.clientX - box.left) / box.width - 0.5) * 5).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${(-((e.clientY - box.top) / box.height - 0.5) * 4).toFixed(2)}deg`);
  }
  function onTiltEnd() {
    chassisRef.current?.style.setProperty("--rx", "0deg");
    chassisRef.current?.style.setProperty("--ry", "0deg");
  }

  const usableAfterFs = result.ok ? result.usable * (1 - fs.pct) : 0;
  const parts = result.ok
    ? [
        { cls: "nxrd-s-use", label: "ใช้เก็บข้อมูลได้", tb: usableAfterFs },
        { cls: "nxrd-s-fs", label: `หักสำหรับ filesystem ${(fs.pct * 100).toFixed(0)}%`, tb: result.usable * fs.pct },
        { cls: "nxrd-s-prot", label: "ใช้เป็นตัวป้องกัน (parity/สำเนา)", tb: result.protection },
        { cls: "nxrd-s-waste", label: "ใช้ไม่ได้ (ดิสก์ใหญ่กว่าลูกอื่น)", tb: result.wasted },
      ]
    : [];

  // RAID 10 จับคู่ตามลำดับที่ใส่ (ตรงกับ survives()) — บอกคู่ให้เห็นตอนจำลอง ไม่งั้นเดาไม่ได้ว่าพังลูกไหนแล้วข้อมูลหาย
  const pairs: string[] = [];
  if (level === "raid10") for (let i = 0; i + 1 < diskCount; i += 2) pairs.push(`${filledSlots[i]}+${filledSlots[i + 1]}`);

  const toneVar: CssVars = { "--nx-tone": health === "ok" ? "var(--nx-ok)" : health === "warn" ? "var(--nx-warn)" : "var(--nx-crit)" };

  return (
    <div className="nxrd">
      <div className="nxrd-grid nx-enter">
        <section className="nxrd-hero nx-hero" aria-labelledby="nxrd-h-use">
          <p className="nx-k" id="nxrd-h-use">ใช้เก็บข้อมูลได้</p>
          <p className={`nx-num${result.ok && failedCount > 0 ? (alive ? " watch" : " low") : ""}`} aria-live="polite">
            <b>{result.ok ? fmt(usableAfterFs) : "—"}</b>
            <span>TB</span>
          </p>
          {result.ok ? (
            <>
              <p className="nx-sub">
                ≈ <b>{fmt(tbToTib(usableAfterFs))} TiB</b> ที่ DSM/Windows แสดง · ดิสก์ {diskCount} ลูก รวม {fmt(result.raw)} TB
              </p>
              <p className="nx-pill" style={{ "--nx-tone": result.tolerance.guaranteed === 0 ? "var(--nx-crit)" : "var(--nx-ok)" } as CssVars}>
                {result.tolerance.guaranteed === 0
                  ? "ไม่มีการป้องกัน ดิสก์ลูกเดียวพังข้อมูลหาย"
                  : `ทนดิสก์พังได้ ${result.tolerance.guaranteed} ลูก${result.tolerance.max > result.tolerance.guaranteed ? ` แน่นอน · สูงสุด ${result.tolerance.max} ลูกถ้าพังคนละคู่` : ""}`}
              </p>
              <div className="nxrd-space">
                <div className="nxrd-bar" role="img" aria-label={parts.map((p) => `${p.label} ${fmt(p.tb)} TB`).join(" ")}>
                  {parts.filter((p) => p.tb > 0).map((p) => (
                    <i key={p.cls} className={p.cls} style={{ flex: `${p.tb} 0 0` }} />
                  ))}
                </div>
                <ul className="nxrd-lg">
                  {parts.map((p) => (
                    <li key={p.cls} className={p.tb > 0 ? undefined : "zero"}>
                      <i className={p.cls} aria-hidden />
                      <span>{p.label}</span>
                      <b>{fmt(p.tb)} TB</b>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="nxrd-err" role="alert">{result.error}</p>
          )}
        </section>

        <section className="nxrd-mach" aria-label="ตัวเครื่องและดิสก์">
          <div className="nxrd-mhead">
            <h2 id="nxrd-h-bay">ตัวเครื่องกี่ช่อง</h2>
            <div className="nxrd-opts" role="group" aria-labelledby="nxrd-h-bay">
              {BAY_OPTIONS.map((n) => (
                <button key={n} type="button" className="nxrd-opt" aria-pressed={n === bayCount} aria-label={`${n} ช่อง`} onClick={() => changeBayCount(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="nxrd-stage" ref={stageRef} onPointerMove={onTilt} onPointerLeave={onTiltEnd}>
            <div ref={chassisRef} className={`nxrd-ch${health === "ok" ? "" : ` ${health}`}`}>
              <div className="nxrd-plate">
                <span translate="no">RAID SIMULATOR</span>
                <i aria-hidden />
              </div>
              <div className="nxrd-bays" role="group" aria-label="ช่องใส่ดิสก์" style={{ "--cols": columnsFor(bayCount) } as CssVars}>
                {slots.map((s, i) => {
                  const slot = i + 1;
                  const order: CssVars = { "--i": i };
                  if (s == null) {
                    return (
                      <button key={slot} type="button" className="nxrd-bay empty" style={order} aria-disabled={sim || undefined} aria-label={`ช่อง ${slot} ว่าง${sim ? "" : ` แตะเพื่อใส่ดิสก์ ${holdTb} TB`}`} onClick={() => tapBay(slot)}>
                        <span className="nxrd-tray">
                          <span className="nxrd-sn">{slot}</span>
                          <span />
                          <span className="nxrd-sz">
                            <span className="idle">ว่าง</span>
                            <span className="add">+ {holdTb} TB</span>
                          </span>
                        </span>
                      </button>
                    );
                  }
                  const bad = failed.has(slot);
                  const action = sim ? (bad ? "แตะเพื่อคืนสภาพ" : "แตะเพื่อทำให้พัง") : "แตะเพื่อถอด";
                  return (
                    <button key={slot} type="button" className={`nxrd-bay${bad ? " fail" : ""}`} style={order} aria-pressed={sim ? bad : undefined} aria-label={`ช่อง ${slot} ดิสก์ ${s} TB ${bad ? "พัง" : "ปกติ"} ${action}`} onClick={() => tapBay(slot)}>
                      <span className="nxrd-tray">
                        <span className="nxrd-sn">{slot}</span>
                        <i className="nxrd-led" aria-hidden />
                        <span className="nxrd-sz">{bad ? "พัง" : <>{s}<small>TB</small></>}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="nxrd-glow" style={toneVar} aria-hidden />
          </div>

          <p className="nxrd-cap" aria-live="polite">
            <b>{diskCount} / {bayCount}</b> ช่อง ·{" "}
            {!sim
              ? `แตะช่องว่างเพื่อใส่ดิสก์ ${holdTb} TB · แตะดิสก์เพื่อถอด`
              : diskCount === 0
                ? "ยังไม่มีดิสก์ให้ลอง กลับไปโหมดจัดดิสก์เพื่อใส่ก่อน"
                : `แตะดิสก์เพื่อสมมติว่าพัง แตะซ้ำเพื่อคืนสภาพ${pairs.length > 0 ? ` · RAID 10 จับคู่ช่อง ${pairs.join(" · ")}` : ""}`}
          </p>

          <div className="nxrd-bench">
            <span className="nx-seg" role="group" aria-label="โหมดของภาพเครื่อง">
              <button type="button" aria-pressed={!sim} onClick={() => setMode("edit")}>จัดดิสก์</button>
              <button type="button" aria-pressed={sim} onClick={() => setMode("simulate")}>จำลองดิสก์พัง</button>
            </span>
            {!sim && (
              <>
                <button type="button" className="nx-chip" onClick={fillAll}>ใส่ {holdTb} TB ทุกช่อง</button>
                <button type="button" className="nx-chip" onClick={clearAll}>ถอดทั้งหมด</button>
              </>
            )}
            {sim && failedCount > 0 && (
              <button type="button" className="nx-chip" onClick={() => setFailed(new Set())}>คืนสภาพทุกลูก</button>
            )}
          </div>

          {failedCount > 0 && (
            <div className="nx-banner" role="status" style={{ "--bc": alive ? "var(--nx-warn)" : "var(--nx-crit)" } as CssVars}>
              <span>
                {alive ? (
                  <><b>ข้อมูลยังอยู่</b> แต่อยู่ในสถานะ degraded (พัง {failedCount} ลูก) ต้องเปลี่ยนดิสก์และรอ rebuild โดยไม่มีดิสก์พังเพิ่ม</>
                ) : (
                  <><b>ข้อมูลหาย</b> ดิสก์พัง {failedCount} ลูก เกินกว่า {levelMeta.label} จะรับไหว ต้องกู้จาก backup</>
                )}
              </span>
            </div>
          )}

          <div className={`nxrd-shelf${sim ? " off" : ""}`}>
            <h2 id="nxrd-h-shelf">ดิสก์ที่จะใส่ (TB ตามฉลาก)</h2>
            <div className="nxrd-opts" role="group" aria-labelledby="nxrd-h-shelf">
              {DRIVE_SIZES_TB.map((s) => (
                <button key={s} type="button" className="nxrd-opt" aria-pressed={s === holdTb} aria-label={`${s} TB`} disabled={sim} onClick={() => setHoldTb(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="nxrd-fs">
            <h2 id="nxrd-h-fs">หักพื้นที่ filesystem (ประมาณ)</h2>
            <div className="nxrd-opts" role="group" aria-labelledby="nxrd-h-fs">
              {FS_OVERHEAD.map((f) => (
                <button key={f.key} type="button" className="nxrd-opt" aria-pressed={f.key === fsKey} onClick={() => setFsKey(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="nxrd-comp" aria-label="ชนิด RAID">
          <div className="nxrd-lvh">
            <h2 id="nxrd-h-lv">ชนิด RAID — เทียบจากดิสก์ชุดนี้</h2>
            <p>{failedCount > 0 ? `ใช้ได้หลังหัก filesystem · ถ้าพัง ${failedCount} ลูกแบบนี้` : "ใช้ได้หลังหัก filesystem · ทนดิสก์พัง"}</p>
          </div>
          <div className="nxrd-lvs" role="radiogroup" aria-labelledby="nxrd-h-lv" ref={levelsRef} onKeyDown={onLevelKey}>
            {RAID_LEVELS.map((l) => {
              const r = calcRaid(l.key, diskSizes);
              const on = l.key === level;
              const usable = r.ok ? r.usable * (1 - fs.pct) : 0;
              return (
                <button key={l.key} type="button" role="radio" className={`nxrd-lv${r.ok ? "" : " na"}`} data-level={l.key} aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => setLevel(l.key)}>
                  <span className="nxrd-rad" aria-hidden />
                  <span className="nxrd-ln">
                    <b>{l.label}</b>
                    <span>{l.hint}</span>
                  </span>
                  {r.ok ? (
                    <>
                      <span className="nxrd-lu">
                        {fmt(usable)} TB
                        <em aria-hidden>
                          <i style={{ width: `${((usable / r.raw) * 100).toFixed(1)}%` }} />
                        </em>
                      </span>
                      {failedCount > 0 ? (
                        survives(l.key, diskCount, failedIdx) ? <span className="nxrd-lt warn">ข้อมูลยังอยู่</span> : <span className="nxrd-lt crit">ข้อมูลหาย</span>
                      ) : r.tolerance.guaranteed === 0 ? (
                        <span className="nxrd-lt crit">ไม่ทน</span>
                      ) : (
                        <span className="nxrd-lt">
                          ทน {r.tolerance.guaranteed}
                          {r.tolerance.max > r.tolerance.guaranteed ? `–${r.tolerance.max}` : ""} ลูก
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="nxrd-lna">{diskCount < l.minDisks ? `ต้องมีดิสก์อย่างน้อย ${l.minDisks} ลูก` : "ต้องใช้ดิสก์จำนวนคู่"}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="nxrd-foot">
            <p>RAID ไม่ใช่ที่สำรองข้อมูล ควรมี backup แยกอย่างน้อย 1 ชุดนอกเครื่องนี้ (กฎ 3-2-1) · ตัวเลขเป็นค่าประมาณ ความจุจริงขึ้นกับรุ่นเครื่อง ระบบไฟล์ และเวอร์ชันซอฟต์แวร์ของผู้ผลิต</p>
            <Link href="/tools/backup-calculator">คำนวณพื้นที่ Backup →</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
