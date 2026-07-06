"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";
import { ArrowRightLeft, Boxes, Wrench, Pencil, Search } from "lucide-react";

export type MovEntry = {
  key: string;
  ts: string;          // ISO createdAt (มีเวลา)
  group: "issue" | "repair" | "audit";
  type: string;        // ป้ายประเภท
  title: string;
  href: string;
  detail: string;
  documentNo: string | null;
  who: string | null;
};

const GROUP_ICON = { issue: ArrowRightLeft, repair: Wrench, audit: Pencil };

function within(ts: string, from: string, to: string): boolean {
  const d = new Date(ts).getTime();
  if (from && d < new Date(from + "T00:00:00").getTime()) return false;
  if (to && d > new Date(to + "T23:59:59").getTime()) return false;
  return true;
}

export function MovementsView({ entries }: { entries: MovEntry[] }) {
  const [tab, setTab] = useState<"issue" | "repair" | "all">("issue");
  const [q, setQ] = useState("");
  const [typeF, setTypeF] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const scoped = useMemo(() => entries.filter((e) => tab === "all" ? true : e.group === tab), [entries, tab]);
  const types = useMemo(() => [...new Set(scoped.map((e) => e.type))], [scoped]);

  const filtered = useMemo(() => {
    const query = q.toLowerCase().trim();
    return scoped.filter((e) => {
      if (typeF !== "all" && e.type !== typeF) return false;
      if (!within(e.ts, from, to)) return false;
      if (query && ![e.title, e.detail, e.who, e.documentNo].filter(Boolean).join(" ").toLowerCase().includes(query)) return false;
      return true;
    });
  }, [scoped, q, typeF, from, to]);

  const tabs = [
    { k: "issue", l: "เบิก-จ่าย", n: entries.filter((e) => e.group === "issue").length },
    { k: "repair", l: "ซ่อม / เคลม", n: entries.filter((e) => e.group === "repair").length },
    { k: "all", l: "ทั้งหมด", n: entries.length },
  ] as const;

  return (
    <div className="space-y-4">
      {/* Tabs */}
      <div className="flex gap-1.5 border-b border-border">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => { setTab(t.k); setTypeF("all"); }}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm transition-all ${tab === t.k ? "border-b-2 border-primary font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}`}>
            {t.l} <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">{t.n}</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา..." className="h-9 w-56 rounded-xl border border-border bg-card/50 pl-9 pr-3 text-xs focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15" />
        </div>
        <Select value={typeF} onChange={(e) => setTypeF(e.target.value)} className="h-9 w-40 text-xs">
          <option value="all">ทุกประเภท</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-36 text-xs" />
          <span>–</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-36 text-xs" />
        </div>
        {(q || typeF !== "all" || from || to) && (
          <button onClick={() => { setQ(""); setTypeF("all"); setFrom(""); setTo(""); }} className="h-9 text-[11px] text-muted-foreground hover:text-foreground">ล้างตัวกรอง</button>
        )}
        <span className="ml-auto self-center text-[11px] text-muted-foreground">{filtered.length} รายการ</span>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-foreground/[0.03] text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5 text-left">วันที่ / เวลา</th>
                <th className="px-4 py-2.5 text-left">ประเภท</th>
                <th className="px-4 py-2.5 text-left">รายการ</th>
                <th className="px-4 py-2.5 text-left">รายละเอียด</th>
                <th className="px-4 py-2.5 text-left">เอกสาร</th>
                <th className="px-4 py-2.5 text-left">ผู้ทำรายการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((e) => {
                const Icon = GROUP_ICON[e.group];
                return (
                  <tr key={e.key} className="hover:bg-foreground/[0.02]">
                    <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-muted-foreground">{formatDateTime(e.ts)}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                        <Icon className="h-3.5 w-3.5 text-primary" /> {e.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {e.href !== "#" ? <Link href={e.href} className="text-xs text-foreground hover:text-primary hover:underline">{e.title}</Link> : <span className="text-xs text-foreground">{e.title}</span>}
                    </td>
                    <td className="max-w-[280px] px-4 py-2.5 text-[11px] text-muted-foreground">{e.detail || "-"}</td>
                    <td className="px-4 py-2.5">{e.documentNo ? <Badge variant="secondary">{e.documentNo}</Badge> : <span className="text-[11px] text-muted-foreground">-</span>}</td>
                    <td className="px-4 py-2.5 text-[11px] text-muted-foreground">{e.who ?? "-"}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
