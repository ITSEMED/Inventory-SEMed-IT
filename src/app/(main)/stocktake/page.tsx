import Link from "@/components/ui/link";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { listSessions } from "@/lib/actions/stocktake";
import { currentFiscalYearBE, daysUntil, formatDate } from "@/lib/utils";
import { getNameMap } from "@/lib/user-names.server";
import { OpenSessionDialog } from "@/components/stocktake/open-session-dialog";
import { StocktakeProgressCard } from "@/components/stocktake/stocktake-progress";
import "@/styles/nx-theme.css";
import "@/components/stocktake/nx-stocktake.css";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** รายการรอบตรวจนับ — ธีม nx แบบ A "เส้นทางเดินนับ" (docs/mockups/stocktake-nx-minimal.html) */
export default async function StocktakePage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const sessions = await listSessions();
  const nameMap = await getNameMap(sessions.map((s) => s.openedByEmail));
  const openRounds = sessions.filter((s) => s.status === "open");
  const closedRounds = sessions.filter((s) => s.status !== "open");
  const titleOf = (s: (typeof sessions)[number]) => s.title || `รอบตรวจนับปี ${s.fiscalYear}`;

  return (
    <PageShell title="ตรวจนับทรัพย์สินประจำปี" subtitle="รอบตรวจนับ + หลักฐาน ISO ประจำปี">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <div className="nxst">
            <div className="nxst-page nx-enter">
              <header className="nxst-head">
                <div>
                  <h1>ตรวจนับทรัพย์สินประจำปี</h1>
                  <p>เดินยืนยันว่าอุปกรณ์ยังอยู่จริง ปีละรอบ ทั้งองค์กร</p>
                </div>
                <div className="nxst-acts">
                  {/* หนึ่งหน้ามีปุ่มสีทึบปุ่มเดียว — มีรอบเปิดอยู่ ปุ่มหลักคือ "เริ่มนับ/นับต่อ" ของรอบนั้น */}
                  <OpenSessionDialog solid={openRounds.length === 0} currentFiscalYear={currentFiscalYearBE()} />
                </div>
              </header>

              {openRounds.map((s) => {
                const sum = s.summary;
                const days = Math.max(-(daysUntil(s.openedAt) ?? 0), 0);
                const by = s.openedByEmail ? ` โดย ${nameMap[s.openedByEmail] ?? s.openedByEmail}` : "";
                return (
                  <StocktakeProgressCard
                    key={s.id}
                    title={titleOf(s)}
                    open
                    totals={{ expected: sum?.totalExpected ?? 0, counted: sum?.totalCounted ?? 0, mismatch: sum?.totalMismatch ?? 0, unregistered: sum?.totalUnregistered ?? 0 }}
                    note={days > 0 ? `เปิดมา ${days.toLocaleString()} วัน` : "เปิดวันนี้"}
                    pendingLabel="ยังไม่นับ"
                    hrefFor={(v) => `/stocktake/${s.id}?view=${v}`}
                  >
                    <p className="nx-note" style={{ marginTop: 0 }}>ปีงบประมาณ {s.fiscalYear} · เปิดเมื่อ {formatDate(s.openedAt)}{by}</p>
                    <div className="nxst-acts">
                      <Link className="nxst-btn solid" href={`/stocktake/${s.id}/count`}>{sum && sum.totalCounted > 0 ? "นับต่อ" : "เริ่มนับ"}</Link>
                      <Link className="nxst-btn" href={`/stocktake/${s.id}`}>ดูรายการของรอบนี้</Link>
                    </div>
                  </StocktakeProgressCard>
                );
              })}

              {sessions.length === 0 ? (
                <div className="nxst-empty">
                  <b>ยังไม่เคยเปิดรอบตรวจนับ</b>
                  เปิดรอบแรกเพื่อเริ่มเดินยืนยันอุปกรณ์ทั้งองค์กร
                </div>
              ) : (
                <section className="nxst-rounds">
                  <h2>รอบที่ปิดแล้ว</h2>
                  {closedRounds.length === 0 ? (
                    <div className="nxst-empty">
                      <b>ยังไม่มีรอบที่ปิดแล้ว</b>
                      ปิดรอบแล้วผลนับจะเก็บไว้ที่นี่เป็นหลักฐาน ISO
                    </div>
                  ) : (
                    closedRounds.map((s) => (
                      <Link key={s.id} className="nxst-round" href={`/stocktake/${s.id}`}>
                        <div>
                          <b>{titleOf(s)}</b>
                          <span>ปีงบประมาณ {s.fiscalYear}{s.closedAt ? ` · ปิดเมื่อ ${formatDate(s.closedAt)}` : ""}</span>
                        </div>
                        <span className="n">
                          {s.summary
                            ? `นับได้ ${s.summary.totalCounted.toLocaleString()} / ${s.summary.totalExpected.toLocaleString()} เครื่อง · หาไม่เจอ ${Math.max(s.summary.totalExpected - s.summary.totalCounted, 0).toLocaleString()}`
                            : "ไม่มีตัวเลข ณ วันปิดรอบ"}
                        </span>
                        <span className="nx-meta">ดูหลักฐาน →</span>
                      </Link>
                    ))
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
