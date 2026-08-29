"use client";

/**
 * EmployeeDepartmentDashboard — สรุปจำนวนพนักงานแยกตามแผนก + รายชื่อทั้งหมดต่อแผนก
 *
 * ไม่ใช้ <DataTable> เพราะข้อมูลไม่ใช่ตารางแบนแถวเดียว — เป็นรายการที่ "จัดกลุ่มตามแผนก" ก่อน
 * แล้วแต่ละกลุ่มโชว์เป็นการ์ดคน (รูป+ชื่อ+ตำแหน่ง) ไม่ใช่คอลัมน์ตัวเลข/ข้อความเรียงแถว
 * ค้นหาใช้ตัวกรองฝั่ง client ธรรมดา (ข้อมูลทั้งระบบมีระดับร้อยคน ไม่ต้อง server-side search)
 */

import { useMemo, useState } from "react";
import { Search, Users, Building2, UserCheck, UserX } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { Input } from "@/components/ui/input";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Avatar } from "@/components/ui/avatar";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import { employeeDisplayName } from "@/lib/utils";

export type DeptPerson = {
  id: number;
  name: string;
  nickname: string | null;
  jobTitle: string | null;
  employeeCode: string | null;
  isActive: boolean;
  photoUrl: string | null;
};

export type DeptGroup = {
  id: number | null;
  name: string;
  code: string | null;
  people: DeptPerson[];
};

type BarRow = { name: string; value: number; id: number | null };

function DeptTick({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value: string }; fill?: string }) {
  const text = payload?.value ?? "";
  const short = text.length > 14 ? text.slice(0, 13) + "…" : text;
  return (
    <text x={x} y={y} dy={4} dx={-4} textAnchor="end" transform={`rotate(-35, ${x}, ${y})`} fontSize={10} fill={fill}>
      {short}
    </text>
  );
}

export function EmployeeDepartmentDashboard({ groups, totalEmployees }: { groups: DeptGroup[]; totalEmployees: number }) {
  const [q, setQ] = useState("");

  const activeCount = useMemo(() => groups.reduce((s, g) => s + g.people.filter((p) => p.isActive).length, 0), [groups]);
  const inactiveCount = totalEmployees - activeCount;
  const largest = groups[0];
  const avgPerDept = groups.length > 0 ? Math.round((totalEmployees / groups.length) * 10) / 10 : 0;

  const barData: BarRow[] = useMemo(
    () => groups.slice(0, 12).map((g) => ({ name: g.name, value: g.people.length, id: g.id })),
    [groups]
  );

  const needle = q.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!needle) return groups;
    return groups
      .map((g) => ({
        ...g,
        people: g.people.filter((p) =>
          [p.name, p.nickname, p.jobTitle, p.employeeCode, g.name].some((v) => v?.toLowerCase().includes(needle))
        ),
      }))
      .filter((g) => g.people.length > 0);
  }, [groups, needle]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="พนักงานทั้งหมด" value={String(totalEmployees)} sub={`${groups.length} แผนก`} icon={Users} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="กำลังทำงาน" value={String(activeCount)} sub={`ลาออก/พ้นสภาพ ${inactiveCount} คน`} icon={UserCheck} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile
          label="แผนกใหญ่ที่สุด"
          value={largest ? String(largest.people.length) : "—"}
          sub={largest ? largest.name : "ไม่มีข้อมูล"}
          icon={Building2}
          accent={STAT_TILE_ACCENTS.sky}
        />
        <StatTile label="เฉลี่ยต่อแผนก" value={String(avgPerDept)} sub="คน / แผนก" icon={UserX} accent={STAT_TILE_ACCENTS.amber} />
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
                  cursor={{ fill: "hsl(var(--muted-foreground) / 0.08)", radius: 6 }}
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

      {filteredGroups.length === 0 ? (
        <EmptyState icon={<Users className="h-8 w-8" />} title="ไม่พบผลลัพธ์" description={`ไม่มีพนักงานหรือแผนกที่ตรงกับ "${q}"`} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredGroups.map((g) => (
            <DeptCard key={g.id ?? "none"} group={g} />
          ))}
        </div>
      )}
    </div>
  );
}

function DeptCard({ group }: { group: DeptGroup }) {
  const activeInGroup = group.people.filter((p) => p.isActive).length;
  return (
    <SectionCard
      title={group.name}
      icon={<Building2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />}
      actions={<span className="neb-pill">{group.people.length} คน</span>}
      contentClassName="space-y-1"
    >
      {group.code && <p className="-mt-2 text-2xs text-muted-foreground">รหัสแผนก {group.code}</p>}
      {activeInGroup < group.people.length && (
        <p className="-mt-1 text-2xs text-muted-foreground">ทำงานอยู่ {activeInGroup} · พ้นสภาพ {group.people.length - activeInGroup}</p>
      )}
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
