import Link from "@/components/ui/link";
import { ReportPage } from "@/components/reports/nx-report-page";
import { requireCap } from "@/lib/actions/_session";
import { loadSatisfactionItems } from "@/lib/reports/satisfaction";
import { summarizeSatisfaction, filterItems, parseFilter, parsePeriod, PERIODS, LOW_RATING_MAX, type ClosedItem, type SatisfactionFilter } from "@/lib/reports/satisfaction.pure";
import { TH_TIME_ZONE } from "@/lib/utils";
import "@/components/reports/nx-report-satisfaction.css";

export const dynamic = "force-dynamic";

/**
 * ความพึงพอใจผู้แจ้ง — ภาพรวมทีม แยกช่องรับงาน (ดาวรายคนอยู่ที่ /performance)
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 7 · ตัวเลขทั้งหมดมาจาก summarizeSatisfaction()
 * คะแนนยังน้อย จึงวาง "อัตราตอบกลับ" ก่อนคะแนนเฉลี่ย · ชิ้นสรุปกดแล้วกรองรายการด้านล่าง
 */

const PAGE_SIZE = 20;
const MONTH_FMT = new Intl.DateTimeFormat("th-TH", { month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const DATE_FMT = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: TH_TIME_ZONE });
const KEY_FMT = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: TH_TIME_ZONE });
const monthKey = (iso: string) => KEY_FMT.format(new Date(iso)).slice(0, 7);
const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
const avg = (v: number | null) => (v == null ? "–" : v.toFixed(2));
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const hrefOf = (it: ClosedItem) => (it.kind === "design" ? `/design/${it.id}` : `/repairs/requests/${it.id}`);

export default async function SatisfactionReportPage({ searchParams }: {
  searchParams: Promise<{ p?: string; f?: string; page?: string }>;
}) {
  await requireCap("repair:view");
  const sp = await searchParams;
  const period = parsePeriod(sp.p);
  const filter = parseFilter(sp.f);

  const { items, channelOrder } = await loadSatisfactionItems(period.days);
  const s = summarizeSatisfaction(items, monthKey, channelOrder);

  const list = filterItems(items, filter);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const pageNum = Math.min(pages, Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1));
  const shown = list.slice((pageNum - 1) * PAGE_SIZE, pageNum * PAGE_SIZE);
  const comments = filterItems(items, "rated").filter((it) => it.comment?.trim());
  const unrated = s.closed - s.rated;
  const maxMonth = Math.max(1, ...s.months.map((m) => m.closed));
  const lowestRateChannel = s.channels.filter((c) => c.closed >= 3).sort((a, b) => a.rated / a.closed - b.rated / b.closed)[0];

  const q = (patch: { p?: string; f?: SatisfactionFilter; page?: number }) => {
    const u = new URLSearchParams();
    const p = patch.p ?? period.key; if (p !== "90") u.set("p", p);
    const f = patch.f ?? filter; if (f !== "rated") u.set("f", f);
    if (patch.page && patch.page > 1) u.set("page", String(patch.page));
    const str = u.toString();
    return `/reports/satisfaction${str ? `?${str}` : ""}`;
  };

  const tile = (f: SatisfactionFilter | null, label: string, value: string, unit: string, note: string, warn = false) => {
    const body = <><small>{label}</small><b>{value}<sub>{unit}</sub></b><span>{note}</span></>;
    if (!f) return <div className="nxsat-tile static">{body}</div>;
    return <Link href={q({ f })} className={`nxsat-tile${warn ? " warn" : ""}`} aria-current={filter === f ? "true" : undefined} scroll={false}>{body}</Link>;
  };

  const listTitle = filter === "unrated" ? "ปิดแล้วยังไม่ได้คะแนน" : filter === "low" ? `คะแนนต่ำ (1–${LOW_RATING_MAX} ดาว)` : "ใบที่ได้คะแนน";

  return (
    <ReportPage
      title="ความพึงพอใจผู้แจ้ง"
      subtitle="คะแนนจากผู้แจ้งหลังปิดงาน · ทุกช่องรับงานที่เปิดเก็บคะแนน + งานกราฟิก"
      sub={`งานที่ปิดใน ${period.label} ล่าสุด ${s.closed.toLocaleString("th-TH")} ใบ · ดาวรายคนดูที่หน้า IT Performance`}
      className="nxsat"
      actions={
        <div className="nx-seg" role="group" aria-label="ช่วงเวลา">
          {PERIODS.map((p) => <Link key={p.key} href={q({ p: p.key, page: 1 })} aria-current={p.key === period.key ? "true" : undefined} scroll={false}>{p.label}</Link>)}
        </div>
      }
    >
      <div className="nxsat-tiles">
        {tile("rated", "อัตราตอบกลับ", pct(s.responseRate).replace("%", ""), s.responseRate == null ? "" : "%", s.closed ? `ให้คะแนน ${s.rated} จาก ${s.closed} ใบที่ปิด` : "ยังไม่มีงานที่ปิดในช่วงนี้")}
        {tile(null, "คะแนนเฉลี่ย", avg(s.average), s.average == null ? "" : "/ 5", s.rated === 0 ? "ยังไม่มีคะแนน" : s.rated < 5 ? `จาก ${s.rated} คะแนน · ยังน้อยเกินสรุป` : `จาก ${s.rated} คะแนน`)}
        {tile("low", `คะแนนต่ำ (1–${LOW_RATING_MAX} ดาว)`, String(s.low), "ใบ", "ต้องติดตามทุกใบ", s.low > 0)}
        {tile("unrated", "ปิดแล้วยังไม่ได้คะแนน", String(unrated), "ใบ", "กดดูรายการ", unrated > 0)}
      </div>

      {s.closed > 0 && s.responseRate != null && s.responseRate < 0.5 && (
        <div className="nxsat-hint">
          <div>
            <b>คนให้คะแนนน้อย{s.low === 0 && s.rated > 0 ? " ไม่ใช่คะแนนต่ำ" : ""}</b>
            <p>
              {lowestRateChannel ? `${lowestRateChannel.label} ได้คะแนน ${lowestRateChannel.rated} จาก ${lowestRateChannel.closed} ใบ · ` : ""}
              ใบที่ปิดในหน้าคำร้องมีปุ่ม &quot;QR ให้คะแนน&quot; อยู่แล้ว ยื่นให้ผู้แจ้งสแกนตอนปิดงานจะได้คะแนนมากขึ้น
            </p>
          </div>
          {filter !== "unrated" && <Link href={q({ f: "unrated", page: 1 })} className="nxr-btn" scroll={false}>ดู {unrated} ใบที่ยังไม่ได้คะแนน</Link>}
        </div>
      )}

      <div className="nxsat-2">
        <section className="nxsat-card" aria-labelledby="sat-ch">
          <h2 id="sat-ch">แยกตามช่องรับงาน</h2>
          {s.channels.length === 0 ? <p className="nxsat-empty">ยังไม่มีงานที่ปิดในช่วงนี้</p> : (
            <div className="nxsat-scroll">
              <table className="nxsat-tbl">
                <thead><tr><th scope="col">ช่อง</th><th scope="col" className="n">ปิด</th><th scope="col" className="n">ให้คะแนน</th><th scope="col">อัตราตอบกลับ</th><th scope="col" className="n">เฉลี่ย</th></tr></thead>
                <tbody>
                  {s.channels.map((c) => (
                    <tr key={c.key}>
                      <td>{c.label}</td>
                      <td className="n">{c.closed}</td>
                      <td className="n">{c.rated}</td>
                      <td><span className="nxsat-rate"><i style={{ ["--p" as string]: `${Math.round((c.rated / c.closed) * 100)}%` }} aria-hidden="true" /><em>{pct(c.rated / c.closed)}</em></span></td>
                      <td className="n">{avg(c.average)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="nxsat-card" aria-labelledby="sat-mo">
          <h2 id="sat-mo">รายเดือน <small>ใบที่ปิด เทียบใบที่ได้คะแนน</small></h2>
          {s.months.length === 0 ? <p className="nxsat-empty">ยังไม่มีข้อมูล</p> : (
            <>
              <div className="nxsat-months" style={{ ["--n" as string]: s.months.length }} role="img"
                aria-label={s.months.map((m) => `${MONTH_FMT.format(new Date(`${m.key}-15T00:00:00Z`))} ปิด ${m.closed} ใบ ได้คะแนน ${m.rated}`).join(" · ")}>
                {s.months.map((m) => (
                  <div key={m.key} className="nxsat-mo">
                    <span className="cols" aria-hidden="true">
                      <i className="c" style={{ height: `${(m.closed / maxMonth) * 100}%` }} />
                      <i className="r" style={{ height: `${(m.rated / maxMonth) * 100}%` }} />
                    </span>
                    <b>{m.rated} / {m.closed}</b>
                    <span>{MONTH_FMT.format(new Date(`${m.key}-15T00:00:00Z`))}</span>
                  </div>
                ))}
              </div>
              <p className="nxsat-legend"><span className="c">ใบที่ปิด</span><span className="r">ได้คะแนน</span></p>
            </>
          )}
        </section>
      </div>

      <div className="nxsat-2">
        <section className="nxsat-card" aria-labelledby="sat-cm">
          <h2 id="sat-cm">ความเห็นจากผู้แจ้ง <small>{comments.length} ข้อความ</small></h2>
          {comments.length === 0 ? <p className="nxsat-empty">ยังไม่มีความเห็นในช่วงนี้</p> : (
            <ul className="nxsat-cm">
              {comments.slice(0, 8).map((c) => (
                <li key={`${c.kind}${c.id}`}>
                  <q>{c.comment}</q>
                  <small><span aria-label={`${c.rating} ดาว`}>{stars(c.rating ?? 0)}</span> · {c.channelLabel} · {DATE_FMT.format(new Date(c.ratedAt ?? c.closedAt))} · <Link href={hrefOf(c)}>{c.requestNo}</Link></small>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="nxsat-card" aria-labelledby="sat-ds">
          <h2 id="sat-ds">การกระจายคะแนน</h2>
          <div className="nxsat-dist">
            {[5, 4, 3, 2, 1].map((n) => (
              <div key={n}><span>{n} ดาว</span><i style={{ ["--p" as string]: `${s.rated ? (s.distribution[n] / s.rated) * 100 : 0}%` }} aria-hidden="true" /><em>{s.distribution[n]}</em></div>
            ))}
          </div>
        </section>
      </div>

      <section className="nxsat-card" aria-labelledby="sat-ls">
        <h2 id="sat-ls">{listTitle} <small>{list.length} ใบ</small></h2>
        {shown.length === 0 ? (
          <p className="nxsat-empty">{filter === "low" ? `ยังไม่มีใบที่ได้ 1–${LOW_RATING_MAX} ดาวในช่วงนี้` : filter === "unrated" ? "ทุกใบที่ปิดได้คะแนนแล้ว" : "ยังไม่มีคะแนนในช่วงนี้"}</p>
        ) : (
          <ul className="nxsat-list">
            {shown.map((it) => (
              <li key={`${it.kind}${it.id}`}>
                <Link href={hrefOf(it)}>
                  <span className="t"><b>{it.topic || it.requestNo}</b><small>{it.requestNo} · {it.channelLabel} · ปิด {DATE_FMT.format(new Date(it.closedAt))}</small></span>
                  {it.rating != null ? <span className="st" aria-label={`${it.rating} ดาว`}>{stars(it.rating)}</span> : <span className="st none">ยังไม่ให้คะแนน</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <nav className="nxsat-pager" aria-label="แบ่งหน้ารายการ">
            {pageNum > 1 ? <Link className="nxr-btn" href={q({ page: pageNum - 1 })} scroll={false}>ก่อนหน้า</Link> : <span />}
            <span>หน้า {pageNum} / {pages}</span>
            {pageNum < pages ? <Link className="nxr-btn" href={q({ page: pageNum + 1 })} scroll={false}>ถัดไป</Link> : <span />}
          </nav>
        )}
      </section>
    </ReportPage>
  );
}
