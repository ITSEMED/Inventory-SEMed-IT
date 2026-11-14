"use client";

import Link from "@/components/ui/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { RequestPriority } from "@prisma/client";
import { Link2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  PROC_STATUS_TH, PROC_CLOSED, procColumnOf, outstandingQty, isDropped, isPastNeeded, lineIssueState, issuableNowQty, prepList, outstandingSummary,
  type ProcColumnKey, type LineIssueState,
} from "@/lib/procurement";
import { formatTrackToken } from "@/lib/track-token";
import { deleteRequest } from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";

/**
 * รายการคำขอเบิก แบบ "เคาน์เตอร์จ่ายของ" (ธีม nx) — แบบ B docs/mockups/procurement-nx-minimal-b.html
 * ใบที่ยังไม่ปิดกางของที่ขอเป็นตาราง ขอ | จ่ายแล้ว | ค้าง | ในคลัง | จ่ายได้ไหม · แผง "ของที่ต้องเตรียม" รวมของค้างจ่ายทุกใบเทียบคงเหลือ
 * สถานะของบรรทัดมาจาก lineIssueState() · จำนวนที่จ่ายได้จาก issuableNowQty() · แผงมาจาก prepList() — ห้ามคิดเองในไฟล์นี้
 * แทน requisition-list.tsx เดิม: เลือกหลายใบ ส่งออก Excel ลบที่เลือก จุดยังไม่ได้เปิดดู ลิงก์ติดตาม ยังอยู่ครบ
 */
export type ProcSort = "needed" | "recent" | "who" | "left";

const PER_PAGE = 25;
const STATUS_TONE: Record<ProcColumnKey, string> = { requested: "none", verified: "low", awaiting: "none", issued: "ok", rejected: "out" };
const LINE_LABEL: Record<Exclude<LineIssueState, "short" | "dropped">, string> = { go: "จ่ายได้เลย", offstock: "ของนอกคลัง", wait: "รอของเข้า", done: "จ่ายครบ" };
const LINE_CLASS: Record<LineIssueState, string> = { go: "go", short: "short", offstock: "off", wait: "wait", done: "ok", dropped: "drop" };
const PRIORITY_ORDER: Record<RequestPriority, number> = { high: 0, medium: 1, low: 2 };
const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE }) : "");
const dueSoon = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now() + 3 * 86400000;

export function ProcurementNxList({ rows, allRows, sort, onHandById, unreadIds, hasFilter, emptyText, title, onOpen }: {
  /** หัวกล่องรายการ — เปลี่ยนตามแท็บ (ต้องทำ / ปิดแล้ว / ทั้งหมด) */
  title?: string;
  /** หลังค้นหา กรองแท็บ และกรองความเร่งแล้ว */
  rows: ProcRow[];
  /** หลังค้นหาอย่างเดียว — ใช้กับแผงของที่ต้องเตรียม (ไม่ขึ้นกับแท็บ) */
  allRows: ProcRow[];
  sort: ProcSort;
  /** คงเหลือในคลังของของแต่ละอย่าง */
  onHandById: ReadonlyMap<number, number>;
  unreadIds: ReadonlySet<number>;
  hasFilter: boolean;
  /** ข้อความตอนว่างแทนค่าเริ่มต้น (เช่น แท็บ "ต้องทำ" ที่ไม่มีงานค้าง) */
  emptyText?: { title: string; hint: string };
  /** เปิดหน้าต่าง "จ่าย / จัดการ" ของใบ */
  onOpen: (row: ProcRow) => void;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [page, setPage] = useState(1);
  const [deleting, startDelete] = useTransition();
  const onHandOf = (id: number) => onHandById.get(id) ?? null;

  const sorted = useMemo(() => {
    const open = (r: ProcRow) => !PROC_CLOSED.includes(r.status);
    return [...rows].sort((a, b) => {
      if (sort === "recent") return b.requestNo.localeCompare(a.requestNo);
      if (sort === "who") return a.reporterName.localeCompare(b.reporterName, "th");
      if (sort === "left") return outstandingSummary(b.items).qty - outstandingSummary(a.items).qty;
      // needed: งานที่ยังค้าง + เร่งด่วนก่อน แล้ววันที่ต้องการเร็วสุด
      if (open(a) !== open(b)) return open(a) ? -1 : 1;
      if (PRIORITY_ORDER[a.priority] !== PRIORITY_ORDER[b.priority]) return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      const an = a.neededByDate ? new Date(a.neededByDate).getTime() : Infinity;
      const bn = b.neededByDate ? new Date(b.neededByDate).getTime() : Infinity;
      return an - bn;
    });
  }, [rows, sort]);

  // ตัวกรองหรือจำนวนแถวเปลี่ยน → กลับหน้าแรกและล้างการเลือก (กันลบใบที่มองไม่เห็นแล้ว)
  // ปรับ state ระหว่าง render (ไม่ใช้ effect) ตามแนวทางของ React เมื่อค่าที่ส่งเข้ามาเปลี่ยน
  const rowsKey = rows.map((r) => r.id).join(",");
  const [seenKey, setSeenKey] = useState(rowsKey);
  if (seenKey !== rowsKey) { setSeenKey(rowsKey); setSelected(new Set()); setPage(1); }

  const pages = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
  const current = Math.min(page, pages);
  const shown = sorted.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const shownIds = shown.map((r) => r.id);
  const picked = shown.filter((r) => selected.has(r.id));
  const allPicked = shownIds.length > 0 && picked.length === shownIds.length;
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const prep = useMemo(() => prepList(allRows, (id) => onHandById.get(id) ?? null), [allRows, onHandById]);
  const shortCount = prep.filter((p) => p.short > 0).length;

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    downloadXlsxSingle("procurement-selected", "คำขอเบิก", picked.map((r) => ({
      "เลขที่": r.requestNo, "สถานะ": PROC_STATUS_TH[r.status], "ผู้ขอ": r.reporterName, "แผนก": r.departmentName ?? "",
      "อุปกรณ์": r.items.map((i) => `${i.itemDescription} ×${i.quantity}`).join(", "),
      "ยื่นเมื่อ": fmtDay(r.createdAt), "ต้องการ": fmtDay(r.neededByDate),
      "ที่มา": r.source === "public" ? "ฟอร์มพนักงาน" : "IT คีย์เอง",
    })));
  }

  // ลบได้เฉพาะใบที่ปิดแล้ว (จ่ายแล้ว/ปฏิเสธ/ยกเลิก) — กฎเดียวกับปุ่มลบในหน้ารายละเอียด
  async function bulkDelete() {
    const deletable = picked.filter((r) => PROC_CLOSED.includes(r.status));
    const blocked = picked.length - deletable.length;
    if (deletable.length === 0) {
      toast.error("ลบได้เฉพาะคำขอที่ปิดแล้ว (จ่ายแล้ว/ปฏิเสธ/ยกเลิก) — ที่เลือกไว้ยังไม่ปิดทั้งหมด");
      return;
    }
    const ok = await confirm({
      title: `ลบคำขอ ${deletable.length} รายการ?`,
      description: blocked > 0
        ? `ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า — อีก ${blocked} รายการที่เลือกไว้ยังไม่ปิด จะไม่ถูกลบ`
        : "ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า",
      tone: "destructive",
    });
    if (!ok) return;
    startDelete(async () => {
      let failed = 0;
      for (const r of deletable) {
        const res = await deleteRequest(r.id);
        if (!res.success) failed++;
      }
      if (failed > 0) toast.warning(`ลบไม่สำเร็จ ${failed} จาก ${deletable.length} รายการ`);
      else toast.success(`ลบ ${deletable.length} รายการแล้ว`);
      setSelected(new Set());
      router.refresh();
    });
  }

  async function copyLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`);
      toast.success("คัดลอกลิงก์ติดตามแล้ว");
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }

  return (
    <div className="nxpq-split">
      <div className="nxpq-main">
        <div className="nxpq-box nx-still">
          <div className="nxpq-bh">
            <h2>{title ?? "ใบที่ต้องจ่าย"}<span>{sorted.length.toLocaleString()} ใบ</span></h2>
            {shownIds.length > 0 && (
              <label className="nxpq-all">
                <input type="checkbox" checked={allPicked} onChange={() => setSelected(allPicked ? new Set() : new Set(shownIds))} /> เลือกทุกใบที่แสดง
              </label>
            )}
          </div>
          {sorted.length === 0 ? (
            <div style={{ padding: "0 18px 18px" }}>
              <div className="nxsk-empty">
                <b>{emptyText?.title ?? "ไม่มีคำขอในหมวดนี้"}</b>
                {emptyText?.hint ?? (hasFilter ? "ลองล้างคำค้นหรือกดช่อง “ทั้งหมด”" : "กด “สร้างคำขอ” หรือส่งลิงก์ฟอร์มให้พนักงาน")}
              </div>
            </div>
          ) : shown.map((r) => {
            const col = procColumnOf(r.status, r.items);
            const closed = PROC_CLOSED.includes(r.status);
            const unread = unreadIds.has(r.id);
            const past = isPastNeeded(r);
            const items = [...r.items].sort((a, b) => outstandingQty(b) - outstandingQty(a));
            const goQty = closed ? 0 : issuableNowQty(r.items, onHandOf);
            return (
              <article key={r.id} className={`nxpq-req${selected.has(r.id) ? " sel" : ""}${closed ? " done" : ""}`}>
                <header>
                  <label className="nxpq-ck"><input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`เลือก ${r.requestNo}`} /></label>
                  <div className="nxpq-rh">
                    <div className="nxpq-no">
                      {unread && <span className="nxpq-new" role="img" aria-label="ยังไม่ได้เปิดดู" title="ยังไม่ได้เปิดดู" />}
                      <Link href={`/procurement/${r.requestNo}`} className="nxpq-id" translate="no" style={unread ? { fontWeight: 600 } : undefined}>{r.requestNo}</Link>
                      {r.priority === "high" && <span className="nxpq-urg">เร่งด่วน</span>}
                      <span className={`nxsk-st ${STATUS_TONE[col]}`}>{col === "awaiting" ? "รอของเข้า" : PROC_STATUS_TH[r.status]}</span>
                    </div>
                    <div className="nxpq-sub">
                      <b style={{ fontWeight: 500, color: "var(--nx-text)" }}>{r.reporterName}</b>
                      <span>{r.departmentName ?? "ไม่ระบุแผนก"}</span>
                      <span>{r.source === "public" ? "ฟอร์มพนักงาน" : "IT คีย์เอง"}</span>
                      <span>ยื่น {fmtDay(r.createdAt)}</span>
                      {r.neededByDate && <span className={past ? "late" : !closed && dueSoon(r.neededByDate) ? "soon" : undefined}>{past ? "เลยกำหนด · " : ""}ต้องการ {fmtDay(r.neededByDate)}</span>}
                      {r.trackToken && <span className="nxpq-token" translate="no" title="รหัสติดตามของผู้ขอ">{formatTrackToken(r.trackToken)}</span>}
                    </div>
                  </div>
                  <div className="nxpq-ra">
                    {!closed && (
                      <button type="button" className={goQty > 0 ? "nxsk-btn sm solid" : "nxsk-btn sm"} onClick={() => onOpen(r)}>
                        {goQty > 0 ? `จ่าย ${goQty.toLocaleString()} ชิ้น` : "จ่าย / จัดการ"}
                      </button>
                    )}
                    {r.trackToken && (
                      <button type="button" className="nxsk-btn sm ic" onClick={() => copyLink(r.trackToken!)} aria-label={`คัดลอกลิงก์ติดตามของ ${r.requestNo}`} title="คัดลอกลิงก์ติดตาม"><Link2 aria-hidden="true" /></button>
                    )}
                  </div>
                </header>
                {closed ? (
                  <p className="nxpq-sum">
                    {items.map((i, idx) => <span key={i.id}>{idx > 0 ? " · " : ""}<span className={isDropped(i.status) ? "drop" : undefined}>{i.itemDescription} ×{i.quantity}</span></span>)}
                  </p>
                ) : (
                  <table className="nxpq-lines">
                    <thead><tr><th>ของที่ขอ</th><th className="num">ขอ</th><th className="num">จ่ายแล้ว</th><th className="num">ค้าง</th><th className="num">ในคลัง</th><th>จ่ายได้ไหม</th></tr></thead>
                    <tbody>
                      {items.map((i) => {
                        const stock = i.stockItemId != null ? onHandOf(i.stockItemId) : null;
                        const state = lineIssueState(i, stock);
                        const label = state === "dropped" ? (i.status === "rejected" ? "ไม่อนุมัติ" : "ตัดออก")
                          : state === "short" ? (stock ? `ของไม่พอ มี ${stock.toLocaleString()}` : "ของหมด") : LINE_LABEL[state];
                        return (
                          <tr key={i.id} className={LINE_CLASS[state]}>
                            <td className="nm"><span title={i.itemDescription}>{i.itemDescription}</span></td>
                            <td className="num" data-l="ขอ">{i.quantity.toLocaleString()}</td>
                            <td className="num" data-l="จ่ายแล้ว">{i.issuedQty.toLocaleString()}</td>
                            <td className="num b" data-l="ค้าง">{state === "dropped" ? "—" : outstandingQty(i).toLocaleString()}</td>
                            <td className="num" data-l="ในคลัง">{stock == null ? <span className="nxpq-mu">นอกคลัง</span> : stock.toLocaleString()}</td>
                            <td><span className={`nxpq-ls ${LINE_CLASS[state]}`}>{label}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </article>
            );
          })}
          {pages > 1 && (
            <div className="nxsk-pager" style={{ padding: "10px 18px", borderTop: "1px solid var(--nx-line)" }}>
              <span>{((current - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(current * PER_PAGE, sorted.length).toLocaleString()} จาก {sorted.length.toLocaleString()}</span>
              <div>
                <button type="button" className="nxsk-btn sm" disabled={current === 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                <button type="button" className="nxsk-btn sm" disabled={current === pages} onClick={() => setPage(current + 1)}>ถัดไป</button>
              </div>
            </div>
          )}
        </div>
        {picked.length > 0 && (
          <div className="nxsk-sel" role="status" aria-live="polite">
            <span>เลือก <b>{picked.length}</b> คำขอ</span>
            <div>
              <button type="button" className="nxsk-btn sm" onClick={exportXlsx}>ส่งออก Excel</button>
              <button type="button" className="nxsk-btn sm" onClick={bulkDelete} disabled={deleting}>{deleting ? "กำลังลบ…" : "ลบที่เลือก"}</button>
              <button type="button" className="nxsk-btn sm" onClick={() => setSelected(new Set())}>ยกเลิก</button>
            </div>
          </div>
        )}
      </div>

      <aside className="nxpq-prep nx-card nx-still" aria-label="ของที่ต้องเตรียม">
        <h2>ของที่ต้องเตรียม<span>{prep.length.toLocaleString()} อย่าง{shortCount > 0 ? ` · ขาด ${shortCount}` : ""}</span></h2>
        {prep.length === 0 ? (
          <div className="nxsk-empty" style={{ padding: 18 }}><b>ไม่มีของค้างจ่าย</b>ทุกใบที่เปิดอยู่จ่ายครบแล้ว</div>
        ) : (
          <>
            <ul>
              {prep.map((p) => (
                <li key={p.key} className={p.short > 0 ? "short" : undefined}>
                  <span className="n" title={p.name}>{p.stockItemId != null ? <Link href={`/stock/${p.stockItemId}`} style={{ color: "inherit", textDecoration: "none" }}>{p.name}</Link> : p.name}</span>
                  <span className="q">ต้องจ่าย <b>{p.need.toLocaleString()}</b> · {p.requests.toLocaleString()} ใบ</span>
                  <span className="s">
                    {p.onHand == null ? <span className="nxpq-mu">นอกคลัง</span>
                      : p.short > 0 ? <span className="nxpq-ls short">มี {p.onHand.toLocaleString()} ขาด {p.short.toLocaleString()}</span>
                      : <span className="nxpq-ls go">มี {p.onHand.toLocaleString()} พอ</span>}
                  </span>
                </li>
              ))}
            </ul>
            <Link className="nxsk-btn sm" href="/stock?tab=reorder">ดูรายการต้องสั่งที่หน้าคลัง</Link>
          </>
        )}
        <p className="nxpq-mu" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>รวมของที่ยังค้างจ่ายของทุกใบที่ยังไม่ปิด เทียบกับคงเหลือในคลังตอนนี้ · เรียงที่ขาดไว้บน</p>
      </aside>
      {confirmDialog}
    </div>
  );
}
