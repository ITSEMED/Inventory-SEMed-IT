"use client";

import { useState, useEffect, useRef, useId } from "react";
import { useRouter } from "next/navigation";
import {
  Search, Loader2, Laptop, Cpu, Wrench, Inbox, ShoppingCart, CalendarRange, User, BookOpen, FileText, KeyRound, Radio, Target, Palette, GanttChartSquare, Lightbulb, SearchCheck,
} from "lucide-react";
import { searchAll } from "@/lib/actions/lookups";
import { shouldJumpDirectly, EXACT_SCORE, type SearchHit, type SearchHitType } from "@/lib/search-score";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TYPE_META: Record<SearchHitType, { label: string; icon: typeof Laptop }> = {
  asset: { label: "อุปกรณ์", icon: Laptop },
  component: { label: "ชิ้นส่วน", icon: Cpu },
  repair: { label: "ใบซ่อม", icon: Wrench },
  request: { label: "คำร้องแจ้งซ่อม", icon: Inbox },
  procurement: { label: "คำขอเบิก", icon: ShoppingCart },
  loan: { label: "ใบยืม", icon: CalendarRange },
  employee: { label: "พนักงาน", icon: User },
  kb: { label: "คลังความรู้", icon: BookOpen },
  contract: { label: "สัญญา", icon: FileText },
  access_request: { label: "คำขอสิทธิ์ระบบ", icon: KeyRound },
  incident: { label: "เหตุขัดข้องระบบ", icon: Radio },
  kpi: { label: "ตัวชี้วัด KPI", icon: Target },
  design_request: { label: "งานสั่งทำกราฟิก", icon: Palette },
  budget_project: { label: "โครงการงบประมาณ", icon: GanttChartSquare },
  idea: { label: "ไอเดียปรับปรุงพัฒนาระบบ", icon: Lightbulb },
  rca_case: { label: "เรื่อง RCA/CAPA", icon: SearchCheck },
};
/** ลำดับกลุ่มในดรอปดาวน์ — เรียงตามความถี่ที่คนค้นจริงในระบบทะเบียนทรัพย์สิน */
const TYPE_ORDER: SearchHitType[] = ["asset", "component", "repair", "request", "procurement", "loan", "design_request", "idea", "rca_case", "budget_project", "access_request", "employee", "kb", "contract", "incident", "kpi"];

/** ผลค้นหาที่จัดกลุ่มแล้ว พร้อมดัชนีต่อเนื่องสำหรับเดินด้วยลูกศร */
function group(hits: SearchHit[]): { type: SearchHitType; items: { hit: SearchHit; index: number }[] }[] {
  let i = 0;
  return TYPE_ORDER.map((type) => ({
    type,
    items: hits.filter((h) => h.type === type).map((hit) => ({ hit, index: i++ })),
  })).filter((g) => g.items.length > 0);
}

/** ลำดับที่แสดงจริง (จัดกลุ่มแล้ว) — ต้องใช้ตัวนี้ตอนกด Enter ไม่ใช่ results ดิบ ไม่งั้นลูกศรกับปลายทางไม่ตรงกัน */
function flatten(hits: SearchHit[]): SearchHit[] {
  return group(hits).flatMap((g) => g.items.map((it) => it.hit));
}

function useSearch() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (q.trim().length < 1) { setResults([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await searchAll(q);
        if (active) setResults(r);
      } finally {
        if (active) setLoading(false);
      }
    }, 220);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  return { q, setQ, results, loading };
}

/** รายการผลลัพธ์ที่เดินด้วยคีย์บอร์ดได้ — ใช้ร่วมกันทั้งบนจอกว้างและใน sheet มือถือ */
function ResultList({
  hits, active, listId, onPick, onHover,
}: {
  hits: SearchHit[]; active: number; listId: string;
  onPick: (h: SearchHit) => void; onHover: (i: number) => void;
}) {
  return (
    <div role="listbox" id={listId} aria-label="ผลการค้นหา" className="max-h-[60dvh] overflow-y-auto">
      {group(hits).map((g) => {
        const Icon = TYPE_META[g.type].icon;
        return (
          <div key={g.type} role="group" aria-label={TYPE_META[g.type].label}>
            <p className="sticky top-0 z-10 bg-card/95 px-3 py-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">
              {TYPE_META[g.type].label}
            </p>
            {g.items.map(({ hit, index }) => (
              <button
                key={`${hit.type}-${hit.href}-${index}`}
                id={`${listId}-opt-${index}`}
                role="option"
                aria-selected={index === active}
                type="button"
                onMouseEnter={() => onHover(index)}
                onClick={() => onPick(hit)}
                className={`flex w-full items-center gap-2.5 border-b border-border px-3 py-2 text-left last:border-0 ${
                  index === active ? "bg-primary/10" : "hover:bg-foreground/[0.04]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-foreground">{hit.title}</span>
                  {hit.sub && <span className="block truncate text-2xs text-muted-foreground">{hit.sub}</span>}
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function GlobalSearch() {
  const router = useRouter();
  const listId = useId();
  const { q, setQ, results, loading } = useSearch();
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const ordered = flatten(results);

  useEffect(() => { setActive(0); }, [results]);

  useEffect(() => {
    function onClick(e: MouseEvent) { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function go(hit: SearchHit) {
    setOpen(false); setSheetOpen(false); setQ("");
    router.push(hit.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (ordered.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => (i + 1) % ordered.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setActive((i) => (i - 1 + ordered.length) % ordered.length); }
    else if (e.key === "Escape") { setOpen(false); }
    else if (e.key === "Enter") {
      e.preventDefault();
      // เด้งทันทีเฉพาะตอนตรงเป๊ะหนึ่งเดียว — พาไปผิดตัวเงียบ ๆ แย่กว่าให้กดเพิ่มอีกครั้ง
      if (shouldJumpDirectly(ordered)) { go(ordered.find((h) => h.score >= EXACT_SCORE)!); return; }
      if (open || sheetOpen) go(ordered[active]);
      else setOpen(true);
    }
  }

  const inputProps = {
    value: q,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value),
    onKeyDown,
    type: "search" as const,
    role: "combobox" as const,
    "aria-expanded": open || sheetOpen,
    "aria-controls": listId,
    "aria-autocomplete": "list" as const,
    "aria-activedescendant": ordered.length > 0 ? `${listId}-opt-${active}` : undefined,
    placeholder: "ค้นหาอุปกรณ์ ใบซ่อม คำร้อง พนักงาน...",
  };

  return (
    <>
      {/* จอกว้าง: ช่องค้นหาเต็ม — เริ่มที่ lg (ไม่ใช่ md) เพราะ md คือจุดที่ sidebar (16rem) เปิดพร้อมกัน
          พอดี เหลือพื้นที่ไม่พอให้กล่อง 288px + ปุ่มสแกน/ธีม/แจ้งเตือน/ป้าย IT ที่โผล่พร้อมกันที่ md/sm
          เดิม (ยัด md:block) topbar ล้นจอ 87px ทุกหน้าที่ 768px — วัดจาก audit sweep จริง */}
      <div ref={boxRef} className="relative hidden lg:block">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          {...inputProps}
          onFocus={() => ordered.length && setOpen(true)}
          aria-label="ค้นหาทั้งระบบ"
          className="h-9 w-72 rounded-xl border border-border bg-card/60 pl-9 pr-8 text-xs text-foreground placeholder:text-muted-foreground backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 dark:focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)]"
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
        {open && ordered.length > 0 && (
          <div className="surface-menu absolute z-50 mt-1 w-96 overflow-hidden rounded-xl dark:shadow-[0_20px_60px_-16px_rgba(0,0,0,0.7),0_0_36px_-14px_hsl(var(--primary)/0.4)]">
            <ResultList hits={results} active={active} listId={listId} onPick={go} onHover={setActive} />
          </div>
        )}
        {open && !loading && q.trim() && ordered.length === 0 && (
          <div className="surface-menu absolute z-50 mt-1 w-96 rounded-xl px-3 py-4 text-center text-xs text-muted-foreground">
            ไม่พบอะไรที่ตรงกับ “{q.trim()}”
          </div>
        )}
      </div>

      {/* มือถือ/แท็บเล็ต (< lg): ปุ่มไอคอนเปิดกล่องเต็มจอ — ช่องกว้าง 288px ยัดใน topbar ไม่ได้ */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        aria-label="ค้นหาทั้งระบบ"
        className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:hidden"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </button>

      <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent className="max-w-lg gap-3">
          <DialogHeader>
            <DialogTitle>ค้นหา</DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              {...inputProps}
              autoFocus
              aria-label="ค้นหาทั้งระบบ"
              className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
          </div>
          {ordered.length > 0 ? (
            <div className="-mx-2 overflow-hidden rounded-xl border border-border">
              <ResultList hits={results} active={active} listId={listId} onPick={go} onHover={setActive} />
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {q.trim() && !loading ? `ไม่พบอะไรที่ตรงกับ “${q.trim()}”` : "พิมพ์รหัสอุปกรณ์ เลขใบซ่อม ชื่อพนักงาน…"}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
