"use client";

import "@/styles/nx-theme.css";
import "@/components/storage/nx-raid-calculator.css";
import { useRef, useState } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { FS_OVERHEAD, RAID_LEVELS, REBUILD_MB_PER_S, calcRaid, rebuildInfo, survives, tbToTib, type RaidLevel } from "@/lib/storage-calc/raid";
import { BAY_OPTIONS, DRIVE_SIZES_TB } from "@/lib/storage-calc/backup";
import { MAX_SPARES, buildRaidShareQuery, type RaidShareState } from "@/lib/storage-calc/raid-share";

/**
 * เครื่องคำนวณ RAID — ธีม nx แบบ A "โต๊ะประกอบเครื่อง" (docs/mockups/raid-calculator-nx-minimal.html)
 * ซ้าย (ของที่กรอก): ตัวเครื่อง — เลือกขนาดดิสก์จากชั้นแล้วแตะช่องว่างเพื่อใส่ แตะดิสก์เพื่อถอด (โหมดจำลอง: แตะดิสก์เพื่อทำให้พัง)
 *   · ดิสก์สำรอง · filesystem · พื้นที่ที่ต้องการ · ราคาต่อลูก
 * ขวา (ผล): พื้นที่ที่ใช้ได้ + แถบพื้นที่ + สิ่งที่เกิดตอน rebuild + ราคา + ตารางเทียบ RAID ทุกชนิดจากดิสก์ชุดเดียวกัน (แถว = ปุ่มเลือก)
 * สูตรทั้งหมดอยู่ที่ src/lib/storage-calc/raid.ts — หน้านี้ไม่คำนวณความจุเอง · ชุดที่จัดไว้ส่งต่อเป็นลิงก์ได้ (raid-share.ts)
 * หน้านี้ไม่แตะข้อมูลในระบบ: ไม่มี action ไม่มีการบันทึก
 */

type Mode = "edit" | "simulate";
type CssVars = React.CSSProperties & { [k: `--${string}`]: string | number };

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1).replace(/\.0$/, ""));
const baht = (n: number) => Math.round(n).toLocaleString("th-TH");
const hoursText = (h: number) => (h >= 48 ? `${(h / 24).toFixed(1).replace(/\.0$/, "")} วัน` : `${Math.round(h)} ชม.`);
/** ตัวเครื่อง rack ใส่ดิสก์ 3.5" ได้ 4 ลูกต่อแถว — เครื่องตั้งโต๊ะ ≤5 ช่องเรียงแถวเดียว 6 ช่องเป็น 3×2 */
const columnsFor = (bayCount: number) => (bayCount <= 5 ? bayCount : bayCount === 6 ? 3 : 4);
const toNumber = (s: string) => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
};

export function RaidCalculatorClient({ initial = {} }: { /** ค่าจากลิงก์ที่ส่งต่อกัน (อ่านฝั่ง server ด้วย parseRaidShareQuery) */ initial?: Partial<RaidShareState> }) {
  const [bayCount, setBayCount] = useState(initial.bayCount ?? 8);
  // ขนาดดิสก์ (TB ตามฉลาก) ต่อช่อง — null = ว่าง · เริ่มต้นใส่ 6 ลูก ×16TB เป็นตัวอย่างที่ใกล้เคียงการใช้งานจริง
  const [sizes, setSizes] = useState<(number | null)[]>(() => Array.from({ length: 24 }, (_, i) => (initial.sizes ? (initial.sizes[i] ?? null) : i < 6 ? 16 : null)));
  const [level, setLevel] = useState<RaidLevel>(initial.level ?? "raid6");
  const [fsKey, setFsKey] = useState(initial.fsKey ?? "btrfs");
  const [mode, setMode] = useState<Mode>("edit");
  /** ขนาดดิสก์ที่ "ถืออยู่" — แตะช่องว่างแล้วใส่ขนาดนี้ และใช้กับปุ่มใส่ทุกช่อง */
  const [holdTb, setHoldTb] = useState(16);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  /** จำนวนดิสก์สำรอง (hot spare) — ใช้ดิสก์ลูกท้ายสุดที่ใส่อยู่ */
  const [spareCount, setSpareCount] = useState(initial.spares ?? 0);
  // ช่องกรอกเก็บเป็นข้อความ — พิมพ์ลบจนว่างได้โดยไม่เด้งเป็น 0
  const [needText, setNeedText] = useState(initial.needTb != null ? String(initial.needTb) : "");
  const [priceText, setPriceText] = useState<Record<number, string>>(() => Object.fromEntries(Object.entries(initial.prices ?? {}).map(([k, v]) => [k, String(v)])));
  const stageRef = useRef<HTMLDivElement>(null);
  const chassisRef = useRef<HTMLDivElement>(null);
  const levelsRef = useRef<HTMLDivElement>(null);

  const slots = sizes.slice(0, bayCount);
  const filledSlots = slots.map((s, i) => (s != null ? i + 1 : null)).filter((x): x is number => x != null);
  // ดิสก์สำรองไม่อยู่ในชุด RAID — ไม่นับเป็นพื้นที่ และพังแล้วข้อมูลไม่กระทบ
  const spareSlots = spareCount > 0 ? filledSlots.slice(-spareCount) : [];
  const arraySlots = filledSlots.slice(0, filledSlots.length - spareSlots.length);
  const diskSizes = arraySlots.map((slot) => slots[slot - 1] as number);
  const diskCount = diskSizes.length;
  const spareTb = spareSlots.reduce((a, slot) => a + (slots[slot - 1] as number), 0);

  const result = calcRaid(level, diskSizes);
  const fs = FS_OVERHEAD.find((f) => f.key === fsKey) ?? FS_OVERHEAD[0];
  const levelMeta = RAID_LEVELS.find((l) => l.key === level)!;
  const rebuild = rebuildInfo(level, diskSizes);

  const failedIdx = arraySlots.map((slot, i) => (failed.has(slot) ? i : -1)).filter((i) => i >= 0);
  const failedCount = failedIdx.length;
  // ดิสก์สำรองที่เล็กกว่าดิสก์ในชุดเข้าแทนไม่ได้ (เทียบกับลูกเล็กสุดของชุด)
  const minArrayTb = diskCount > 0 ? Math.min(...diskSizes) : 0;
  const sparesTooSmall = spareSlots.filter((slot) => (slots[slot - 1] as number) < minArrayTb).length;
  const sparesAlive = spareSlots.filter((slot) => !failed.has(slot) && (slots[slot - 1] as number) >= minArrayTb).length;
  const sparesFailed = spareSlots.filter((slot) => failed.has(slot)).length;
  const alive = survives(level, diskCount, failedIdx);
  const sim = mode === "simulate";
  const health = failedCount === 0 ? (sparesFailed > 0 ? "warn" : "ok") : alive ? "warn" : "fail";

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
        { cls: "nxrd-s-use", label: "ใช้เก็บข้อมูลได้", tb: usableAfterFs, always: true },
        { cls: "nxrd-s-fs", label: `หักสำหรับ filesystem ${(fs.pct * 100).toFixed(0)}%`, tb: result.usable * fs.pct, always: true },
        { cls: "nxrd-s-prot", label: "ใช้เป็นตัวป้องกัน (parity/สำเนา)", tb: result.protection, always: true },
        { cls: "nxrd-s-waste", label: "ใช้ไม่ได้ (ดิสก์ใหญ่กว่าลูกอื่น)", tb: result.wasted, always: true },
        { cls: "nxrd-s-spare", label: "ดิสก์สำรอง (ไม่นับเป็นพื้นที่)", tb: spareTb, always: false },
      ].filter((p) => p.always || p.tb > 0)
    : [];

  // RAID 10 จับคู่ตามลำดับที่ใส่ (ตรงกับ survives()) — บอกคู่ให้เห็นตอนจำลอง ไม่งั้นเดาไม่ได้ว่าพังลูกไหนแล้วข้อมูลหาย
  const pairs: string[] = [];
  if (level === "raid10") for (let i = 0; i + 1 < diskCount; i += 2) pairs.push(`${arraySlots[i]}+${arraySlots[i + 1]}`);

  // ราคา: คิดเมื่อกรอกครบทุกขนาดที่ใส่อยู่ (รวมดิสก์สำรอง — ต้องซื้อเหมือนกัน)
  const sizesInUse = [...new Set(filledSlots.map((slot) => slots[slot - 1] as number))].sort((a, b) => a - b);
  const priceOf = (size: number) => toNumber(priceText[size] ?? "");
  const totalPrice = sizesInUse.length > 0 && sizesInUse.every((s) => priceOf(s) != null) ? filledSlots.reduce((a, slot) => a + (priceOf(slots[slot - 1] as number) as number), 0) : null;
  const needTb = toNumber(needText);

  async function copyLink() {
    const prices: Record<number, number> = {};
    for (const s of sizesInUse) {
      const p = priceOf(s);
      if (p != null) prices[s] = Math.round(p);
    }
    const query = buildRaidShareQuery({ bayCount, sizes: slots, level, fsKey, spares: spareCount, needTb, prices });
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?${query}`);
      toast.success("คัดลอกลิงก์ของชุดนี้แล้ว");
    } catch {
      toast.error("คัดลอกไม่ได้ เบราว์เซอร์ไม่อนุญาตให้เขียนคลิปบอร์ด");
    }
  }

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
                ≈ <b>{fmt(tbToTib(usableAfterFs))} TiB</b> ที่ DSM/Windows แสดง · ดิสก์ {filledSlots.length} ลูก รวม {fmt(result.raw + spareTb)} TB
              </p>
              <p className="nx-pill" style={{ "--nx-tone": result.tolerance.guaranteed === 0 ? "var(--nx-crit)" : "var(--nx-ok)" } as CssVars}>
                {result.tolerance.guaranteed === 0
                  ? "ไม่มีการป้องกัน ดิสก์ลูกเดียวพังข้อมูลหาย"
                  : `ทนดิสก์พังได้ ${result.tolerance.guaranteed} ลูก${result.tolerance.max > result.tolerance.guaranteed ? ` แน่นอน · สูงสุด ${result.tolerance.max} ลูกถ้าพังคนละคู่` : ""}`}
              </p>
              {needTb != null && (
                <p className={`nxrd-fit ${usableAfterFs >= needTb ? "ok" : "crit"}`}>
                  ต้องการ {fmt(needTb)} TB ·{" "}
                  <b>{usableAfterFs >= needTb ? `พอ เหลืออีก ${fmt(usableAfterFs - needTb)} TB` : `ไม่พอ ขาด ${fmt(needTb - usableAfterFs)} TB`}</b>
                </p>
              )}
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
                <dl className="nxrd-facts">
                  {rebuild && (
                    <div>
                      <dt>ถ้าพัง 1 ลูก</dt>
                      {rebuild.kind === "none" ? (
                        <dd><b className="crit">กู้ไม่ได้</b> ชนิดนี้ไม่มีอะไรให้ rebuild ต้องกู้จาก backup</dd>
                      ) : rebuild.kind === "protected" ? (
                        <dd>
                          rebuild ราว {hoursText(rebuild.hours)} · <b className="ok">ช่วงนั้นยังทนพังได้อีก {rebuild.remaining} ลูก</b>
                          {sparesAlive > 0 && " · ดิสก์สำรองเข้าแทนเองทันที"}
                        </dd>
                      ) : (
                        <dd>
                          rebuild ราว {hoursText(rebuild.hours)} · <b className={rebuild.risk === "high" ? "crit" : "warn"}>{rebuild.risk === "high" ? "เสี่ยงสูง" : "ต้องระวัง"}</b> ช่วงนั้นไม่เหลือการป้องกัน ต้องอ่าน {fmt(rebuild.readTb)} TB ให้ครบโดยไม่พลาด
                          โอกาสเจอจุดอ่านไม่ได้ราว {Math.max(1, Math.round(rebuild.ureProb * 100))}%
                          {sparesAlive > 0 && " · ดิสก์สำรองเข้าแทนเองทันที"}
                        </dd>
                      )}
                    </div>
                  )}
                  {sparesTooSmall > 0 && (
                    <div>
                      <dt>ดิสก์สำรอง</dt>
                      <dd><b className="crit">เข้าแทนไม่ได้ {sparesTooSmall} ลูก</b> เล็กกว่าดิสก์ในชุด ตัวสำรองต้องไม่เล็กกว่า {minArrayTb} TB</dd>
                    </div>
                  )}
                  {totalPrice != null && (
                    <div>
                      <dt>ราคาดิสก์</dt>
                      <dd>
                        รวม <b>{baht(totalPrice)} บาท</b>
                        {usableAfterFs > 0 && <> · <b>{baht(totalPrice / usableAfterFs)} บาท</b> ต่อ TB ที่ใช้ได้</>}
                      </dd>
                    </div>
                  )}
                </dl>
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
              <div className={`nxrd-bays n${bayCount}`} role="group" aria-label="ช่องใส่ดิสก์" style={{ "--cols": columnsFor(bayCount) } as CssVars}>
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
                  const spare = spareSlots.includes(slot);
                  const action = sim ? (bad ? "แตะเพื่อคืนสภาพ" : "แตะเพื่อทำให้พัง") : "แตะเพื่อถอด";
                  return (
                    <button key={slot} type="button" className={`nxrd-bay${bad ? " fail" : ""}${spare ? " spare" : ""}`} style={order} aria-pressed={sim ? bad : undefined} aria-label={`ช่อง ${slot} ${spare ? "ดิสก์สำรอง" : "ดิสก์"} ${s} TB ${bad ? "พัง" : "ปกติ"} ${action}`} onClick={() => tapBay(slot)}>
                      <span className="nxrd-tray">
                        <span className="nxrd-sn">{spare ? "สำรอง" : slot}</span>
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
            <b>{filledSlots.length} / {bayCount}</b> ช่อง ·{" "}
            {!sim
              ? `แตะช่องว่างเพื่อใส่ดิสก์ ${holdTb} TB · แตะดิสก์เพื่อถอด`
              : filledSlots.length === 0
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
            {sim && failed.size > 0 && (
              <button type="button" className="nx-chip" onClick={() => setFailed(new Set())}>คืนสภาพทุกลูก</button>
            )}
          </div>

          {(failedCount > 0 || sparesFailed > 0) && (
            <div className="nx-banner" role="status" style={{ "--bc": failedCount > 0 && !alive ? "var(--nx-crit)" : "var(--nx-warn)" } as CssVars}>
              <span>
                {failedCount === 0 ? (
                  <><b>ข้อมูลไม่กระทบ</b> ดิสก์ที่พังเป็นดิสก์สำรอง แต่ตอนนี้{sparesAlive > 0 ? `เหลือตัวสำรอง ${sparesAlive} ลูก` : "ไม่มีตัวสำรองแล้ว"}</>
                ) : alive ? (
                  <>
                    <b>ข้อมูลยังอยู่</b> แต่อยู่ในสถานะ degraded (พัง {failedCount} ลูก){" "}
                    {sparesAlive > 0 ? `ดิสก์สำรอง ${sparesAlive} ลูกเข้าแทนและเริ่ม rebuild เอง ระหว่างนั้นต้องไม่มีดิสก์พังเพิ่ม` : "ต้องเปลี่ยนดิสก์และรอ rebuild โดยไม่มีดิสก์พังเพิ่ม"}
                  </>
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

          <div className="nxrd-set">
            <h2 id="nxrd-h-spare">ดิสก์สำรอง (hot spare) — ใช้ลูกท้ายสุด</h2>
            <div className="nxrd-opts" role="group" aria-labelledby="nxrd-h-spare">
              {Array.from({ length: MAX_SPARES + 1 }, (_, n) => (
                <button key={n} type="button" className="nxrd-opt" aria-pressed={n === spareCount} onClick={() => setSpareCount(n)}>
                  {n === 0 ? "ไม่มี" : `${n} ลูก`}
                </button>
              ))}
            </div>
          </div>

          <div className="nxrd-set">
            <h2 id="nxrd-h-fs">หักพื้นที่ filesystem (ประมาณ)</h2>
            <div className="nxrd-opts" role="group" aria-labelledby="nxrd-h-fs">
              {FS_OVERHEAD.map((f) => (
                <button key={f.key} type="button" className="nxrd-opt" aria-pressed={f.key === fsKey} onClick={() => setFsKey(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="nxrd-flds">
            <label className="nxrd-fld">
              <span>ต้องการพื้นที่ (TB) — ไม่บังคับ</span>
              <input type="text" inputMode="decimal" autoComplete="off" placeholder="เช่น 40" value={needText} onChange={(e) => setNeedText(e.target.value.replace(/[^\d.]/g, ""))} />
            </label>
            {sizesInUse.map((s) => (
              <label key={s} className="nxrd-fld">
                <span>ราคาดิสก์ {s} TB ต่อลูก (บาท) — ไม่บังคับ</span>
                <input type="text" inputMode="numeric" autoComplete="off" placeholder="เช่น 12900" value={priceText[s] ?? ""} onChange={(e) => setPriceText((prev) => ({ ...prev, [s]: e.target.value.replace(/\D/g, "") }))} />
              </label>
            ))}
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
                        {totalPrice != null && usable > 0 && <small>{baht(totalPrice / usable)} บาท/TB</small>}
                      </span>
                      <span className="nxrd-lt">
                        {failedCount > 0 ? (
                          survives(l.key, diskCount, failedIdx) ? <span className="warn">ข้อมูลยังอยู่</span> : <span className="crit">ข้อมูลหาย</span>
                        ) : r.tolerance.guaranteed === 0 ? (
                          <span className="crit">ไม่ทน</span>
                        ) : (
                          <span>
                            ทน {r.tolerance.guaranteed}
                            {r.tolerance.max > r.tolerance.guaranteed ? `–${r.tolerance.max}` : ""} ลูก
                          </span>
                        )}
                        {needTb != null && (usable >= needTb ? <span className="ok">พอ</span> : <span className="crit">ขาด {fmt(needTb - usable)} TB</span>)}
                      </span>
                    </>
                  ) : (
                    <span className="nxrd-lna">{diskCount < l.minDisks ? `ต้องมีดิสก์อย่างน้อย ${l.minDisks} ลูก` : "ต้องใช้ดิสก์จำนวนคู่"}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="nxrd-foot">
            <p>
              RAID ไม่ใช่ที่สำรองข้อมูล ควรมี backup แยกอย่างน้อย 1 ชุดนอกเครื่องนี้ (กฎ 3-2-1) · ตัวเลขเป็นค่าประมาณ ความจุจริงขึ้นกับรุ่นเครื่อง ระบบไฟล์ และเวอร์ชันซอฟต์แวร์ของผู้ผลิต · เวลา rebuild คิดที่ ~{REBUILD_MB_PER_S} MB/s
              เครื่องที่มีคนใช้งานอยู่จะนานกว่านี้ · โอกาสอ่านพลาดคิดจากสเปกดิสก์ชั้น NAS (1 ครั้งต่อ 10^15 บิต)
            </p>
            <div className="nxrd-acts">
              <button type="button" className="nx-chip" onClick={copyLink}>คัดลอกลิงก์ของชุดนี้</button>
              <Link href="/tools/backup-calculator">คำนวณพื้นที่ Backup →</Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
