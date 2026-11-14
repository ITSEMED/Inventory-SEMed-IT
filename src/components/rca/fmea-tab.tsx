"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DETECTION_HINT, FMEA_SCALE, matrixCounts, matrixLevel, OCCURRENCE_HINT, paretoRows, SEVERITY_HINT, type FmeaLevel } from "@/lib/rca/fmea.pure";
import type { FmeaData, FmeaRow } from "@/lib/fmea-query";
import { FmeaDialog } from "./fmea-dialog";

const LEVEL_LABEL: Record<FmeaLevel, string> = { high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };
const LEVEL_COLOR: Record<FmeaLevel, string> = { high: "var(--nx-crit)", medium: "var(--nx-warn)", low: "var(--nx-ok)" };
const CELL_CLASS: Record<FmeaLevel, string> = { high: "high", medium: "med", low: "low" };
const LIST_ID = "nxrc-fmea-list";
const PARETO_TOP = 8;

type View = "all" | "needs" | "high";

/**
 * แท็บ FMEA ของหน้า /rca (ธีม nx) — ผังความเสี่ยง S × O (กดช่องเพื่อกรอง) · RPN สูงสุด · รายการ
 * RPN ระดับความเสี่ยง และ "ยังไม่มีมาตรการ" คำนวณมาจาก lib/fmea-query.ts + lib/rca/fmea.pure.ts แล้ว ที่นี่ไม่คิดเอง
 * ระดับความเสี่ยงบอกด้วยจุดสีคู่กับตัวเลข RPN และมีข้อความกำกับใน title/aria-label (ไม่สื่อด้วยสีอย่างเดียว)
 */
export function FmeaTab({ data, owners, meEmail, canEdit, canDelete, canCreateRca }: {
  data: FmeaData; owners: { email: string; name: string }[]; meEmail: string | null;
  canEdit: boolean; canDelete: boolean; canCreateRca: boolean;
}) {
  const { rows, threshold } = data;
  const [selected, setSelected] = useState<FmeaRow | null>(null);
  const [cell, setCell] = useState<{ s: number; o: number } | null>(null);
  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => matrixCounts(rows), [rows]);
  const pareto = useMemo(() => paretoRows(rows.map((r) => ({ id: r.id, label: r.failureMode, rpn: r.rpn, level: r.level }))).slice(0, PARETO_TOP), [rows]);
  const maxRpn = Math.max(1, ...pareto.map((p) => p.rpn));
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (cell && !(r.severity === cell.s && r.occurrence === cell.o)) return false;
        if (view === "needs" && !r.needsAction) return false;
        if (view === "high" && (r.afterRpn ?? r.rpn) < threshold) return false;
        return !q || [r.failureMode, r.system, r.effect, r.ownerName].some((v) => v.toLowerCase().includes(q));
      })
      .sort((a, b) => b.rpn - a.rpn || a.id - b.id);
  }, [rows, cell, view, threshold, query]);

  const dash = <span className="nxrp-dash">—</span>;
  const level = (rpn: number, lv: FmeaLevel) => <span className="nxrc-lv" style={{ "--c": LEVEL_COLOR[lv] } as CSSProperties} title={`ความเสี่ยง${LEVEL_LABEL[lv]}`} aria-label={`${rpn} ความเสี่ยง${LEVEL_LABEL[lv]}`}>{rpn}</span>;
  const scale = Array.from({ length: FMEA_SCALE.max }, (_, i) => i + 1);

  if (rows.length === 0) {
    return (
      <section className="nx-card nxrc-first nx-still">
        <h2>ยังไม่มีรายการ FMEA</h2>
        <p>FMEA ทำล่วงหน้าก่อนของจะพัง ไล่ถามว่าระบบไหนอาจล้มเหลวแบบไหน แล้วให้คะแนน 3 ด้าน ด้านละ {FMEA_SCALE.min} ถึง {FMEA_SCALE.max} คะแนนคูณกันเป็น RPN รายการที่ RPN ตั้งแต่ {threshold} ขึ้นไปต้องมีมาตรการ</p>
        <ol className="nxrc-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          <li><b>ความรุนแรง (S)</b><span>{SEVERITY_HINT}</span></li>
          <li><b>โอกาสเกิด (O)</b><span>{OCCURRENCE_HINT}</span></li>
          <li><b>การตรวจพบ (D)</b><span>{DETECTION_HINT}</span></li>
        </ol>
        {canEdit && <div><FmeaDialog owners={owners} meEmail={meEmail} canEdit canDelete={false} canCreateRca={false} /></div>}
      </section>
    );
  }

  return (
    <>
      <div className="nxrc-two">
        <section className="nx-card nxrc-c">
          <h2>ผังความเสี่ยง</h2>
          <p>แถวคือความรุนแรง (S) คอลัมน์คือโอกาสเกิด (O) กดช่องที่มีตัวเลขเพื่อกรองรายการ</p>
          <div className="nxrc-mx" role="group" aria-label="ผังความเสี่ยง ความรุนแรง (แถว) โอกาสเกิด (คอลัมน์)">
            <span />
            {scale.map((o) => <span key={o}>O{o}</span>)}
            {[...scale].reverse().map((s) => (
              <FmeaMatrixRow key={s} s={s} scale={scale} counts={counts} cell={cell} onPick={(o) => {
                const next = cell?.s === s && cell?.o === o ? null : { s, o };
                setCell(next);
                if (next) document.getElementById(LIST_ID)?.scrollIntoView({ block: "start" });
              }} />
            ))}
          </div>
          <ul className="nxrc-mxk" aria-label="ความหมายของสีในผัง">
            <li style={{ "--c": "color-mix(in srgb, var(--nx-crit) 72%, transparent)" } as CSSProperties}>สูง</li>
            <li style={{ "--c": "color-mix(in srgb, var(--nx-warn) 62%, transparent)" } as CSSProperties}>ปานกลาง</li>
            <li style={{ "--c": "rgb(var(--nx-w) / 0.3)" } as CSSProperties}>ต่ำ</li>
          </ul>
        </section>

        <section className="nx-card nxrc-c">
          <h2>RPN สูงสุด {pareto.length} อันดับ</h2>
          <ol className="nxrc-par">
            {pareto.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setSelected(rows.find((r) => r.id === p.id) ?? null)} aria-label={`${p.label} RPN ${p.rpn} ความเสี่ยง${LEVEL_LABEL[p.level]} สะสม ${p.cumulativePct}%`}>
                  <span className="n">{p.label}</span><b>{p.rpn}</b>
                  <span className="t"><i style={{ "--p": `${((p.rpn / maxRpn) * 100).toFixed(1)}%`, "--c": LEVEL_COLOR[p.level] } as CSSProperties} /></span>
                </button>
              </li>
            ))}
          </ol>
          <p>RPN = S × O × D · ตั้งแต่ {threshold} ขึ้นไปถือว่าความเสี่ยงสูง ต้องมีมาตรการ (ปรับได้ที่ตั้งค่า RCA)</p>
        </section>
      </div>

      <section className="nxrp-box nx-still nxrp-list-anchor" id={LIST_ID} aria-label="รายการ FMEA">
        <div className="nxrp-bh">
          <h2>รายการ FMEA · {shown.length === rows.length ? `${rows.length} รายการ` : `${shown.length} จาก ${rows.length} รายการ`}</h2>
          <div className="nxrp-bh-r">
            {cell && <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรองช่อง S${cell.s} × O${cell.o} ออก`} onClick={() => setCell(null)}>S{cell.s} × O{cell.o}<X aria-hidden="true" /></button>}
            {canEdit && <FmeaDialog owners={owners} meEmail={meEmail} canEdit canDelete={false} canCreateRca={false} />}
          </div>
        </div>
        <div className="nxrc-tools">
          <input type="search" className="nxrc-q" value={query} placeholder="ค้นหาโหมดล้มเหลว ระบบ หรือผู้รับผิดชอบ" aria-label="ค้นหารายการ FMEA" onChange={(e) => setQuery(e.target.value)} />
          <div className="nxrc-chips" role="group" aria-label="กรองรายการ FMEA">
            {([["all", "ทั้งหมด", rows.length], ["high", `RPN ตั้งแต่ ${threshold}`, data.stats.high], ["needs", "ยังไม่มีมาตรการ", data.stats.needsAction]] as const).map(([k, label, n]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{label} <b>{n}</b></button>
            ))}
          </div>
        </div>
        {shown.length > 0 ? (
          <table className="nxrc-led">
            <thead><tr><th>โหมดล้มเหลว</th><th className="w-sod">S · O · D</th><th className="w-n">RPN</th><th className="w-af">หลังมาตรการ</th><th className="w-cp">มาตรการ</th><th className="w-o">ผู้รับผิดชอบ</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="row" onClick={() => setSelected(r)}>
                  <td className="c-t">
                    <button type="button" className="nxrc-rowbtn" onClick={(e) => { e.stopPropagation(); setSelected(r); }}><b>{r.failureMode}</b></button>
                    <span className="sub">{r.system}</span>
                  </td>
                  <td className="num"><span className="k">S · O · D</span>{r.severity} · {r.occurrence} · {r.detection}</td>
                  <td><span className="k">RPN</span>{level(r.rpn, r.level)}</td>
                  <td><span className="k">หลังมาตรการ</span>{r.afterRpn == null ? dash : level(r.afterRpn, r.afterLevel ?? "low")}</td>
                  <td className="c-cp c-c">
                    <span className="k">มาตรการ</span>
                    {r.rcaCase ? (
                      <>
                        <Link href={`/rca/${r.rcaCase.caseNo}`} translate="no" onClick={(e) => e.stopPropagation()}>{r.rcaCase.caseNo}</Link>
                        <span className="sub" style={{ display: "block", fontSize: "13.5px" }}>ตรวจผลแล้ว {r.rcaCase.capaVerified} จาก {r.rcaCase.capaTotal}</span>
                      </>
                    ) : r.needsAction ? <span style={{ color: "var(--nx-crit)" }}>ยังไม่มีมาตรการ</span> : dash}
                  </td>
                  <td className="c-o"><span className="k">ผู้รับผิดชอบ</span>{r.ownerName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="nxrp-none"><b>ไม่พบรายการในตัวกรองนี้</b>เลือกตัวกรองอื่นหรือลบคำค้น</div>}
      </section>

      {selected && (
        <FmeaDialog
          key={`${selected.id}-${selected.rpn}-${selected.afterRpn ?? "x"}`}
          owners={owners} meEmail={meEmail} row={selected} open onOpenChange={(o) => { if (!o) setSelected(null); }}
          canEdit={canEdit} canDelete={canDelete} canCreateRca={canCreateRca}
        />
      )}
    </>
  );
}

function FmeaMatrixRow({ s, scale, counts, cell, onPick }: {
  s: number; scale: number[]; counts: Map<string, number>; cell: { s: number; o: number } | null; onPick: (o: number) => void;
}) {
  return (
    <>
      <span>S{s}</span>
      {scale.map((o) => {
        const n = counts.get(`${s}-${o}`) ?? 0;
        return (
          <button key={o} type="button" disabled={n === 0} className={cn(CELL_CLASS[matrixLevel(s, o)], n > 0 && "has")}
            aria-pressed={n > 0 ? cell?.s === s && cell?.o === o : undefined} aria-label={`ความรุนแรง ${s} โอกาสเกิด ${o} มี ${n} รายการ`} onClick={() => onPick(o)}>
            {n > 0 ? n : ""}
          </button>
        );
      })}
    </>
  );
}
