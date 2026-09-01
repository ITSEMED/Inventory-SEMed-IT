"use client";

/**
 * EmployeeDepartmentDashboard — สรุปจำนวนพนักงานแยกตามแผนก + คนเข้า-คนออก + รายชื่อทั้งหมดต่อแผนก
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
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Users, Building2, UserPlus, LogOut, TrendingDown, AlertTriangle } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { Input } from "@/components/ui/input";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import { cn, employeeDisplayName } from "@/lib/utils";
import { deptTurnover, turnoverRangeForPreset, TURNOVER_PRESET_LABEL, type TurnoverPreset, type DeptTurnover } from "@/lib/employee-turnover";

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
type TurnoverBarRow = { name: string; joined: number; leftNeg: number; left: number; id: number | null };
type SortMode = "count" | "joined" | "left";

function DeptTick({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value: string }; fill?: string }) {
  const text = payload?.value ?? "";
  const short = text.length > 14 ? text.slice(0, 13) + "…" : text;
  return (
    <text x={x} y={y} dy={4} dx={-4} textAnchor="end" transform={`rotate(-35, ${x}, ${y})`} fontSize={10} fill={fill}>
      {short}
    </text>
  );
}

const PRESETS: TurnoverPreset[] = ["3m", "6m", "12m", "fiscal"];

export function EmployeeDepartmentDashboard({ groups, totalEmployees }: { groups: DeptGroup[]; totalEmployees: number }) {
  const [q, setQ] = useState("");
  const [preset, setPreset] = useState<TurnoverPreset>("3m");
  const [sortMode, setSortMode] = useState<SortMode>("count");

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

  // กราฟเทียบ "เข้า vs ออก" — เรียงแผนกที่มีความเคลื่อนไหวมากสุดก่อน (เข้า+ออก) แสดง 12 แผนกแรก
  // ออกวาดเป็นแท่งลบ (อ่านง่ายกว่าซ้อนแท่งเดียวกัน) — leftNeg คือค่าติดลบไว้วาด, left คือค่าจริงไว้โชว์ tooltip
  const turnoverBarData: TurnoverBarRow[] = useMemo(() => {
    return groups
      .map((g) => {
        const t = turnoverByDept.get(g.id);
        return { name: g.name, joined: t?.joined ?? 0, left: t?.left ?? 0, leftNeg: -(t?.left ?? 0), id: g.id };
      })
      .filter((r) => r.joined > 0 || r.left > 0)
      .sort((a, b) => (b.joined + b.left) - (a.joined + a.left))
      .slice(0, 12);
  }, [groups, turnoverByDept]);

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

  return (
    <div className="space-y-4">
      {/* ช่วงเวลาที่ใช้คำนวณคนเข้า-คนออก */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">ช่วงเวลาคนเข้า-ออก:</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="เลือกช่วงเวลาคนเข้า-ออก">
          {PRESETS.map((p) => (
            <button
              key={p} type="button" aria-pressed={preset === p} onClick={() => setPreset(p)}
              className={cn(
                "rounded-full border px-3 py-1 text-2xs font-semibold transition-colors",
                preset === p ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {TURNOVER_PRESET_LABEL[p]}
            </button>
          ))}
        </div>
      </div>

      {(totalUnknownHireDate > 0 || totalUnknownResignDate > 0) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warm/30 bg-warm/10 px-3.5 py-2.5 text-xs text-warm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="m-0 leading-relaxed">
            {totalUnknownHireDate > 0 && (
              <>ยังไม่ระบุวันที่เริ่มงาน {totalUnknownHireDate} คน ({Math.round((totalUnknownHireDate / totalEmployees) * 100)}%){totalUnknownResignDate > 0 ? " · " : " — "}</>
            )}
            {totalUnknownResignDate > 0 && (
              <>พ้นสภาพแล้วแต่ไม่ระบุวันที่พ้นสภาพ {totalUnknownResignDate} คน — </>
            )}
            ตัวเลขคนเข้า/ออกด้านล่างอาจต่ำกว่าความจริง กรอกย้อนหลังได้ที่{" "}
            <Link href="/settings?tab=emp" className="font-semibold underline underline-offset-2">ทะเบียนพนักงาน</Link>
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="พนักงานทั้งหมด" value={String(totalEmployees)} sub={`${groups.length} แผนก · ทำงานอยู่ ${activeCount} · พ้นสภาพ ${inactiveCount}`} icon={Users} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="เข้าใหม่ในช่วง" value={String(overall.joined)} sub={TURNOVER_PRESET_LABEL[preset]} icon={UserPlus} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="พ้นสภาพในช่วง" value={String(overall.left)} sub={TURNOVER_PRESET_LABEL[preset]} icon={LogOut} accent={STAT_TILE_ACCENTS.red} />
        <StatTile label="อัตราออก" value={`${overallLeftRatePct}%`} sub={`จากฐาน ${overall.headcountAtStart} คนก่อนช่วงนี้`} icon={TrendingDown} accent={STAT_TILE_ACCENTS.amber} />
      </div>

      {barData.length > 0 && (
        <SectionCard title="จำนวนพนักงานตามแผนก" icon={<Building2 className="h-4 w-4 text-primary" aria-hidden="true" />}>
          <ChartDataToggle rows={barData.map((r) => ({ name: r.name, value: r.value }))} valueLabel="คน">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={barData} barSize={22} margin={{ top: 4, right: 8, left: -18, bottom: 64 }}>
                <defs>
                  <linearGradient id="deptHeadcountGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_COLOR.primary} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={CHART_COLOR.primary} stopOpacity={0.35} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="name" interval={0} height={70} axisLine={false} tickLine={false} tick={(props) => <DeptTick {...props} fill={CHART_COLOR.tick} />} />
                <YAxis tick={{ fontSize: 10, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  content={
                    <ChartTooltip
                      hideLabel
                      renderLabel={(first) => {
                        const r = first.payload as unknown as BarRow | undefined;
                        return r ? <p className="text-xs font-semibold tracking-tight text-foreground">{r.name}</p> : null;
                      }}
                      formatter={(e) => [<span key="v" className="text-xl">{e.value} <span className="text-xs font-normal text-muted-foreground">คน</span></span>, null]}
                    />
                  }
                  cursor={CHART_CURSOR}
                />
                <Bar dataKey="value" radius={[8, 8, 2, 2]} fill="url(#deptHeadcountGrad)" />
              </BarChart>
            </ResponsiveContainer>
          </ChartDataToggle>
          {groups.length > 12 && (
            <p className="mt-2 text-2xs text-muted-foreground">แสดงกราฟ 12 แผนกแรกที่มีคนมากที่สุด — รายชื่อทุกแผนกอยู่ด้านล่างครบ</p>
          )}
        </SectionCard>
      )}

      {turnoverBarData.length > 0 && (
        <SectionCard title={`คนเข้า-คนออกตามแผนก (${TURNOVER_PRESET_LABEL[preset]})`} icon={<UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={turnoverBarData} barSize={18} margin={{ top: 4, right: 8, left: -18, bottom: 64 }}>
              <XAxis dataKey="name" interval={0} height={70} axisLine={false} tickLine={false} tick={(props) => <DeptTick {...props} fill={CHART_COLOR.tick} />} />
              <YAxis tick={{ fontSize: 10, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} allowDecimals={false} tickFormatter={(v: number) => String(Math.abs(v))} />
              <Tooltip
                content={
                  <ChartTooltip
                    formatter={(e) => {
                      const isLeft = e.name === "leftNeg";
                      const val = isLeft ? (e.payload?.left as number | undefined) ?? 0 : e.value;
                      return [<span key="v" className="text-sm font-bold">{val} <span className="text-2xs font-normal text-muted-foreground">คน</span></span>, isLeft ? "ออก" : "เข้า"];
                    }}
                  />
                }
                cursor={CHART_CURSOR}
              />
              <Bar dataKey="joined" name="เข้า" fill={CHART_COLOR.primary} radius={[6, 6, 0, 0]} />
              <Bar dataKey="leftNeg" name="leftNeg" fill={CHART_COLOR.danger} radius={[0, 0, 6, 6]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-2 flex items-center gap-4 text-2xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CHART_COLOR.primary }} />เข้า</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CHART_COLOR.danger }} />ออก</span>
            <span>แสดงเฉพาะแผนกที่มีความเคลื่อนไหวในช่วงนี้ สูงสุด 12 แผนก</span>
          </div>
        </SectionCard>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ค้นหาชื่อ, ชื่อเล่น, ตำแหน่ง, รหัสพนักงาน หรือชื่อแผนก…"
          className="pl-9"
          aria-label="ค้นหาพนักงานหรือแผนก"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">เรียงตาม:</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="เรียงการ์ดแผนก">
          {([
            { key: "count", label: "จำนวนคน" },
            { key: "joined", label: "เข้ามากสุด" },
            { key: "left", label: "ออกมากสุด" },
          ] as { key: SortMode; label: string }[]).map((o) => (
            <button
              key={o.key} type="button" aria-pressed={sortMode === o.key} onClick={() => setSortMode(o.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-2xs font-semibold transition-colors",
                sortMode === o.key ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {filteredGroups.length === 0 ? (
        <EmptyState icon={<Users className="h-8 w-8" />} title="ไม่พบผลลัพธ์" description={`ไม่มีพนักงานหรือแผนกที่ตรงกับ "${q}"`} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredGroups.map((g) => (
            <DeptCard key={g.id ?? "none"} group={g} turnover={turnoverByDept.get(g.id)} presetLabel={TURNOVER_PRESET_LABEL[preset]} />
          ))}
        </div>
      )}
    </div>
  );
}

function DeptCard({ group, turnover, presetLabel }: { group: DeptGroup; turnover: DeptTurnover | undefined; presetLabel: string }) {
  const activeInGroup = group.people.filter((p) => p.isActive).length;
  const t = turnover;
  const hasKnownDates = t && t.headcountAtStart > 0;
  const joinedPct = t ? Math.round(t.joinedPct * 10) / 10 : 0;
  const leftPct = t ? Math.round(t.leftPct * 10) / 10 : 0;
  const stayPct = Math.max(0, 100 - joinedPct - leftPct);
  const net = t?.net ?? 0;

  return (
    <SectionCard
      title={group.name}
      icon={<Building2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />}
      actions={
        <div className="flex items-center gap-1.5">
          {t && net !== 0 && (
            <span className={cn("neb-pill", net > 0 ? "border-primary/30 bg-primary/10 text-primary" : "border-destructive/30 bg-destructive/10 text-destructive")}>
              {net > 0 ? `+${net}` : net}
            </span>
          )}
          <span className="neb-pill">{group.people.length} คน</span>
        </div>
      }
      contentClassName="space-y-1"
    >
      {group.code && <p className="-mt-2 text-2xs text-muted-foreground">รหัสแผนก {group.code}</p>}
      {activeInGroup < group.people.length && (
        <p className="-mt-1 text-2xs text-muted-foreground">ทำงานอยู่ {activeInGroup} · พ้นสภาพ {group.people.length - activeInGroup}</p>
      )}

      {/* แถบ % คนเข้า-คนออก (เทียบกับฐานหัวคนก่อนช่วงที่เลือก)
          แผนกที่ headcountAtStart = 0 (ตั้งใหม่ ทุกคนเข้าในช่วงนี้) ยังต้องโชว์จำนวนคนเข้า/ออก —
          ซ่อนทั้งบล็อกจะขัดกับป้ายสุทธิ (+5) ที่หัวการ์ดซึ่งโชว์อยู่แล้ว — แค่ไม่มี % ให้คิดเท่านั้น */}
      {t && (t.joined > 0 || t.left > 0) ? (
        <div className="-mx-0.5 mb-1 mt-2">
          {hasKnownDates && (
            <div
              role="img"
              aria-label={`ในช่วง${presetLabel}: เข้า ${t.joined} คน (${joinedPct}%), ออก ${t.left} คน (${leftPct}%), จากฐาน ${t.headcountAtStart} คน`}
              className="flex h-2 w-full overflow-hidden rounded-full bg-muted/60"
            >
              {joinedPct > 0 && <div style={{ width: `${Math.min(100, joinedPct)}%`, background: CHART_COLOR.primary }} />}
              {leftPct > 0 && <div style={{ width: `${Math.min(100, leftPct)}%`, background: CHART_COLOR.danger }} />}
              {stayPct > 0 && <div style={{ width: `${stayPct}%` }} className="bg-transparent" />}
            </div>
          )}
          <p className={cn("text-2xs text-muted-foreground", hasKnownDates && "mt-1")}>
            {hasKnownDates
              ? `เข้า ${t.joined} (${joinedPct}%) · ออก ${t.left} (${leftPct}%)`
              : `เข้า ${t.joined} · ออก ${t.left} (ไม่มีฐานหัวคนก่อนช่วงนี้ให้คิด %)`}
          </p>
        </div>
      ) : t && t.unknownHireDate > 0 && t.unknownHireDate === group.people.length ? (
        // ทั้งแผนกไม่มีใครระบุวันเริ่มงานเลย — ห้ามวาดแถบ 0% เพราะจะอ่านผิดเป็น "ไม่มีคนเข้าออก"
        <p className="mb-1 mt-2 text-2xs text-muted-foreground">ยังไม่ระบุวันเริ่มงาน {t.unknownHireDate} คน</p>
      ) : null}

      <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
        {group.people.map((p) => (
          <li key={p.id} className="flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/40">
            <Avatar src={p.photoUrl} name={p.name} size={32} className="rounded-full" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-foreground">
                {employeeDisplayName(p.name, p.nickname)}
                {!p.isActive && <span className="ml-1.5 rounded-full border border-border px-1.5 py-0.5 text-2xs font-normal text-muted-foreground">พ้นสภาพ</span>}
              </p>
              <p className="truncate text-2xs text-muted-foreground">{p.jobTitle ?? "ไม่ระบุตำแหน่ง"}{p.employeeCode ? ` · ${p.employeeCode}` : ""}</p>
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
