"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Pagination } from "@/components/ui/data-table";
import { cn, formatDateTime } from "@/lib/utils";
import { ArrowRightLeft, Boxes, Wrench, Pencil, Search } from "lucide-react";

/** 400+ แถวเรนเดอร์รวดเดียวแล้วยาวเกิน — ตัดหน้าฝั่ง client ด้วย Pagination ที่ใช้ร่วมกับ data-table.tsx อยู่แล้ว */
const PAGE_SIZE = 50;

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

export function MovementsView({ entries, hideTabs = false, showSummary = false }: { entries: MovEntry[]; hideTabs?: boolean; showSummary?: boolean }) {
  const [tab, setTab] = useState<"issue" | "all">("issue");
  const [q, setQ] = useState("");
  const [typeF, setTypeF] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const scoped = useMemo(() => (hideTabs || tab === "all") ? entries : entries.filter((e) => e.group === tab), [entries, tab, hideTabs]);
  const types = useMemo(() => [...new Set(scoped.map((e) => e.type))], [scoped]);
  const typeCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of scoped) m.set(e.type, (m.get(e.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [scoped]);

  const filtered = useMemo(() => {
    const query = q.toLowerCase().trim();
    return scoped.filter((e) => {
      if (typeF !== "all" && e.type !== typeF) return false;
      if (!within(e.ts, from, to)) return false;
      if (query && ![e.title, e.detail, e.who, e.documentNo].filter(Boolean).join(" ").toLowerCase().includes(query)) return false;
      return true;
    });
  }, [scoped, q, typeF, from, to]);

  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filtered, safePage]);
  // ตัวกรองเปลี่ยน → กลับไปหน้า 1 เสมอ กันหน้าเดิมค้างตอนรายการเหลือน้อยลงจนไม่มีหน้านั้นแล้ว
  useEffect(() => { setPage(1); }, [q, typeF, from, to, tab]);

  const tabs = [
    { k: "issue", l: "เบิก-จ่าย", n: entries.filter((e) => e.group === "issue").length },
    { k: "all", l: "ทั้งหมด", n: entries.length },
  ] as const;

  return (
    <div className="space-y-4">
      {/* Tabs */}
      {!hideTabs && (
      <div className="flex gap-1.5 border-b border-border-strong">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => { setTab(t.k); setTypeF("all"); }}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm transition-all ${tab === t.k ? "neb-tab-active" : "neb-tab"}`}>
            {t.l} <span className="rounded-md bg-muted px-1.5 py-0.5 text-2xs tabular-nums">{t.n}</span>
          </button>
        ))}
      </div>
      )}

      {/* สรุปต่อประเภท — คลิกเพื่อกรอง */}
      {showSummary && typeCounts.length > 1 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {typeCounts.map(([t, n]) => {
            const active = typeF === t;
            return (
              <button key={t} onClick={() => setTypeF(active ? "all" : t)} aria-pressed={active}
                className={cn("surface-interactive flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  active ? "border-primary/50 bg-primary/[0.06]" : "border-border-strong")}>
                <span className="min-w-0 truncate text-xs font-medium text-foreground">{t}</span>
                <span className="shrink-0 font-manrope text-lg font-bold tabular-nums text-foreground">{n.toLocaleString("th-TH")}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา..." className="h-11 w-56 rounded-xl border border-border-strong bg-card/50 pl-9 pr-3 text-xs focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 sm:h-9" />
        </div>
        <Select aria-label="กรองตามประเภทการเคลื่อนไหว" value={typeF} onChange={(e) => setTypeF(e.target.value)} className="h-11 w-40 text-xs sm:h-9">
          <option value="all">ทุกประเภท</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </Select>
        {/* เดิมไม่มี flex-wrap ในกลุ่มนี้ — แถวนอกห่อได้ แต่มองกลุ่ม 2 DatePicker (144px×2) เป็นก้อนเดียว
            แตกไม่ได้ รวมกันกว้างเกิน 320px แน่นอน
            className="h-9" เดิมทับ h-11 ฐานของ DatePicker เอง (twMerge ตัด unprefixed class ทิ้งกัน)
            เลยหลุดจากเกณฑ์ 44px มือถือไปทั้งที่ DatePicker เองแก้ไว้แล้ว — ต้องส่ง sm:h-9 มาแทนตรงๆ */}
        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <DatePicker value={from} onChange={setFrom} className="h-11 w-36 text-xs sm:h-9" />
          <span>–</span>
          <DatePicker value={to} onChange={setTo} className="h-11 w-36 text-xs sm:h-9" />
        </div>
        {(q || typeF !== "all" || from || to) && (
          <button onClick={() => { setQ(""); setTypeF("all"); setFrom(""); setTo(""); }} className="flex min-h-11 items-center text-xs text-muted-foreground hover:text-foreground sm:min-h-0">ล้างตัวกรอง</button>
        )}
        <span className="ml-auto self-center text-xs text-muted-foreground">{filtered.length} รายการ</span>
      </div>

      {/* ตารางเดิมคงไว้ทั้งหมด (≥md) — จอแคบสลับไปการ์ดแทนด้วย CSS ล้วน ไม่มี state ซ้อน
          (6 คอลัมน์บีบลงจอมือถือแล้วอ่านยาก โดยเฉพาะ "รายละเอียด" ที่ตัดจนไม่เหลือความหมาย) */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border-strong bg-foreground/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5 text-left">วันที่ / เวลา</th>
                <th className="px-4 py-2.5 text-left">ประเภท</th>
                <th className="px-4 py-2.5 text-left">รายการ</th>
                <th className="px-4 py-2.5 text-left">รายละเอียด</th>
                <th className="px-4 py-2.5 text-left">เอกสาร</th>
                <th className="px-4 py-2.5 text-left">ผู้ทำรายการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-strong">
              {paged.map((e) => {
                const Icon = GROUP_ICON[e.group];
                return (
                  <tr key={e.key} className="transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]">
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">{formatDateTime(e.ts)}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                        <Icon className="h-3.5 w-3.5 text-primary" /> {e.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {e.href !== "#" ? <Link href={e.href} className="text-xs text-foreground hover:text-primary hover:underline">{e.title}</Link> : <span className="text-xs text-foreground">{e.title}</span>}
                    </td>
                    <td className="max-w-[280px] px-4 py-2.5 text-xs text-muted-foreground">{e.detail || "-"}</td>
                    <td className="px-4 py-2.5">{e.documentNo ? <Badge variant="secondary">{e.documentNo}</Badge> : <span className="text-xs text-muted-foreground">-</span>}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{e.who ?? "-"}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-muted-foreground">ไม่มีรายการ</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง จัดใหม่ให้อ่านง่ายในแนวตั้งแทน */}
      <div className="space-y-2 md:hidden">
        {filtered.length === 0 ? (
          <Card className="px-4 py-10 text-center text-xs text-muted-foreground">ไม่มีรายการ</Card>
        ) : (
          paged.map((e) => {
            const Icon = GROUP_ICON[e.group];
            // hover ทั้งใบบอกว่า "กดได้ทั้งการ์ด" แต่ของเดิมมีแค่บรรทัดชื่อเรื่อง (~25px) ที่กดได้จริง
            // ขาดเกณฑ์ 44px มือถือ (DESIGN.md §6) — ทำให้ทั้งการ์ดเป็นลิงก์แทน ให้ตรงกับที่ภาพสื่อไว้
            const clickable = e.href !== "#";
            const cardCls = "surface block space-y-1.5 p-3.5 text-card-foreground transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]";
            const content = (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-primary" /> {e.type}
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-2xs text-muted-foreground">{formatDateTime(e.ts)}</span>
                </div>
                <p className={cn("text-sm font-medium text-foreground", clickable && "hover:text-primary hover:underline")}>{e.title}</p>
                {e.detail && <p className="text-xs text-muted-foreground">{e.detail}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {e.documentNo ? <Badge variant="secondary">{e.documentNo}</Badge> : <span />}
                  <span className="text-2xs text-muted-foreground">{e.who ?? "-"}</span>
                </div>
              </>
            );
            return clickable ? (
              <Link key={e.key} href={e.href} className={cardCls}>{content}</Link>
            ) : (
              <div key={e.key} className={cardCls}>{content}</div>
            );
          })
        )}
      </div>

      {filtered.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground">
            แสดง {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} จาก {filtered.length} รายการ
          </span>
          <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
