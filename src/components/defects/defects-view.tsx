"use client";

import { Select } from "@/components/ui/select";
import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DefectRowActions } from "@/components/defects/defect-row-actions";
import {
  DEFECT_KINDS, DEFECT_KIND_LABEL, DEFECT_PAGE_SIZES, defectFocusLabel, defectMonthLabel, defectMonthShort, defectMonthYear, defectMonths, groupDefects,
  matchesDefectFocus, matchesDefectQuery, orderDefects, paginateDefects, sameDefectFocus, summarizeDefects,
  type DefectFocus, type DefectGroupBy, type DefectKind, type DefectRow,
} from "@/lib/defects-report";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-defects.css";

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
const KIND_COLOR: Record<DefectKind, string> = { retire: "var(--nx-warn)", lost: "var(--nx-crit)" };
const GROUPS: { key: DefectGroupBy; label: string }[] = [
  { key: "date", label: "ตามวันที่" },
  { key: "category", label: "ตามประเภท" },
  { key: "department", label: "ตามแผนกเดิม" },
];
const RING = 2 * Math.PI * 80;
// เฉดของแถบสัดส่วนประเภท — เข้ม→จาง ตามลำดับมาก→น้อย (ประเภทที่ 6 เป็นต้นไปใช้เฉดสุดท้าย)
const SHADES = [0.85, 0.58, 0.42, 0.3, 0.22, 0.16];
const shade = (i: number) => `rgb(var(--nx-w) / ${SHADES[Math.min(i, SHADES.length - 1)]})`;
const LIST_ID = "nxdf-list";

/**
 * หน้าอุปกรณ์ชำรุด / สูญหาย (ธีม nx) — แบบที่อนุมัติ: docs/mockups/defects-nx-minimal-b.html
 * ชิ้นส่วนสรุปทุกชิ้นกดได้: กรองรายการด้านล่างแล้วเลื่อนลงไปให้ (กดซ้ำเพื่อเอาตัวกรองออก)
 * ตัวเลข การกรอง การจัดกลุ่ม และการแบ่งหน้า มาจาก lib/defects-report.ts ทั้งหมด — ที่นี่ไม่คำนวณเอง
 * วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว
 */
export function DefectsView({ rows, fromMonth, toMonth, periodLabel, rangeLabel, generatedAt, canEdit, toolbar, reportAction }: {
  rows: DefectRow[];
  /** เดือนแรกและเดือนสุดท้ายของช่วงที่เลือก (ปี ค.ศ. × 12 + เดือน) ตามเวลาไทย */
  fromMonth: number; toMonth: number;
  periodLabel: string; rangeLabel: string; generatedAt: string;
  /** มีสิทธิ์ asset:update — เห็นปุ่มแก้ไข/ลบ (action ฝั่ง server ตรวจซ้ำอยู่แล้ว) */
  canEdit: boolean;
  toolbar: ReactNode;
  /** ปุ่ม "แจ้งอุปกรณ์ชำรุด / สูญหาย" (ไม่มีสิทธิ์ = null) */
  reportAction: ReactNode;
}) {
  const [focus, setFocus] = useState<DefectFocus | null>(null);
  const [query, setQuery] = useState("");
  const [groupBy, setGroupBy] = useState<DefectGroupBy>("date");
  const [openId, setOpenId] = useState<number | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFECT_PAGE_SIZES[0]);

  const sum = useMemo(() => summarizeDefects(rows), [rows]);
  const months = useMemo(() => defectMonths(rows, fromMonth, toMonth), [rows, fromMonth, toMonth]);
  const shown = useMemo(() => orderDefects(rows.filter((r) => matchesDefectFocus(r, focus) && matchesDefectQuery(r, query)), groupBy), [rows, focus, query, groupBy]);
  const page = paginateDefects(shown, pageNo, pageSize);
  const groups = groupDefects(page.rows, shown, groupBy);
  const n = sum.n;
  const byDate = groupBy === "date";
  const cols = byDate ? 7 : 8;
  const longSpan = toMonth - fromMonth + 1 > 12;
  const monthMax = Math.max(1, ...months.map((m) => m.retire + m.lost));

  function toList(smooth: boolean) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(LIST_ID)?.scrollIntoView({ behavior: smooth && !calm ? "smooth" : "auto", block: "start" });
  }
  function pick(next: DefectFocus) {
    const value = sameDefectFocus(focus, next) ? null : next;
    setFocus(value);
    setPageNo(1);
    setOpenId(null);
    if (value) toList(true);
  }
  function turn(to: number) {
    setPageNo(to);
    setOpenId(null);
    toList(false);
  }
  const on = (f: DefectFocus) => sameDefectFocus(focus, f);

  const ring = DEFECT_KINDS.map((k, i) => {
    const count = sum.kinds[k];
    if (!count || !n) return null;
    const before = DEFECT_KINDS.slice(0, i).reduce((s, x) => s + sum.kinds[x], 0);
    const dash = Math.max(0, (count / n) * RING - (count === n ? 0 : 3));
    return <circle key={k} cx={100} cy={100} r={80} fill="none" strokeWidth={14} stroke={KIND_COLOR[k]} strokeDasharray={`${dash} ${RING - dash}`} strokeDashoffset={-(before / n) * RING} transform="rotate(-90 100 100)" />;
  });
  const dash = <span className="nxrp-dash">—</span>;

  const row = (r: DefectRow) => {
    const isOpen = openId === r.id;
    return (
      <Fragment key={r.id}>
        <tr className={cn("row", isOpen && "open")}>
          <td className="c-a"><b>{r.assetLabel}</b><span className="nxrp-id" translate="no">{r.assetId}</span></td>
          {!byDate && <td className="c-d"><span className="k">วันที่</span>{r.dateLabel}</td>}
          <td className="c-t"><span className="k">ประเภท</span>{r.category}</td>
          <td className="c-s"><span className="k">สถานะ</span><span className="nxrp-pill" style={{ "--c": KIND_COLOR[r.kind] } as CSSProperties}>{DEFECT_KIND_LABEL[r.kind]}</span></td>
          <td className="c-g"><span className="k">แผนกเดิม</span>{r.department ?? dash}</td>
          <td className="c-u"><span className="k">ผู้ใช้เดิม</span>{r.employee ?? dash}</td>
          <td className="c-n"><span className="k">สาเหตุ</span>{r.notes ? <p>{r.notes}</p> : dash}</td>
          <td className="c-x">
            <button type="button" className="nxdf-tog" aria-expanded={isOpen} aria-label={`${isOpen ? "ซ่อน" : "ดู"}รายละเอียดรายการ ${r.assetId}`} onClick={() => setOpenId(isOpen ? null : r.id)}>
              <ChevronDown aria-hidden="true" />
            </button>
          </td>
        </tr>
        {isOpen && (
          <tr className="more">
            <td colSpan={cols}>
              <dl className="nxdf-more">
                <div><dt>สาเหตุ / รายละเอียด</dt><dd>{r.notes ?? dash}</dd></div>
                <div><dt>ที่ตั้งเดิม</dt><dd>{r.location ?? dash}</dd></div>
                <div><dt>ผู้บันทึก</dt><dd>{r.recordedBy ?? dash}</dd></div>
                <div><dt>บันทึกเมื่อ</dt><dd>{r.recordedLabel}</dd></div>
                <div className="nxdf-more-act">
                  {canEdit && <DefectRowActions id={r.id} assetTag={r.assetId} notes={r.notes} movementDate={r.dayKey} movementType={r.kind} />}
                  <Link href={`/assets/item/${r.assetId}`} className="nxr-btn"><ArrowUpRight aria-hidden="true" />เปิดหน้าอุปกรณ์</Link>
                </div>
              </dl>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div className="nxr nxrp nxdf">
      <div className="nxr-wrap nx-enter">
        {toolbar}

        <header className="nxrp-title">
          <div>
            <h1>อุปกรณ์ชำรุด / สูญหาย</h1>
            <p><b>{periodLabel}</b> · {rangeLabel}</p>
          </div>
          <div className="nxdf-head-r">
            <p>ข้อมูล ณ {generatedAt}</p>
            {reportAction}
          </div>
        </header>

        <div className="nxdf-sum">
          <section className="nx-card nxdf-c">
            <h2>ชำรุดกับสูญหาย</h2>
            {n ? (
              <div className="nxrp-ringrow">
                <div className="nxrp-ring">
                  <svg viewBox="0 0 200 200" aria-hidden="true">
                    <circle cx={100} cy={100} r={80} fill="none" strokeWidth={14} style={{ stroke: "rgb(var(--nx-w) / 0.05)" }} />
                    {ring}
                  </svg>
                  <div><b>{n}</b><span>รายการทั้งหมด</span></div>
                </div>
                <div className="nxrp-rows">
                  {DEFECT_KINDS.map((k) => (
                    <button key={k} type="button" className="nxrp-row" aria-pressed={on({ by: "kind", kind: k })} onClick={() => pick({ by: "kind", kind: k })}>
                      <i style={{ background: KIND_COLOR[k] }} /><span>{DEFECT_KIND_LABEL[k]}</span><b>{sum.kinds[k]}</b><em>{pct(sum.kinds[k], n)}</em>
                    </button>
                  ))}
                </div>
              </div>
            ) : <div className="nxrp-empty">ไม่มีรายการในช่วงนี้</div>}
          </section>

          <section className="nx-card nxdf-c">
            <header>
              <h2>จำนวนแยกตามเดือน</h2>
              <div className="nxrp-key">
                {DEFECT_KINDS.map((k) => <span key={k} style={{ "--c": KIND_COLOR[k] } as CSSProperties}>{DEFECT_KIND_LABEL[k]}</span>)}
              </div>
            </header>
            {n ? (
              <div className="nxdf-months">
                {months.map((m, i) => {
                  const count = m.retire + m.lost;
                  const target: DefectFocus = { by: "month", index: m.index };
                  return (
                    <button key={m.index} type="button" className={cn("nxdf-mo", count > 0 && "has")} disabled={!count} aria-pressed={count ? on(target) : undefined}
                      aria-label={`${defectMonthLabel(m.index)} ชำรุด ${m.retire} สูญหาย ${m.lost}`} title={`${defectMonthLabel(m.index)}: ชำรุด ${m.retire} · สูญหาย ${m.lost}`} onClick={() => pick(target)}>
                      <b>{count || ""}</b>
                      <span className="bar" style={{ "--h": `${(count / monthMax) * 100}%` } as CSSProperties}>
                        {m.lost > 0 && <i style={{ "--v": m.lost, "--c": KIND_COLOR.lost } as CSSProperties} />}
                        {m.retire > 0 && <i style={{ "--v": m.retire, "--c": KIND_COLOR.retire } as CSSProperties} />}
                      </span>
                      <span>{defectMonthShort(m.index)}</span>
                      <em>{i === 0 || m.index % 12 === 0 || longSpan ? defectMonthYear(m.index) : ""}</em>
                    </button>
                  );
                })}
              </div>
            ) : <div className="nxrp-empty">ไม่มีรายการในช่วงนี้</div>}
          </section>

          <section className="nx-card nxdf-c nxdf-cats">
            <header>
              <h2>ประเภทอุปกรณ์</h2>
              {sum.categories.length > 0 && <span className="nxdf-cats-n">{sum.categories.length} ประเภท</span>}
            </header>
            {n ? (
              <>
                <div className="nxdf-seg" aria-hidden="true">
                  {sum.categories.map((c, i) => <i key={c.name} style={{ "--v": c.n, "--c": shade(i) } as CSSProperties} />)}
                </div>
                <div className="nxdf-leg">
                  {sum.categories.map((c, i) => (
                    <button key={c.name} type="button" className="nxdf-cat" aria-pressed={on({ by: "category", name: c.name })} onClick={() => pick({ by: "category", name: c.name })}>
                      <i style={{ "--c": shade(i) } as CSSProperties} />
                      <span className="n">{c.name}{i === 0 && <small>พบมากสุด</small>}</span>
                      <b>{c.n}</b><em>{pct(c.n, n)}</em>
                    </button>
                  ))}
                </div>
              </>
            ) : <div className="nxrp-empty">ไม่มีรายการในช่วงนี้</div>}
          </section>
        </div>

        <section className="nxrp-box nx-still nxrp-list-anchor" id={LIST_ID} aria-label="รายการอุปกรณ์ชำรุด / สูญหาย">
          <div className="nxrp-bh">
            <h2>รายการ · {focus || query.trim() ? `${shown.length} จาก ${n} รายการ` : `${n} รายการ`}</h2>
            <div className="nxrp-bh-r">
              {focus && (
                <button type="button" className="nxrp-fx" aria-label={`เอาตัวกรอง ${defectFocusLabel(focus)} ออก`} onClick={() => { setFocus(null); setPageNo(1); }}>{defectFocusLabel(focus)}<X aria-hidden="true" /></button>
              )}
            </div>
          </div>
          <div className="nxdf-tools">
            <input type="search" className="nxdf-q" value={query} placeholder="ค้นหารหัส ยี่ห้อ แผนก หรือสาเหตุ" aria-label="ค้นหาในรายการ"
              onChange={(e) => { setQuery(e.target.value); setPageNo(1); setOpenId(null); }} />
            <div className="nx-seg" role="group" aria-label="การจัดกลุ่มรายการ">
              {GROUPS.map((g) => (
                <button key={g.key} type="button" aria-pressed={groupBy === g.key} onClick={() => { setGroupBy(g.key); setPageNo(1); setOpenId(null); }}>{g.label}</button>
              ))}
            </div>
          </div>

          {shown.length ? (
            <>
              <table className="nxdf-led">
                <thead>
                  <tr>
                    <th className="w-a">อุปกรณ์</th>
                    {!byDate && <th className="w-d">วันที่</th>}
                    <th className="w-t">ประเภท</th><th className="w-s">สถานะ</th><th className="w-g">แผนกเดิม</th><th className="w-u">ผู้ใช้เดิม</th><th>สาเหตุ</th>
                    <th className="w-x"><span className="nx-sr">รายละเอียด</span></th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.key}>
                    <tr className="grp"><th colSpan={cols} scope="colgroup">{g.label}<span>{g.total} รายการ</span></th></tr>
                    {g.rows.map(row)}
                  </tbody>
                ))}
              </table>
              {shown.length > DEFECT_PAGE_SIZES[0] && (
                <div className="nxdf-pager">
                  <p>แสดง <b>{page.from}–{page.to}</b> จาก <b>{shown.length}</b> รายการ</p>
                  <div className="nxdf-pager-r">
                    <Select className="nxrp-sel" value={pageSize} aria-label="จำนวนรายการต่อหน้า" onChange={(e) => { setPageSize(Number(e.target.value)); setPageNo(1); setOpenId(null); }}>
                      {DEFECT_PAGE_SIZES.map((s) => <option key={s} value={s}>{`หน้าละ ${s} รายการ`}</option>)}
                    </Select>
                    <button type="button" className="nxr-btn" disabled={page.page <= 1} onClick={() => turn(page.page - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                    <span className="pg" aria-live="polite">หน้า {page.page} จาก {page.pages}</span>
                    <button type="button" className="nxr-btn" disabled={page.page >= page.pages} onClick={() => turn(page.page + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="nxrp-none">
              <b>{n ? "ไม่มีรายการที่ตรงกับที่เลือก" : "ไม่มีอุปกรณ์ชำรุดหรือสูญหายในช่วงนี้"}</b>
              {n ? "ลบคำค้นหรือกดปุ่มตัวกรองด้านบนเพื่อเอาออก" : "ลองเลือกช่วงเวลาที่กว้างขึ้น เช่น ปีนี้ หรือกำหนดเอง"}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
