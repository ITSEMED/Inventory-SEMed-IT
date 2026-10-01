"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Search, LayoutGrid, List, History, SlidersHorizontal } from "lucide-react";
import { assignRequest, updateRequestStatus, bulkAssignRequests, bulkUpdateRequestStatus, deleteRequest } from "@/lib/actions/repair-requests";
import { BoardFilters } from "./board-filters";
import { ScopeFilters, type StreamOption } from "./scope-filters";
import { RequestBoard } from "./request-board";
import { RequestList } from "./request-list";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { KanbanColumnTabs, type KanbanColumn } from "@/components/kanban/kanban-board";
import { makeTriageSort, type EditableStatus, type Row, type Staff } from "./shared";
import { IT_REQUEST_WORKFLOW, RequestWorkflowProvider, type RequestWorkflow } from "./workflow";
import { TicketLabelsProvider, type TicketLabels } from "./ticket-labels";
import { useUrlState } from "./use-url-state";
import { ConvertProvider } from "./convert-context";
import { ConvertToTicketDialog } from "./convert-to-ticket-dialog";

const VIEW_KEY = "requests:view";
/** ตัวกรองประเภทคำร้องที่เลือกไว้ล่าสุด — "" = เลือก "ทั้งหมด" เอง (ต่างจาก "ไม่เคยเลือก" ที่ยังไม่มีคีย์) */
const STREAM_KEY = "requests:stream";
const TICK_MS = 60_000;
const SEARCH_DEBOUNCE_MS = 300;

type Patch = { id: number; status?: string; assignedToEmail?: string | null };

export function RequestsInbox({ requests, staff, serverNow, labels, currentEmail, workflow = IT_REQUEST_WORKFLOW, historyHref, vendorNames = [] }: {
  requests: Row[]; staff: Staff[]; serverNow: number; labels: TicketLabels; currentEmail: string | null;
  /**
   * ชุดขั้นตอนงานของกระดานนี้ (ดู workflow.tsx) — ไม่ส่ง = กระดานของทีม IT support
   * /his และ /crm ส่ง PROGRAMMER_REQUEST_WORKFLOW เข้ามาแทน แล้วได้หน้าจอชุดเดียวกันทั้งหมด
   */
  workflow?: RequestWorkflow;
  /** ลิงก์หน้าประวัติของบอร์ดนี้ — ไม่ส่ง = ใช้ค่าของ workflow (HIS/CRM ใช้ workflow ร่วมกันจึงต้องส่งเอง) */
  historyHref?: string | null;
  /** รายชื่อร้านสำหรับป็อปอัพเปิดใบซ่อม (ชนิดงานส่งซ่อมนอก/เคลม) — ใช้เฉพาะกระดาน IT */
  vendorNames?: string[];
}) {
  const wf = workflow;
  const history = historyHref === undefined ? wf.historyHref : historyHref;
  const router = useRouter();
  const { params, set: setUrl } = useUrlState();
  const [, startRow] = useTransition();
  // ค้างเฉพาะการ์ดที่กำลังอัปเดต — ไม่ freeze ทั้งกระดาน
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  // นาฬิกาสำหรับคิด overdue ใหม่ — ตั้งต้นด้วยเวลาจาก server เพื่อให้ render แรกของ client
  // ตรงกับ HTML ที่ server ส่งมา (กัน hydration mismatch) แล้วค่อยเดินต่อเองหลัง mount
  const [nowMs, setNowMs] = useState(serverNow);
  const urlQuery = params.get("q") ?? "";
  // ช่องค้นหาต้องตอบสนองทุกคีย์ที่พิมพ์ จึงเก็บ state ในเครื่องแล้วค่อย debounce ลง URL
  const [search, setSearch] = useState(urlQuery);
  const lastPushedQuery = useRef(urlQuery);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [kpiSlaBreachOnly, setKpiSlaBreachOnly] = useState(false);
  // ── ขอบเขตงานที่ดู: "งานของฉัน" + "ประเภทคำร้อง" ──
  // เขียนลง URL ด้วยเพื่อให้ (ก) กดเข้าใบแล้วกด Back ตัวกรองยังอยู่ (openDetail เป็น router.push ไป
  // คนละ route — เดิมเป็น useState ล้วน ตัวกรองจึงหายทุกครั้งที่กลับมา ต้องกดใหม่หลายสิบครั้งต่อวัน)
  // และ (ข) แชร์ลิงก์ "ดูคิว CRM ให้หน่อย" กันได้จริง
  //
  // ⚠️ **state ในเครื่องเป็นค่าจริงเสมอ URL เป็นแค่กระจกสะท้อน** — หน้านี้เป็น force-dynamic การ
  // router.push จึงต้องรอ RSC round-trip ก่อน useSearchParams จะเปลี่ยนค่า ถ้าอ่านตัวกรองจาก URL ตรง ๆ
  // ชิปจะไม่ขยับทันทีที่กด และกดสองครั้งเร็ว ๆ จะคำนวณจากค่าเก่าจนสลับผิดด้าน (เจอจริงตอนทดสอบ)
  // แพทเทิร์นนี้เหมือนช่องค้นหา (`search` + lastPushedQuery) ที่อยู่ในไฟล์นี้อยู่แล้ว
  const urlMine = params.get("mine");
  const urlStream = params.get("stream");
  const [mineOnly, setMinePref] = useState(false);
  const [streamFilter, setStreamPref] = useState<string | null>(null);
  const lastPushedMine = useRef<string | null>(null);
  const lastPushedStream = useRef<string | null>(null);
  const setMineOnly = (v: boolean) => {
    setMinePref(v);
    lastPushedMine.current = v ? "1" : null;
    setUrl({ mine: v ? "1" : null });
  };
  const setStreamFilter = (code: string | null) => {
    setStreamPref(code);
    lastPushedStream.current = code;
    localStorage.setItem(STREAM_KEY, code ?? "");
    setUrl({ stream: code });
  };
  // มุมมองอ่านจาก URL ก่อน (ลิงก์ที่แชร์กันชนะ) ถ้าไม่มีค่อยใช้ค่าที่จำไว้ใน localStorage
  const urlView = params.get("view");
  const [viewPref, setViewPref] = useState<"board" | "list">("board");
  const view: "board" | "list" = urlView === "board" || urlView === "list" ? urlView : viewPref;
  const [columnFilter, setColumnFilter] = useState<string | null>(null);
  // null = ผู้ใช้ยังไม่ได้เลือกแท็บคอลัมน์เอง → ระบบเลือกคอลัมน์แรกที่มีงานให้ (ดู mobileColumn ด้านล่าง)
  const [pickedMobileColumn, setMobileColumn] = useState<string | null>(null);
  // บนมือถือพับตัวกรองไว้หลังปุ่มเดียว — เดิมชิปตัวกรองกินจอแรก ~4 แถวก่อนเห็นคำร้องใบแรก (วัดจริง 2569-09-26)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const openDetail = (r: Row) => router.push(`/repairs/requests/${r.id}`);

  // การ์ด/แถวขยับทันทีที่กด ไม่ต้องรอ server — รับได้ทั้งใบเดียวและหลายใบพร้อมกัน
  const [rows, applyPatch] = useOptimistic(requests, (state: Row[], patch: Patch | Patch[]) => {
    const list = Array.isArray(patch) ? patch : [patch];
    const byId = new Map(list.map((p) => [p.id, p]));
    return state.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id)! } : r));
  });

  // ค่าที่จำไว้ในเครื่องอ่านตอน mount รอบเดียว ไม่ใช่ initial state — render แรกของ client ต้องตรงกับ
  // HTML ที่ server ส่งมา (กัน hydration mismatch)
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "board" || saved === "list") setViewPref(saved);

    // ตัวกรองประเภทคำร้อง: ลิงก์ที่แชร์มา (URL) ชนะเสมอ → ค่าที่เคยเลือกไว้เอง
    // (บอร์ดนี้เหลือเฉพาะ it_support แล้วตั้งแต่ 2569-09-05 ชิปตัวกรองประเภทจึงไม่โผล่อีก แต่คงกลไก
    //  ไว้เผื่อบอร์ดนี้กลับมามีหลาย stream ในอนาคต — ScopeFilters ซ่อนชิปเองเมื่อมี stream เดียว)
    if (urlStream) return;
    const savedStream = localStorage.getItem(STREAM_KEY);
    if (savedStream !== null) setStreamPref(savedStream || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back/Forward หรือเปิดลิงก์ใหม่ → ดึงตัวกรองขอบเขตจาก URL กลับเข้า state (ข้ามค่าที่ตัวเองเพิ่งเขียนไป)
  useEffect(() => {
    if (urlMine !== lastPushedMine.current) {
      lastPushedMine.current = urlMine;
      setMinePref(urlMine === "1");
    }
    if (urlStream !== lastPushedStream.current) {
      lastPushedStream.current = urlStream;
      setStreamPref(urlStream);
    }
  }, [urlMine, urlStream]);

  // Back/Forward หรือเปิดลิงก์ใหม่ → ดึงคำค้นจาก URL กลับเข้าช่อง (ข้ามค่าที่ตัวเองเพิ่งเขียนไป)
  useEffect(() => {
    if (urlQuery !== lastPushedQuery.current) {
      lastPushedQuery.current = urlQuery;
      setSearch(urlQuery);
    }
  }, [urlQuery]);

  // replace ไม่ใช่ push — ไม่งั้นพิมพ์ 20 ตัวอักษรจะเกิด history 20 ขั้น กด Back ออกจากหน้าไม่ได้
  useEffect(() => {
    if (search === urlQuery) return;
    const timer = setTimeout(() => {
      lastPushedQuery.current = search;
      setUrl({ q: search || null }, "replace");
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, urlQuery, setUrl]);

  // SLA เดินตลอดเวลา — ถ้าไม่เดินนาฬิกาเอง ธง "เกินกำหนด" จะค้างที่ค่าตอนโหลดหน้า
  // (งานด่วนสูง SLA 4 ชม. เจ้าหน้าที่เปิดบอร์ดทิ้งไว้ทั้งวันจะไม่มีวันเห็นแบดจ์แดง)
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNowMs(Date.now()); };
    tick();
    const id = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  // เปลี่ยนมุมมองแล้วล้าง tab/page/id ของโหมดรายการทิ้ง — มันไม่มีความหมายบนบอร์ด
  const switchView = (v: "board" | "list") => {
    setViewPref(v);
    localStorage.setItem(VIEW_KEY, v);
    setUrl({ view: v, tab: null, page: null, id: null });
  };

  // อีเมล → ชื่อจริง (กันโชว์อีเมลดิบ/gmail ส่วนตัว)
  const nameByEmail = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of staff) if (s.email) m[s.email] = s.fullName?.trim() || s.email;
    return m;
  }, [staff]);
  const nameOf = (email: string | null) => (email ? nameByEmail[email] ?? email : null);

  // quick-action บนการ์ด: optimistic → server action → refresh (rollback อัตโนมัติถ้าพัง)
  const act = (patch: Patch, fn: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusyIds((s) => new Set(s).add(patch.id));
    startRow(async () => {
      applyPatch(patch);
      try {
        const r = await fn();
        if (r.success) { toast.success(ok); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
      } finally {
        setBusyIds((s) => { const n = new Set(s); n.delete(patch.id); return n; });
      }
    });
  };
  // ป็อปอัพเปิดใบซ่อม — ทางเข้า: ปุ่มที่แถว/การ์ด (ผ่าน ConvertProvider) และลากการ์ดไปคอลัมน์ "ส่งซ่อมอยู่"
  const [convertTarget, setConvertTarget] = useState<Row | null>(null);
  const onStatus = (r: Row, status: string) =>
    act({ id: r.id, status }, () => updateRequestStatus(r.id, status as EditableStatus), "อัปเดตสถานะแล้ว");
  // ลากการ์ดหย่อนลงคอลัมน์ → เปลี่ยนสถานะ (reuse onStatus/optimistic)
  const onDropCard = (id: number, colKey: string) => {
    const row = live.find((r) => r.id === id);
    if (!row || wf.columnOf(row) === colKey) return; // ไม่พบ/คอลัมน์เดิม → ไม่ทำอะไร
    // สถานะที่ตั้งเองไม่ได้ (IT: "ส่งซ่อมอยู่") — ทั้งขาเข้าและขาออกต้องผ่านใบซ่อมเท่านั้น
    if (wf.lockedStatus) {
      if (row.status === wf.lockedStatus) { toast.error("คำร้องที่ส่งซ่อมอยู่ ต้องจัดการจากใบซ่อม — ระบบจะปิดคำร้องให้เองเมื่อได้เครื่องคืน"); return; }
      // ลากมาที่ "ส่งซ่อมอยู่" = เปิดใบซ่อม (ต้องเลือกอุปกรณ์) → เปิดป็อปอัพทันที เดิมแค่พาไปหน้ารายละเอียดแล้วบอกให้หาเอง
      if (colKey === wf.lockedStatus) { setConvertTarget(row); return; }
    }
    onStatus(row, colKey);
  };
  const onAssign = (r: Row, email: string | null) =>
    act({ id: r.id, assignedToEmail: email }, () => assignRequest(r.id, email), email ? "มอบหมายแล้ว" : "ยกเลิกการมอบหมายแล้ว");

  // ── ลบคำร้อง ──
  // ไม่ optimistic: การลบเป็นการกระทำที่ย้อนยากกว่าเปลี่ยนสถานะ ให้เห็นผลจริงจากเซิร์ฟเวอร์ก่อน
  // ยืนยันด้วย <ConfirmDialog> ไม่ใช่ window.confirm (ดู DESIGN.md — กล่องเบราว์เซอร์ไม่เข้าธีมและปิดถาวรได้)
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmDelete = () => {
    const target = toDelete;
    if (!target) return;
    setDeleting(true);
    startRow(async () => {
      try {
        const res = await deleteRequest(target.id);
        if (res.success) { toast.success(`ลบคำร้อง ${target.requestNo} แล้ว`); setToDelete(null); router.refresh(); }
        else toast.error(res.error ?? "ลบไม่สำเร็จ");
      } finally { setDeleting(false); }
    });
  };

  // สั่งงานหลายใบพร้อมกัน — optimistic ทั้งชุด แล้วรายงานตามจริงว่าทำได้กี่ใบ ข้ามกี่ใบ
  const actBulk = (
    ids: number[],
    patch: Omit<Patch, "id">,
    fn: () => Promise<{ success: boolean; done: number; skipped: number; error?: string }>,
    verb: string
  ) => {
    if (ids.length === 0) return;
    setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.add(i)); return n; });
    startRow(async () => {
      applyPatch(ids.map((id) => ({ id, ...patch })));
      try {
        const r = await fn();
        if (r.success) {
          toast.success(`${verb} ${r.done} รายการ${r.skipped > 0 ? ` · ข้าม ${r.skipped} (แก้จากหน้ารายการไม่ได้)` : ""}`);
          router.refresh();
        } else {
          toast.error(r.error ?? "ผิดพลาด");
        }
      } finally {
        setBusyIds((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
      }
    });
  };

  const onBulkStatus = (ids: number[], status: string) =>
    actBulk(ids, { status }, () => bulkUpdateRequestStatus(ids, status as EditableStatus), "อัปเดตสถานะ");
  const onBulkAssign = (ids: number[], email: string | null) =>
    actBulk(ids, { assignedToEmail: email }, () => bulkAssignRequests(ids, email), email ? "มอบหมาย" : "ยกเลิกการมอบหมาย");

  // คิด overdue ใหม่จาก dueDate ที่ส่งมาแล้ว — ไม่ต้องยิง query เพิ่ม
  const live = useMemo(
    () => rows.map((r) => {
      const od = wf.isOpenish(r.status) && nowMs > new Date(r.dueDate).getTime();
      return od === r.overdue ? r : { ...r, overdue: od };
    }),
    [rows, nowMs, wf]
  );

  // ผ่านช่องค้นหาอย่างเดียว — โหมดรายการใช้ชุดนี้ (มีแท็บกรองของตัวเอง)
  const baseSearched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return live;
    return live.filter((r) =>
      // รวม streamName ด้วย — เดิมพิมพ์ "HIS" แล้วเจอโดยบังเอิญเพราะไปแมตช์ prefix ของเลขที่ใบเท่านั้น
      // ชื่อประเภทคำร้องที่แอดมินตั้งเอง (เช่น "แจ้งปัญหาระบบ HIS") จึงค้นไม่เจอเลย
      [r.requestNo, r.reporterName, r.departmentName, r.location, r.description, r.streamName]
        .filter(Boolean).join(" ").toLowerCase().includes(q)
    );
  }, [live, search]);

  // stream ที่ปนกันอยู่จริงในบอร์ด — โผล่เป็นตัวเลือกกรองก็ต่อเมื่อมีมากกว่า 1 ประเภท (เฟส 2: HIS/CRM)
  // **รายชื่อตัวเลือก**มาจาก live (ไม่ผ่านคำค้น) เพื่อไม่ให้ชิปหายกลางคันตอนพิมพ์ค้นหา แต่
  // **ตัวเลขในวงเล็บ**นับจาก baseSearched เพื่อให้ขยับตามคำค้นเหมือนชิปสถานะ (เดิมนับจาก live ทั้งคู่
  // ชิปสองกลุ่มที่วางเรียงกันจึงมีพฤติกรรมคนละอย่าง — ดูเหมือนตัวเลขค้าง/พัง)
  const streamOptions: StreamOption[] = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of baseSearched) counts.set(r.streamCode, (counts.get(r.streamCode) ?? 0) + 1);
    const byCode = new Map<string, StreamOption>();
    for (const r of live) {
      if (byCode.has(r.streamCode)) continue;
      byCode.set(r.streamCode, { code: r.streamCode, name: r.streamName, accent: r.streamAccent, count: counts.get(r.streamCode) ?? 0 });
    }
    return [...byCode.values()];
  }, [live, baseSearched]);

  // ── ขอบเขต (ใคร/หมวดไหน) — ใช้ร่วมกันทั้งโหมดบอร์ดและโหมดรายการ ──
  // เดิมโหมดรายการกรอง stream เองข้างใน RequestList อีกชุดหนึ่ง (ตรรกะซ้ำสองที่) และตัวกรองอื่นของบอร์ด
  // ก็ไม่มีผลกับโหมดรายการเลย ตอนนี้ทั้งสองโหมดกินชุดเดียวกันจากที่นี่
  const streamScoped = useMemo(
    () => (streamFilter ? baseSearched.filter((r) => r.streamCode === streamFilter) : baseSearched),
    [baseSearched, streamFilter]
  );
  const mineCount = useMemo(
    () => (currentEmail ? streamScoped.filter((r) => r.assignedToEmail === currentEmail).length : 0),
    [streamScoped, currentEmail]
  );
  const scoped = useMemo(
    () => (mineOnly && currentEmail ? streamScoped.filter((r) => r.assignedToEmail === currentEmail) : streamScoped),
    [streamScoped, mineOnly, currentEmail]
  );

  // + ตัวกรองของบอร์ด แต่ยังไม่กรองตามคอลัมน์ — ใช้คำนวณ colCounts ให้ตัวเลขบนชิปนิ่ง
  const baseFiltered = useMemo(
    () => scoped.filter((r) =>
      (!overdueOnly || r.overdue) &&
      (!unassignedOnly || !r.assignedToEmail) &&
      (!kpiSlaBreachOnly || wf.kpiFilter.breached(r, nowMs))
    ),
    [scoped, overdueOnly, unassignedOnly, kpiSlaBreachOnly, nowMs, wf]
  );

  const triage = useMemo(() => makeTriageSort(wf.isOpenish), [wf]);
  const filtered = useMemo(() => {
    const rows = columnFilter === null ? baseFiltered : baseFiltered.filter((r) => wf.columnOf(r) === columnFilter);
    return [...rows].sort(triage);
  }, [baseFiltered, columnFilter, wf, triage]);

  const colCounts = useMemo(() => {
    const c = Object.fromEntries(wf.columns.map((x) => [x.key, 0])) as Record<string, number>;
    for (const r of baseFiltered) c[wf.columnOf(r)]++;
    return c;
  }, [baseFiltered, wf]);
  // นับจาก scoped ไม่ใช่ live — ตัวเลขบนชิปต้องตรงกับสิ่งที่จะได้จริงเมื่อกด (เดิมนับทั้งกระดานเสมอ
  // กรอง HIS ไว้แล้วชิป "เกินกำหนด (3)" ยังนับใบของ IT รวมอยู่ด้วย กดแล้วได้ 0 ใบ)
  const overdueCount = useMemo(() => scoped.filter((r) => r.overdue).length, [scoped]);
  const kpiSlaBreachCount = useMemo(() => scoped.filter((r) => wf.kpiFilter.breached(r, nowMs)).length, [scoped, nowMs, wf]);

  // มีตัวกรองอะไรเปิดอยู่บ้าง — ใช้บอกเหตุผลใน empty state แทนที่จะขึ้นแค่ "ไม่มีรายการที่ตรงเงื่อนไข"
  // (กรองไว้แล้วคิวว่างเคยดูเหมือนกระดานพังทั้งใบ โดยเฉพาะตอนที่ตัวกรองถูกจำไว้ข้ามการเปิดหน้า)
  const activeFilterLabels = [
    mineOnly ? "งานของฉัน" : null,
    streamFilter ? streamOptions.find((s) => s.code === streamFilter)?.name ?? streamFilter : null,
    search.trim() ? `ค้นหา "${search.trim()}"` : null,
    overdueOnly ? "เกินกำหนด" : null,
    unassignedOnly ? "ยังไม่มอบหมาย" : null,
    kpiSlaBreachOnly ? wf.kpiFilter.label : null,
    columnFilter ? labels.status[columnFilter] ?? wf.columns.find((c) => c.key === columnFilter)?.label ?? null : null,
  ].filter(Boolean) as string[];
  const clearAllFilters = () => {
    setSearch("");
    setOverdueOnly(false);
    setUnassignedOnly(false);
    setKpiSlaBreachOnly(false);
    setColumnFilter(null);
    setMinePref(false);
    setStreamPref(null);
    lastPushedMine.current = null;
    lastPushedStream.current = null;
    localStorage.setItem(STREAM_KEY, "");
    setUrl({ q: null, mine: null, stream: null });
  };

  // จอเล็กแสดงทีละคอลัมน์ — เดิมเปิดมาที่ "ใหม่" เสมอ ถ้าว่างผู้ใช้เห็นกระดานเปล่าทั้งที่คอลัมน์อื่นมีงาน
  // (เจอจริง: "ใหม่ (0)" ขณะ "รออะไหล่ (1)") เลือกคอลัมน์แรกที่มีงานให้ จนกว่าผู้ใช้จะกดแท็บเอง
  const mobileColumn = pickedMobileColumn
    ?? wf.columns.find((c) => (colCounts[c.key] ?? 0) > 0)?.key
    ?? wf.columns[0]?.key
    ?? "new";

  // จำนวนตัวกรองที่เปิดอยู่ (ไม่นับคำค้นและคอลัมน์ ซึ่งมองเห็นอยู่แล้วนอกแผงที่พับ) — โชว์บนปุ่ม "ตัวกรอง"
  const hiddenFilterCount = [mineOnly, !!streamFilter, overdueOnly, unassignedOnly, kpiSlaBreachOnly].filter(Boolean).length;

  // คอลัมน์ที่ผูกกับสถานะใช้ป้ายที่ตั้งค่าได้; "repairing" เป็น pseudo-status ไม่มีใน labels → ใช้ default
  const colLabel = (c: KanbanColumn<string>) => labels.status[c.key] ?? c.label;

  return (
    <RequestWorkflowProvider value={wf}>
    <TicketLabelsProvider value={labels}>
    <ConvertProvider value={setConvertTarget}>
    <div className="space-y-3">
      {/* ---------- toolbar ---------- */}
      <div className="flex flex-col gap-2">
        {/* แถวที่ 1: ค้นหา + สลับมุมมอง — ไม่ wrap เดิม: ช่องค้นหา + ลิงก์ประวัติ (shrink-0) + ปุ่มสลับ
            บอร์ด/รายการ รวมกันกว้างกว่าจอมือถือ 320-412px แน่นอน ปุ่มสลับมุมมองท้ายแถวเลยล้นขอบขวาแล้ว
            โดน overflow-hidden ของ layout ตัดหายเงียบๆ (ผู้ใช้แจ้ง 2569-08-28 — สแกนหน้านี้ที่ 320-412px) */}
        <div className="flex flex-wrap items-center gap-2">
          {/* มือถือ: ช่องค้นหาเต็มแถว (basis-full) — เดิมแชร์แถวกับปุ่มประวัติ+ตัวกรอง เหลือกว้างจนข้อความในช่อง
              ถูกตัดเหลือ "ค้นหา: เลขคำร้" (ไล่ดูหน้างานบริการบนมือถือ 2569-09-29) ปุ่มอื่นลงไปแถวที่ 2 เรียง
              บอร์ด/รายการ → ประวัติ → ตัวกรอง (order-*) · จอ sm ขึ้นไปกลับเป็นแถวเดียวลำดับเดิม */}
          <div className="relative basis-full sm:flex-initial sm:basis-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา: เลขคำร้อง / ชื่อ / แผนก / รายละเอียด…" aria-label="ค้นหาคำร้อง" className="w-full pl-8 sm:w-72" />
          </div>

          {/* หน้านี้โชว์เฉพาะคำร้องปิดแล้วในช่วง retentionDays ล่าสุด (ตั้งค่าที่ /settings/ticket-system) —
              ลิงก์นี้พาไปดูคำร้องปิดแล้วทั้งหมดแบบไม่จำกัดช่วงเวลา · กระดานที่ยังไม่มีหน้าประวัติของตัวเอง
              (HIS/CRM) เว้นว่างไว้ ปุ่มสลับมุมมองเลื่อนไปชิดขวาแทนด้วย ml-auto ของตัวเอง */}
          {history && (
            <Link href={history} aria-label="ประวัติคำร้องปิดแล้วทั้งหมด" title="ประวัติคำร้องปิดแล้วทั้งหมด"
              className="order-2 ml-auto flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:order-none sm:min-h-0 sm:min-w-0">
              <History className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              {/* มือถือเหลือไอคอนอย่างเดียว (ชื่อเต็มอยู่ใน aria-label/title) ให้แถวที่ 2 พอดีจอ 360px ไม่ตกเป็นแถวที่ 3 */}
              <span className="hidden sm:inline" aria-hidden="true">ประวัติคำร้องปิดแล้วทั้งหมด</span>
            </Link>
          )}

          {/* ปุ่มเปิด/พับตัวกรอง — เฉพาะจอเล็ก (sm ขึ้นไปตัวกรองกางตลอดเหมือนเดิม) */}
          <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} aria-controls="requests-filters"
            className={cn("order-3 flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors sm:hidden",
              hiddenFilterCount > 0 ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> ตัวกรอง{hiddenFilterCount > 0 ? ` (${hiddenFilterCount})` : ""}
          </button>

          <div className={cn("order-1 flex items-center gap-0.5 rounded-xl border border-border p-0.5 sm:order-none", !history && "sm:ml-auto")} role="group" aria-label="รูปแบบการแสดงผล">
            {([["board", LayoutGrid, "บอร์ด"], ["list", List, "รายการ"]] as const).map(([v, Icon, label]) => (
              <button key={v} onClick={() => switchView(v)} aria-pressed={view === v}
                className={cn("flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0",
                  view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* แถวที่ 2: ขอบเขตงานที่ดู (ใคร/หมวดไหน) — ใช้ร่วมกันทั้งสองโหมด อยู่เหนือตัวกรองขั้นของงานเสมอ
            เพราะเป็นคำถามที่ต้องตอบก่อน ("งานของใคร" มาก่อน "อยู่ขั้นไหน") */}
        <div id="requests-filters" className={cn("flex-col gap-2 sm:flex", filtersOpen ? "flex" : "hidden")}>
          <ScopeFilters
            mineOnly={mineOnly} onMineOnly={setMineOnly} mineCount={mineCount} canFilterMine={!!currentEmail}
            streamOptions={streamOptions} streamFilter={streamFilter} onStreamFilter={setStreamFilter}
            allCount={baseSearched.length}
          />

          {/* แถวที่ 3: ตัวกรองขั้นของงานสำหรับบอร์ด (โหมดรายการมี tab ของตัวเองใน RequestList) */}
          {view === "board" && (
            <BoardFilters
              overdueOnly={overdueOnly} onOverdueOnly={setOverdueOnly}
              unassignedOnly={unassignedOnly} onUnassignedOnly={setUnassignedOnly}
              kpiSlaBreachOnly={kpiSlaBreachOnly} onKpiSlaBreachOnly={setKpiSlaBreachOnly}
              columnFilter={columnFilter} onColumnFilter={setColumnFilter}
              colCounts={colCounts} overdueCount={overdueCount} kpiSlaBreachCount={kpiSlaBreachCount}
            />
          )}
        </div>
      </div>

      {/* ---------- แท็บคอลัมน์ (เฉพาะจอเล็ก โหมดบอร์ด) ---------- */}
      {view === "board" && (
        <KanbanColumnTabs columns={wf.columns} value={mobileColumn} onChange={setMobileColumn} counts={colCounts} labelOf={colLabel} />
      )}

      {/* ---------- เนื้อหา ---------- */}
      {view === "board" ? (
        filtered.length === 0 ? (
          <EmptyBoard filters={activeFilterLabels} onClear={clearAllFilters} />
        ) : (
          <RequestBoard rows={filtered} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
            onOpen={openDetail} onStatus={onStatus} onAssign={onAssign} onDropCard={onDropCard} mobileColumn={mobileColumn} />
        )
      ) : (
        <RequestList rows={scoped} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
          onOpen={openDetail} onStatus={onStatus} onAssign={onAssign}
          onBulkStatus={onBulkStatus} onBulkAssign={onBulkAssign} onDelete={setToDelete}
          searching={search.trim() !== ""} historyHref={history} />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(v) => { if (!v) setToDelete(null); }}
        title={`ลบคำร้อง ${toDelete?.requestNo ?? ""}?`}
        description={
          <>
            <p>{toDelete?.description || "ไม่มีรายละเอียด"}</p>
            <p className="mt-2">
              ผู้แจ้ง {toDelete?.reporterName}
              {toDelete?.departmentName ? ` · ${toDelete.departmentName}` : ""}
            </p>
            {/* บอกผลที่ตามมาให้ครบ ไม่ใช่แค่ถามซ้ำ — ใบซ่อมที่ผูกอยู่จะถูกลบไปด้วย (ดู deleteRequest) */}
            {toDelete?.convertedTicket && (
              <p className="mt-2 font-medium text-destructive">
                มีใบซ่อม {toDelete.convertedTicket.ticketNo} ผูกอยู่ — จะถูกลบไปพร้อมกัน
              </p>
            )}
            <p className="mt-2 text-xs">คำร้องจะถูกย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</p>
          </>
        }
        confirmLabel="ลบคำร้อง"
        pending={deleting}
        onConfirm={confirmDelete}
      />
      {convertTarget && (
        <ConvertToTicketDialog
          key={convertTarget.id}
          request={{ id: convertTarget.id, reporterName: convertTarget.reporterName }}
          vendorNames={vendorNames}
          open
          onOpenChange={(v) => { if (!v) setConvertTarget(null); }}
        />
      )}
    </div>
    </ConvertProvider>
    </TicketLabelsProvider>
    </RequestWorkflowProvider>
  );
}

/**
 * กระดานว่าง — ต้องบอกเสมอว่า "ว่างเพราะกรองอะไรอยู่" ไม่ใช่แค่ "ไม่มีรายการ"
 * ตั้งแต่ตัวกรองประเภทคำร้องถูกจำข้ามการเปิดหน้า (STREAM_KEY / ค่าเริ่มต้นตามเจ้าของ stream)
 * คนที่เปิดมาเจอกระดานว่างอาจไม่รู้ตัวเลยว่ามีตัวกรองติดอยู่จากครั้งก่อน
 */
function EmptyBoard({ filters, onClear }: { filters: string[]; onClear: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-2 p-8 text-center">
      <p className="text-sm text-muted-foreground">ไม่มีรายการที่ตรงเงื่อนไข</p>
      {filters.length > 0 && (
        <>
          <p className="text-2xs text-muted-foreground">กรองอยู่: {filters.join(" · ")}</p>
          <button type="button" onClick={onClear}
            className="mt-1 flex min-h-11 items-center rounded-xl border border-border px-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-9">
            ล้างตัวกรองทั้งหมด
          </button>
        </>
      )}
    </Card>
  );
}
