"use client";

/**
 * ค้นหารวม (Ctrl+K / "/") — แบบ A "ค้นแล้วได้คำตอบเลย" ที่ผู้ใช้เลือก 2569-11-07 (docs/mockups/global-search-nx-a.src.html)
 *
 * - เปิดได้จากทุกหน้าด้วย Ctrl+K (⌘K) หรือ "/" (เมื่อไม่ได้พิมพ์อยู่ในช่องอื่น) หรือกดช่อง/ปุ่มแว่นขยายบนแถบบน
 * - ผลมาจาก searchAll() (กรองตามสิทธิ์ดูของแต่ละโมดูลฝั่ง server) + "หน้าในระบบ" จาก NAV_PAGES ที่กรองด้วย deniedPrefixes ชุดเดียวกับเมนู
 * - แผงขวา (จอกว้าง) โชว์ค่าที่ต้องการพร้อมปุ่มคัดลอก · จอแคบปุ่มคัดลอกอยู่ในแถว · Ctrl+C คัดลอกค่าของแถวที่เลือก
 * - ค้นล่าสุด/เปิดล่าสุดเก็บใน localStorage ของแต่ละเบราว์เซอร์ (ไม่ลงฐานข้อมูล)
 * - หน้าต่าง portal ไป body (นอก .app-root) จึงใส่ .nxs ที่ตัวหน้าต่างเพื่อรับ token ของธีม · CSS อยู่ที่ nx-shell.css (nxk-)
 */

import { useState, useEffect, useRef, useId, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Search, Loader2, Laptop, Cpu, Wrench, Inbox, ShoppingCart, CalendarRange, User, BookOpen, FileText, KeyRound, Radio, Target, Palette,
  GanttChartSquare, Lightbulb, SearchCheck, Globe, Phone, Boxes, Wifi, Store, AppWindow, Compass, Copy, History, Lock,
} from "lucide-react";
import { searchAll, searchDeniedPrefixes } from "@/lib/actions/lookups";
import { EXACT_SCORE, scoreHit, type SearchHit, type SearchHitType } from "@/lib/search-score";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { nxFontVars } from "@/styles/nx-fonts";
import { NAV_PAGES } from "./sidebar";

type HitType = SearchHitType | "page";
type Hit = Omit<SearchHit, "type"> & { type: HitType };

const TYPE_META: Record<HitType, { label: string; icon: typeof Laptop; open: string; more?: { label: string; href: string } }> = {
  asset: { label: "อุปกรณ์", icon: Laptop, open: "เปิดหน้าเครื่อง" },
  ip: { label: "IP / เครือข่าย", icon: Globe, open: "เปิดหน้า", more: { label: "เปิด IPAM ›", href: "/network/ipam" } },
  phone: { label: "เบอร์โทร", icon: Phone, open: "เปิดหน้า", more: { label: "เปิดทะเบียนเบอร์ ›", href: "/network/phone-directory" } },
  stock: { label: "ของในคลัง", icon: Boxes, open: "เปิดรายการ", more: { label: "เปิดคลัง ›", href: "/stock" } },
  wifi: { label: "WiFi", icon: Wifi, open: "เปิดหน้า WiFi" },
  vendor: { label: "ผู้ให้บริการ", icon: Store, open: "เปิดหน้าร้าน" },
  software: { label: "ลิขสิทธิ์ซอฟต์แวร์", icon: AppWindow, open: "เปิดรายการ" },
  component: { label: "ชิ้นส่วน", icon: Cpu, open: "เปิดหน้าเครื่อง" },
  repair: { label: "ใบซ่อม", icon: Wrench, open: "เปิดใบซ่อม" },
  request: { label: "คำร้องแจ้งซ่อม", icon: Inbox, open: "เปิดคำร้อง" },
  procurement: { label: "คำขอเบิก", icon: ShoppingCart, open: "เปิดคำขอ" },
  loan: { label: "ใบยืม", icon: CalendarRange, open: "เปิดใบยืม" },
  design_request: { label: "งานสั่งทำกราฟิก", icon: Palette, open: "เปิดงาน" },
  idea: { label: "ไอเดียปรับปรุงพัฒนาระบบ", icon: Lightbulb, open: "เปิดไอเดีย" },
  rca_case: { label: "เรื่อง RCA/CAPA", icon: SearchCheck, open: "เปิดเรื่อง" },
  budget_project: { label: "โครงการงบประมาณ", icon: GanttChartSquare, open: "เปิดโครงการ" },
  access_request: { label: "คำขอสิทธิ์ระบบ", icon: KeyRound, open: "เปิดคำขอ" },
  employee: { label: "พนักงาน", icon: User, open: "เปิดรายชื่อ" },
  kb: { label: "คลังความรู้", icon: BookOpen, open: "เปิดบทความ" },
  contract: { label: "สัญญา", icon: FileText, open: "เปิดสัญญา" },
  incident: { label: "เหตุขัดข้องระบบ", icon: Radio, open: "เปิดเหตุการณ์" },
  kpi: { label: "ตัวชี้วัด KPI", icon: Target, open: "เปิดตัวชี้วัด" },
  page: { label: "หน้าในระบบ", icon: Compass, open: "ไปที่หน้า" },
};
/** ลำดับกลุ่ม — เรียงตามความถี่ที่ IT ค้นจริง (เครื่อง → IP/เบอร์/คลัง ที่ต้องการคำตอบทันที → เอกสาร → หน้า) */
const TYPE_ORDER: HitType[] = [
  "asset", "ip", "phone", "stock", "wifi", "vendor", "software", "component", "repair", "request", "procurement", "loan",
  "design_request", "idea", "rca_case", "budget_project", "access_request", "employee", "kb", "contract", "incident", "kpi", "page",
];
/** หน้าที่ใช้บ่อยในสถานะว่าง — ยังไม่มีลิงก์ที่เปิดหน้าต่างสร้างรายการตรง ๆ จึงเป็น "ไปที่หน้า" ไม่ใช่ปุ่มสร้าง */
const QUICK_PAGES = ["/repairs/requests", "/stock", "/loans", "/network/ipam", "/network/phone-directory"];

const RECENT_Q_KEY = "nxk-recent-q";
const RECENT_OPEN_KEY = "nxk-recent-open";
type Opened = Pick<Hit, "type" | "href" | "title" | "sub">;

/** อ่านเฉพาะใน effect/handler หลัง mount เท่านั้น (ห้ามเรียกใน initial state ของ useState — hydration mismatch) */
function readStore<T>(key: string): T[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(key); } catch { return []; }
  try { const v = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeStore(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* โหมดส่วนตัว/เต็ม — ไม่จำก็ไม่เป็นไร */ }
}

function Hl({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
}

export function GlobalSearch() {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<HitType | null>(null);
  const [active, setActive] = useState(0);
  const [denied, setDenied] = useState<string[] | null>(null);
  const [recentQ, setRecentQ] = useState<string[]>([]);
  const [opened, setOpened] = useState<Opened[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const query = q.trim();

  // ปุ่มลัดทั้งแอป: Ctrl+K / ⌘K สลับเปิด-ปิด · "/" เปิดเมื่อไม่ได้พิมพ์ในช่องอื่น
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); return; }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) { e.preventDefault(); setOpen(true); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setRecentQ(readStore<string>(RECENT_Q_KEY));
    setOpened(readStore<Opened>(RECENT_OPEN_KEY));
    if (denied === null) searchDeniedPrefixes().then(setDenied).catch(() => setDenied([]));
  }, [open, denied]);

  useEffect(() => {
    if (!query) { setResults([]); setLoading(false); return; }
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try { const r = await searchAll(query); if (alive) setResults(r); }
      catch { if (alive) setResults([]); }
      finally { if (alive) setLoading(false); }
    }, 220);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);

  const isDenied = useCallback((href: string) => (denied ?? []).some((p) => href === p || href.startsWith(p + "/")), [denied]);

  const allHits: Hit[] = useMemo(() => {
    if (!query) return [];
    // หน้าในระบบ — รอรู้สิทธิ์ก่อน (denied === null = ยังไม่รู้ → ไม่โชว์ ดีกว่าโชว์หน้าที่เปิดไม่ได้)
    const pages: Hit[] = denied === null ? [] : NAV_PAGES.filter((p) => !isDenied(p.href)).map((p) => ({
      type: "page" as const, href: p.href, title: p.label, sub: p.group, score: scoreHit(query, [p.label]), recency: 0,
    })).filter((h) => h.score > 0);
    return [...results, ...pages];
  }, [results, query, denied, isDenied]);

  const groups = useMemo(() => TYPE_ORDER.map((type) => ({ type, items: allHits.filter((h) => h.type === type) })).filter((g) => g.items.length > 0), [allHits]);
  const shownGroups = filter ? groups.filter((g) => g.type === filter) : groups;
  const ordered = shownGroups.flatMap((g) => g.items);
  const current = ordered[active] ?? null;

  useEffect(() => { setFilter(null); }, [query]);
  useEffect(() => { setActive(0); }, [results, filter, query]);
  useEffect(() => { document.getElementById(`${listId}-opt-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId]);

  function close() { setOpen(false); }

  function remember(hit: Hit) {
    if (query) {
      const rq = [query, ...readStore<string>(RECENT_Q_KEY).filter((x) => x !== query)].slice(0, 6);
      writeStore(RECENT_Q_KEY, rq);
    }
    const item: Opened = { type: hit.type, href: hit.href, title: hit.title, sub: hit.sub };
    writeStore(RECENT_OPEN_KEY, [item, ...readStore<Opened>(RECENT_OPEN_KEY).filter((x) => x.href !== hit.href || x.title !== hit.title)].slice(0, 5));
  }

  function go(hit: Hit) {
    remember(hit);
    setOpen(false); setQ("");
    router.push(hit.href);
  }

  async function copy(hit: Hit | null) {
    if (!hit?.copy) return;
    try { await navigator.clipboard.writeText(hit.copy); toast.success(`คัดลอก ${hit.copy} แล้ว`); }
    catch { toast.error(`คัดลอก ${hit.copy} ไม่ได้ — เบราว์เซอร์ไม่อนุญาต`); }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Tab" && groups.length > 1) {
      // Tab = สลับหมวด (ตามแบบที่ผู้ใช้เลือก) — วนจาก "ทั้งหมด" ไปทีละหมวด · Shift+Tab ย้อน
      e.preventDefault();
      const keys: (HitType | null)[] = [null, ...groups.map((g) => g.type)];
      const i = keys.indexOf(filter);
      setFilter(keys[(i + (e.shiftKey ? -1 : 1) + keys.length) % keys.length]);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd && current?.copy) { e.preventDefault(); copy(current); }
      return;
    }
    if (ordered.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % ordered.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + ordered.length) % ordered.length); }
    else if (e.key === "Enter") {
      e.preventDefault();
      // เด้งทันทีเฉพาะตอนตรงเป๊ะหนึ่งเดียว — พาไปผิดตัวเงียบ ๆ แย่กว่าให้กดเพิ่มอีกครั้ง
      const exact = ordered.filter((h) => h.score >= EXACT_SCORE);
      go(exact.length === 1 ? exact[0] : ordered[active]);
    }
  }

  const quick = NAV_PAGES.filter((p) => QUICK_PAGES.includes(p.href) && denied !== null && !isDenied(p.href));
  const hasPane = !!query && ordered.length > 0;
  let index = -1;

  return (
    <>
      {/* จอกว้าง: ช่องค้นหา (ปุ่ม) + ป้ายปุ่มลัด — เริ่มที่ lg เพราะ md คือจุดที่ sidebar เปิดพร้อมกัน พื้นที่ไม่พอ */}
      <button type="button" className="nxs-field" onClick={() => setOpen(true)} aria-label="ค้นหาทั้งระบบ (Ctrl+K)" aria-keyshortcuts="Control+K /">
        <Search aria-hidden="true" />
        <span>ค้นหาทุกอย่าง…</span>
        <span className="nxk-kbd" aria-hidden="true"><kbd>Ctrl</kbd><kbd>K</kbd></span>
      </button>
      {/* มือถือ/แท็บเล็ต (< lg): ปุ่มไอคอน เปิดหน้าต่างเดียวกันแบบเต็มจอ */}
      <button type="button" onClick={() => setOpen(true)} aria-label="ค้นหาทั้งระบบ" className="nxs-ico nxs-searchbtn">
        <Search aria-hidden="true" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          hideClose
          className={`${nxFontVars} nxs nxk`}
          onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}
        >
          <DialogTitle className="sr-only">ค้นหาทั้งระบบ</DialogTitle>
          <DialogDescription className="sr-only">พิมพ์รหัสเครื่อง IP เบอร์ ชื่อคน เลขใบ หรือชื่อหน้า · ลูกศรขึ้นลงเพื่อเลือก Enter เพื่อเปิด</DialogDescription>
          <div className="nxk-in">
            <Search aria-hidden="true" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKeyDown}
              type="search"
              role="combobox"
              aria-label="ค้นหาทั้งระบบ"
              aria-expanded={ordered.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={current ? `${listId}-opt-${active}` : undefined}
              placeholder="รหัสเครื่อง, IP, เบอร์, ชื่อคน, เลขใบ, ชื่อหน้า…"
              autoComplete="off"
              spellCheck={false}
            />
            {loading && <Loader2 className="nxk-spin animate-spin" aria-hidden="true" />}
            <button type="button" className="nxk-esc" onClick={close}>Esc</button>
          </div>

          {query && groups.length > 1 && (
            <div className="nxk-chips" role="toolbar" aria-label="กรองหมวด">
              <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>ทั้งหมด <b>{allHits.length}</b></button>
              {groups.map((g) => (
                <button key={g.type} type="button" aria-pressed={filter === g.type} onClick={() => setFilter(g.type)}>
                  {TYPE_META[g.type].label} <b>{g.items.length}</b>
                </button>
              ))}
            </div>
          )}

          <div className={`nxk-body${hasPane ? " has-pane" : ""}`}>
            <div className="nxk-list" role="listbox" id={listId} aria-label="ผลการค้นหา">
              {!query && (
                <>
                  {recentQ.length > 0 && (
                    <>
                      <div className="nxk-grp">ค้นล่าสุด</div>
                      <div className="nxk-recent">
                        {recentQ.map((r) => (
                          <button key={r} type="button" onClick={() => { setQ(r); inputRef.current?.focus(); }}><History aria-hidden="true" />{r}</button>
                        ))}
                      </div>
                    </>
                  )}
                  {opened.length > 0 && <div className="nxk-grp">เปิดล่าสุด</div>}
                  {opened.map((o) => {
                    const Icon = TYPE_META[o.type]?.icon ?? Search;
                    return (
                      <button key={`${o.type}-${o.href}-${o.title}`} type="button" className="nxk-row" onClick={() => { setOpen(false); router.push(o.href); }}>
                        <span className="ic"><Icon aria-hidden="true" /></span>
                        <span className="tx"><b>{o.title}</b>{o.sub && <span>{o.sub}</span>}</span>
                        <span className="nxk-tag">{TYPE_META[o.type]?.label}</span>
                      </button>
                    );
                  })}
                  {quick.length > 0 && <div className="nxk-grp">ไปที่หน้า</div>}
                  {quick.map((p) => (
                    <button key={p.href} type="button" className="nxk-row" onClick={() => { setOpen(false); router.push(p.href); }}>
                      <span className="ic"><p.icon aria-hidden="true" /></span>
                      <span className="tx"><b>{p.label}</b><span>{p.group}</span></span>
                    </button>
                  ))}
                  {recentQ.length === 0 && opened.length === 0 && quick.length === 0 && (
                    <p className="nxk-none">พิมพ์รหัสเครื่อง IP เบอร์โทร ชื่อพนักงาน เลขใบ หรือชื่อหน้า</p>
                  )}
                </>
              )}

              {query && !loading && ordered.length === 0 && <p className="nxk-none">ไม่พบอะไรที่ตรงกับ “{query}”</p>}

              {shownGroups.map((g) => {
                const meta = TYPE_META[g.type];
                const Icon = meta.icon;
                return (
                  <div key={g.type} role="group" aria-label={meta.label}>
                    <div className="nxk-grp">
                      <span>{meta.label}</span>
                      {meta.more && !isDenied(meta.more.href) && (
                        <a href={meta.more.href} onClick={(e) => { e.preventDefault(); setOpen(false); router.push(meta.more!.href); }}>{meta.more.label}</a>
                      )}
                    </div>
                    {g.items.map((hit) => {
                      index += 1;
                      const i = index;
                      return (
                        <div
                          key={`${hit.type}-${hit.href}-${hit.title}-${i}`}
                          id={`${listId}-opt-${i}`}
                          role="option"
                          aria-selected={i === active}
                          className="nxk-row"
                          onMouseMove={() => { if (i !== active) setActive(i); }}
                          onClick={() => go(hit)}
                        >
                          <span className="ic"><Icon aria-hidden="true" /></span>
                          <span className="tx"><b><Hl text={hit.title} q={query} /></b>{hit.sub && <span>{hit.sub}</span>}</span>
                          {hit.val && <span className={`val${hit.tone ? ` ${hit.tone}` : ""}`}>{hit.val}</span>}
                          {g.type === "page" && <span className="nxk-tag">หน้า</span>}
                          {hit.copy && (
                            <button type="button" className="cp" aria-label={`คัดลอก ${hit.copy}`} onClick={(e) => { e.stopPropagation(); copy(hit); }}>
                              <Copy aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {hasPane && current && (
              <aside className="nxk-pane" aria-label="รายละเอียด" aria-live="polite">
                <span className="k">{TYPE_META[current.type].label}</span>
                {(!current.copy || current.copy !== current.title) && <h3>{current.title}</h3>}
                {current.copy ? (
                  <div className="nxk-big">
                    <span>{current.copy}</span>
                    <button type="button" onClick={() => copy(current)}><Copy aria-hidden="true" />คัดลอก</button>
                  </div>
                ) : current.val ? (
                  <div className="nxk-big"><span>{current.val}</span></div>
                ) : current.sub ? (
                  <p className="k" style={{ margin: 0 }}>{current.sub}</p>
                ) : null}
                {current.facts && current.facts.length > 0 && (
                  <dl className="nxk-dl">
                    {current.facts.map((f) => (<div key={f.k} style={{ display: "contents" }}><dt>{f.k}</dt><dd>{f.v}</dd></div>))}
                  </dl>
                )}
                {current.type === "wifi" && (
                  <div className="nxk-lock"><Lock aria-hidden="true" />รหัสผ่านไม่แสดงในผลค้นหา — เปิดหน้า WiFi เพื่อดูหรือพิมพ์ QR</div>
                )}
                <div className="nxk-acts">
                  <a className="pri" href={current.href} onClick={(e) => { e.preventDefault(); go(current); }}>{TYPE_META[current.type].open}</a>
                  {current.alt && !isDenied(current.alt.href) && (
                    <a href={current.alt.href} onClick={(e) => { e.preventDefault(); setOpen(false); router.push(current.alt!.href); }}>{current.alt.label}</a>
                  )}
                </div>
              </aside>
            )}
          </div>

          <div className="nxk-foot" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> เลือก</span>
            <span><kbd>Enter</kbd> เปิด</span>
            {current?.copy && <span><kbd>Ctrl</kbd><kbd>C</kbd> คัดลอก</span>}
            {groups.length > 1 && <span><kbd>Tab</kbd> เปลี่ยนหมวด</span>}
            <span><kbd>Esc</kbd> ปิด</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
