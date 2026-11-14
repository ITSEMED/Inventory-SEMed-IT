"use client";

/**
 * EmployeeDepartmentDashboard — สรุปจำนวนพนักงานแยกตามแผนก + คนเข้า-คนออก + รายชื่อทั้งหมดต่อแผนก
 * ธีม nx (ตัวย่อ nxed-, โครงหน้า <DataPage>) — ต้องอยู่ใต้ .nasx ของ page.tsx
 *
 * ไม่ใช้ <DataTable> เพราะข้อมูลไม่ใช่ตารางแบนแถวเดียว — เป็นรายการที่ "จัดกลุ่มตามแผนก" ก่อน
 * แล้วแต่ละกลุ่มโชว์เป็นการ์ดคน (รูป+ชื่อ+ตำแหน่ง) ไม่ใช่คอลัมน์ตัวเลข/ข้อความเรียงแถว
 * ค้นหาใช้ตัวกรองฝั่ง client ธรรมดา (ข้อมูลทั้งระบบมีระดับร้อยคน ไม่ต้อง server-side search)
 *
 * "คนเข้า-คนออก" คำนวณจาก Employee.hireDate/resignDate ที่เพิ่งเปิดใช้ 2569-09-01 — ข้อมูลเก่า
 * (คนที่มีอยู่ก่อนหน้านั้น) ยังไม่มีวันที่เหล่านี้จนกว่าจะมีคนกรอกย้อนหลังทีละคน ตัวเลข "เข้า/ออก" จึง
 * นับได้เฉพาะคนที่ระบุวันที่ไว้แล้ว — แถบเตือนด้านล่างบอกจำนวนคนที่ยังไม่ระบุ กันตัวเลขหลอกตาว่าครบ
 * สูตรทั้งหมดมาจากจุดเดียว: src/lib/employee-turnover.ts (deptTurnover/turnoverRangeForPreset)
 * ห้ามคำนวณ % หรือช่วงวันที่ซ้ำเองที่นี่
 *
 * กราฟวาดด้วย CSS ล้วน (แท่งแนวนอน มีตัวเลขกำกับทุกแท่ง จึงไม่ต้องมี tooltip) — สีมาจาก token ของธีมเท่านั้น
 */

import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { Search, Building2, AlertTriangle, BarChart3, Table2 } from "lucide-react";
import { DataPage } from "@/components/settings/nx-data-parts";
import { initials } from "@/lib/user-display";
import { employeeDisplayName } from "@/lib/utils";
import { deptTurnover, turnoverRangeForPreset, TURNOVER_PRESET_LABEL, type TurnoverPreset, type DeptTurnover } from "@/lib/employee-turnover";
import "./nx-settings-empdash.css";

export type DeptPerson = {
  id: number;
  name: string;
  nickname: string | null;
  jobTitle: string | null;
  employeeCode: string | null;
  isActive: boolean;
  photoUrl: string | null;
  /** yyyy-mm-dd — null = ยังไม่ระบุ (ดูคอมเมนต์หัวไฟล์) */
  hireDate: string | null;
  resignDate: string | null;
};

export type DeptGroup = {
  id: number | null;
  name: string;
  code: string | null;
  people: DeptPerson[];
};

type BarRow = { name: string; value: number; id: number | null };
type TurnoverBarRow = { name: string; joined: number; left: number; id: number | null };
type SortMode = "count" | "joined" | "left";

const PRESETS: TurnoverPreset[] = ["3m", "6m", "12m", "fiscal"];
const SORTS: { key: SortMode; label: string }[] = [
  { key: "count", label: "จำนวนคน" },
  { key: "joined", label: "เข้ามากสุด" },
  { key: "left", label: "ออกมากสุด" },
];
const pct = (v: number, max: number) => ({ "--p": `${max > 0 ? Math.max(0, (v / max) * 100) : 0}%` }) as CSSProperties;

export function EmployeeDepartmentDashboard({ groups, totalEmployees }: { groups: DeptGroup[]; totalEmployees: number }) {
  const [q, setQ] = useState("");
  const [preset, setPreset] = useState<TurnoverPreset>("3m");
  const [sortMode, setSortMode] = useState<SortMode>("count");
  const [asTable, setAsTable] = useState(false);

  const activeCount = useMemo(() => groups.reduce((s, g) => s + g.people.filter((p) => p.isActive).length, 0), [groups]);
  const inactiveCount = totalEmployees - activeCount;

  // ช่วงเวลาคำนวณครั้งเดียวต่อการ render (ไม่ผูก Date.now() ใน useMemo deps — preset พอแล้ว, วันนี้ไม่เปลี่ยนกลางอากาศ)
  const range = useMemo(() => turnoverRangeForPreset(preset), [preset]);

  const turnoverByDept = useMemo(() => {
    const m = new Map<number | null, DeptTurnover>();
    for (const g of groups) m.set(g.id, deptTurnover(g.people, range));
    return m;
  }, [groups, range]);

  const overall = useMemo(() => deptTurnover(groups.flatMap((g) => g.people), range), [groups, range]);
  const overallLeftRatePct = overall.headcountAtStart > 0 ? Math.round((overall.left / overall.headcountAtStart) * 1000) / 10 : 0;
  const totalUnknownHireDate = overall.unknownHireDate;
  const totalUnknownResignDate = overall.unknownResignDate;

  const barData: BarRow[] = useMemo(
    () => groups.slice(0, 12).map((g) => ({ name: g.name, value: g.people.length, id: g.id })),
    [groups]
  );
  const barMax = barData.reduce((m, r) => Math.max(m, r.value), 0);
  const barTotal = barData.reduce((s, r) => s + r.value, 0);

  // กราฟเทียบ "เข้า vs ออก" — เรียงแผนกที่มีความเคลื่อนไหวมากสุดก่อน (เข้า+ออก) แสดง 12 แผนกแรก
  // ออกวาดไปทางซ้าย เข้าวาดไปทางขวา (อ่านง่ายกว่าซ้อนแท่งเดียวกัน)
  const turnoverBarData: TurnoverBarRow[] = useMemo(() => {
    return groups
      .map((g) => {
        const t = turnoverByDept.get(g.id);
        return { name: g.name, joined: t?.joined ?? 0, left: t?.left ?? 0, id: g.id };
      })
      .filter((r) => r.joined > 0 || r.left > 0)
      .sort((a, b) => (b.joined + b.left) - (a.joined + a.left))
      .slice(0, 12);
  }, [groups, turnoverByDept]);
  const turnoverMax = turnoverBarData.reduce((m, r) => Math.max(m, r.joined, r.left), 0);

  const needle = q.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    let list = groups;
    if (needle) {
      list = groups
        .map((g) => ({
          ...g,
          people: g.people.filter((p) =>
            [p.name, p.nickname, p.jobTitle, p.employeeCode, g.name].some((v) => v?.toLowerCase().includes(needle))
          ),
        }))
        .filter((g) => g.people.length > 0);
    }
    if (sortMode === "count") return [...list].sort((a, b) => b.people.length - a.people.length);
    return [...list].sort((a, b) => {
      const ta = turnoverByDept.get(a.id);
      const tb = turnoverByDept.get(b.id);
      const va = sortMode === "joined" ? ta?.joined ?? 0 : ta?.left ?? 0;
      const vb = sortMode === "joined" ? tb?.joined ?? 0 : tb?.left ?? 0;
      return vb - va;
    });
  }, [groups, needle, sortMode, turnoverByDept]);

  const presetLabel = TURNOVER_PRESET_LABEL[preset];

  return (
    <DataPage
      className="nxed"
      title="ภาพรวมพนักงานตามแผนก"
      sub={`${totalEmployees} คน · ${groups.length} แผนก`}
      back={{ href: "/settings?tab=emp", label: "ทะเบียนพนักงาน" }}
    >
      <div className="nxed-body">
        {/* ช่วงเวลาที่ใช้คำนวณคนเข้า-คนออก */}
        <div className="nxed-ctl">
          <span>ช่วงเวลาคนเข้า-ออก:</span>
          <div role="group" aria-label="เลือกช่วงเวลาคนเข้า-ออก">
            {PRESETS.map((p) => (
              <button key={p} type="button" className="nxdm-chip" aria-pressed={preset === p} onClick={() => setPreset(p)}>
                {TURNOVER_PRESET_LABEL[p]}
              </button>
            ))}
          </div>
        </div>

        {(totalUnknownHireDate > 0 || totalUnknownResignDate > 0) && (
          <div className="nxdm-box warn nxed-warn">
            <AlertTriangle aria-hidden="true" />
            <p>
              {totalUnknownHireDate > 0 && (
                <>ยังไม่ระบุวันที่เริ่มงาน {totalUnknownHireDate} คน ({Math.round((totalUnknownHireDate / totalEmployees) * 100)}%){totalUnknownResignDate > 0 ? " · " : " — "}</>
              )}
              {totalUnknownResignDate > 0 && (
                <>พ้นสภาพแล้วแต่ไม่ระบุวันที่พ้นสภาพ {totalUnknownResignDate} คน — </>
              )}
              ตัวเลขคนเข้า/ออกด้านล่างอาจต่ำกว่าความจริง กรอกย้อนหลังได้ที่{" "}
              <Link href="/settings?tab=emp" className="nxed-lnk">ทะเบียนพนักงาน</Link>
            </p>
          </div>
        )}

        <div className="nxdm-tiles" style={{ "--n": 4 } as CSSProperties}>
          <section className="nx-card nx-still nxdm-tile">
            <h3>พนักงานทั้งหมด</h3>
            <strong>{totalEmployees}</strong>
            <small>{groups.length} แผนก · ทำงานอยู่ {activeCount} · พ้นสภาพ {inactiveCount}</small>
          </section>
          <section className="nx-card nx-still nxdm-tile">
            <h3>เข้าใหม่ในช่วง</h3>
            <strong>{overall.joined}</strong>
            <small>{presetLabel}</small>
          </section>
          <section className="nx-card nx-still nxdm-tile">
            <h3>พ้นสภาพในช่วง</h3>
            <strong>{overall.left}</strong>
            <small>{presetLabel}</small>
          </section>
          <section className="nx-card nx-still nxdm-tile">
            <h3>อัตราออก</h3>
            <strong>{overallLeftRatePct}%</strong>
            <small>จากฐาน {overall.headcountAtStart} คนก่อนช่วงนี้</small>
          </section>
        </div>

        {(barData.length > 0 || turnoverBarData.length > 0) && (
          <div className={turnoverBarData.length > 0 && barData.length > 0 ? "nxdm-two" : undefined}>
            {barData.length > 0 && (
              <section className="nxdm-sec">
                <h2>
                  <span>จำนวนพนักงานตามแผนก</span>
                  <button type="button" className="nxr-btn" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
                    {asTable ? <><BarChart3 aria-hidden="true" />ดูเป็นกราฟ</> : <><Table2 aria-hidden="true" />ดูเป็นตาราง</>}
                  </button>
                </h2>
                <div className="nx-card nx-still nxed-pad">
                  {asTable ? (
                    <div className="nxed-tblw">
                      <table className="nxed-tbl">
                        <thead>
                          <tr><th>รายการ</th><th>คน</th><th>สัดส่วน</th></tr>
                        </thead>
                        <tbody>
                          {barData.map((r) => (
                            <tr key={r.id ?? "none"}>
                              <td>{r.name}</td>
                              <td>{r.value.toLocaleString()}</td>
                              <td>{barTotal > 0 ? `${((r.value / barTotal) * 100).toFixed(1)}%` : "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr><td>รวม</td><td>{barTotal.toLocaleString()}</td><td /></tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <div className="nxed-bars" role="list">
                      {barData.map((r) => (
                        <div key={r.id ?? "none"} role="listitem" className="nxed-bar" title={`${r.name}: ${r.value} คน`}>
                          <span>{r.name}</span>
                          <span className="nxed-track" aria-hidden="true"><i style={pct(r.value, barMax)} /></span>
                          <b>{r.value}<span className="sr-only"> คน</span></b>
                        </div>
                      ))}
                    </div>
                  )}
                  {groups.length > 12 && (
                    <p className="nxdm-note">แสดงกราฟ 12 แผนกแรกที่มีคนมากที่สุด — รายชื่อทุกแผนกอยู่ด้านล่างครบ</p>
                  )}
                </div>
              </section>
            )}

            {turnoverBarData.length > 0 && (
              <section className="nxdm-sec">
                <h2><span className="nxed-sech" style={{ minHeight: 44 }}>คนเข้า-คนออกตามแผนก ({presetLabel})</span></h2>
                <div className="nx-card nx-still nxed-pad">
                  <div className="nxed-bars" role="list">
                    {turnoverBarData.map((r) => (
                      <div key={r.id ?? "none"} role="listitem" className="nxed-tv" title={`${r.name}: เข้า ${r.joined} คน · ออก ${r.left} คน`}>
                        <span>{r.name}</span>
                        <b><span className="sr-only">ออก </span>{r.left}</b>
                        <span className="nxed-half out" aria-hidden="true">{r.left > 0 && <i style={pct(r.left, turnoverMax)} />}</span>
                        <span className="nxed-half in" aria-hidden="true">{r.joined > 0 && <i style={pct(r.joined, turnoverMax)} />}</span>
                        <b className="in"><span className="sr-only">เข้า </span>{r.joined}</b>
                      </div>
                    ))}
                  </div>
                  <div className="nxed-leg">
                    <span><i className="out" aria-hidden="true" />ออก (ซ้าย)</span>
                    <span><i className="in" aria-hidden="true" />เข้า (ขวา)</span>
                    <span>แสดงเฉพาะแผนกที่มีความเคลื่อนไหวในช่วงนี้ สูงสุด 12 แผนก</span>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        <div className="nxdm-tools">
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ค้นหาชื่อ, ชื่อเล่น, ตำแหน่ง, รหัสพนักงาน หรือชื่อแผนก…"
              aria-label="ค้นหาพนักงานหรือแผนก"
            />
          </label>
          <div className="nxed-ctl">
            <span>เรียงตาม:</span>
            <div role="group" aria-label="เรียงการ์ดแผนก">
              {SORTS.map((o) => (
                <button key={o.key} type="button" className="nxdm-chip" aria-pressed={sortMode === o.key} onClick={() => setSortMode(o.key)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredGroups.length === 0 ? (
          <div className="nx-card nx-still nxdm-empty">
            <b>ไม่พบผลลัพธ์</b>
            ไม่มีพนักงานหรือแผนกที่ตรงกับ &quot;{q}&quot;
          </div>
        ) : (
          <div className="nxed-grid">
            {filteredGroups.map((g) => (
              <DeptCard key={g.id ?? "none"} group={g} turnover={turnoverByDept.get(g.id)} presetLabel={presetLabel} />
            ))}
          </div>
        )}
      </div>
    </DataPage>
  );
}

/** รูปพนักงาน — โหลดไม่ได้ (signed URL หมดอายุ) หรือไม่มีรูป ใช้อักษรย่อแทน */
function PersonAvatar({ src, fullName }: { src: string | null; fullName: string }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="nxed-av" src={src} alt={fullName} width={34} height={34} loading="lazy" onError={() => setBroken(true)} />;
  }
  return <span className="nxed-av" aria-hidden="true">{initials(fullName)}</span>;
}

function DeptCard({ group, turnover, presetLabel }: { group: DeptGroup; turnover: DeptTurnover | undefined; presetLabel: string }) {
  const activeInGroup = group.people.filter((p) => p.isActive).length;
  const t = turnover;
  const hasKnownDates = t && t.headcountAtStart > 0;
  const joinedPct = t ? Math.round(t.joinedPct * 10) / 10 : 0;
  const leftPct = t ? Math.round(t.leftPct * 10) / 10 : 0;
  const net = t?.net ?? 0;

  return (
    <section className="nx-card nx-still nxed-dept">
      <header>
        <h3><Building2 aria-hidden="true" />{group.name}</h3>
        <div className="nxed-pills">
          {t && net !== 0 && (
            <span className={`nxed-pill ${net > 0 ? "up" : "down"}`} title={`สุทธิในช่วง${presetLabel}`}>
              <span className="sr-only">สุทธิ </span>{net > 0 ? `+${net}` : net}
            </span>
          )}
          <span className="nxed-pill">{group.people.length} คน</span>
        </div>
      </header>
      {group.code && <p className="nxed-sub">รหัสแผนก {group.code}</p>}
      {activeInGroup < group.people.length && (
        <p className="nxed-sub">ทำงานอยู่ {activeInGroup} · พ้นสภาพ {group.people.length - activeInGroup}</p>
      )}

      {/* แถบ % คนเข้า-คนออก (เทียบกับฐานหัวคนก่อนช่วงที่เลือก)
          แผนกที่ headcountAtStart = 0 (ตั้งใหม่ ทุกคนเข้าในช่วงนี้) ยังต้องโชว์จำนวนคนเข้า/ออก —
          ซ่อนทั้งบล็อกจะขัดกับป้ายสุทธิ (+5) ที่หัวการ์ดซึ่งโชว์อยู่แล้ว — แค่ไม่มี % ให้คิดเท่านั้น */}
      {t && (t.joined > 0 || t.left > 0) ? (
        <div className="nxed-flow">
          {hasKnownDates && (
            <div
              role="img"
              aria-label={`ในช่วง${presetLabel}: เข้า ${t.joined} คน (${joinedPct}%), ออก ${t.left} คน (${leftPct}%), จากฐาน ${t.headcountAtStart} คน`}
              className="nxed-mix"
            >
              {joinedPct > 0 && <i className="in" style={{ width: `${Math.min(100, joinedPct)}%` }} />}
              {leftPct > 0 && <i className="out" style={{ width: `${Math.min(100, leftPct)}%` }} />}
            </div>
          )}
          <p className="nxed-sub">
            {hasKnownDates
              ? `เข้า ${t.joined} (${joinedPct}%) · ออก ${t.left} (${leftPct}%)`
              : `เข้า ${t.joined} · ออก ${t.left} (ไม่มีฐานหัวคนก่อนช่วงนี้ให้คิด %)`}
          </p>
        </div>
      ) : t && t.unknownHireDate > 0 && t.unknownHireDate === group.people.length ? (
        // ทั้งแผนกไม่มีใครระบุวันเริ่มงานเลย — ห้ามวาดแถบ 0% เพราะจะอ่านผิดเป็น "ไม่มีคนเข้าออก"
        <p className="nxed-sub">ยังไม่ระบุวันเริ่มงาน {t.unknownHireDate} คน</p>
      ) : null}

      <ul className="nxed-people">
        {group.people.map((p) => (
          <li key={p.id} className="nxed-person">
            <PersonAvatar src={p.photoUrl} fullName={p.name} />
            <div>
              <b>
                {employeeDisplayName(p.name, p.nickname)}
                {!p.isActive && <span className="nxed-off">พ้นสภาพ</span>}
              </b>
              <small>{p.jobTitle ?? "ไม่ระบุตำแหน่ง"}{p.employeeCode ? ` · ${p.employeeCode}` : ""}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
