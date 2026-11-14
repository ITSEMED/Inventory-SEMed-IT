"use client";

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Link2, Pencil, Plus, Printer } from "lucide-react";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import {
  PROC_CLOSED, PROC_STATUS_TH, procColumnOf, outstandingQty, outstandingSummary, isDropped, isPartiallyIssued, isPastNeeded, pendingReason, lineIssueState,
  type ProcColumnKey, type LineIssueState,
} from "@/lib/procurement";
import { procItemSummary } from "@/lib/procurement-flow";
import { sessionErrorToast } from "@/lib/session-error";
import { formatTrackToken } from "@/lib/track-token";
import { IssueItemDialog, type IssueItem } from "@/app/(main)/procurement/issue-item-dialog";
import { RequestItemEditDialog, type EditableItem } from "@/app/(main)/procurement/request-item-edit-dialog";
import { RequestHeaderEditDialog } from "@/app/(main)/procurement/request-header-edit-dialog";
import {
  rejectRequest, setProcStatus, cancelRequest, deleteRequest,
  cancelRequestItem, rejectRequestItem, markItemAwaitingStock, reopenProcRequest,
} from "@/lib/actions/procurement-requests";
import type { ProcRow, ProcItemRow, ProcIssueEvent } from "@/lib/queries/procurement-request-row";
import "@/styles/nx-theme.css";
import "@/components/stock/nx-stock.css";
import "./nx-procurement.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-procurement-detail.css";

/**
 * หน้ารายละเอียดของคำขอเบิก /procurement/[requestNo] (ธีม nx)
 * แบบที่ผู้ใช้เลือก (2569-10-08): A docs/mockups/procurement-detail-nx-minimal.html + การแบ่งกลุ่มของที่ขอของแบบ B
 * (ต้องจ่าย · รอของเข้า · จบแล้ว) · ขั้น "ตรวจของชำรุด" คงไว้
 *
 * variant="dialog" = หน้าต่าง "จ่าย / จัดการ" ของหน้ารายการ /procurement (แบบ docs/mockups/procurement-dialog-nx-minimal.html)
 * เป็นใบเดียวกัน ตัดเหลืองานที่ทำที่เคาน์เตอร์: ของที่ขอ + ปุ่มตัดสิน — ไม่มีเส้นทางของใบ บันทึก และประวัติการแก้ไข (ดูได้จาก "เปิดเต็มหน้า")
 * ตรรกะการสั่งงาน (จ่าย รอของ ไม่อนุมัติ ตัดออก ยกเลิก เปิดเคสใหม่ ลบ) มีที่นี่ที่เดียว ใช้ทั้งหน้าเต็มและหน้าต่าง
 * สถานะ "จ่ายได้ไหม" ของบรรทัดมาจาก lineIssueState() ตัวเดียวกับหน้ารายการ
 */
type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };
type Result = { success: boolean; error?: string };

export type TicketTrack = {
  headline: string;
  tone: "late" | "ok" | "";
  neededLabel: string;
  steps: { key: string; label: string; state: "done" | "active" | "todo" | "dead"; sub: string; who: string | null }[];
  qtyIssued: number; qtyTotal: number; rejected: number; cancelled: number;
};
export type TicketFact = { label: string; when: string; by: string | null; note: string | null };
export type TicketAudit = { id: number; summary: string; by: string | null; when: string };

const STATUS_TONE: Record<ProcColumnKey, string> = { requested: "none", verified: "low", awaiting: "none", issued: "ok", rejected: "out" };
/** สีของขั้นปัจจุบันบนราง — รอ IT = ส้ม (ต้องลงมือ) ต่างจากป้ายสถานะที่เป็นสีเทา */
const RAIL_TONE: Record<ProcColumnKey, string> = { requested: "var(--nx-warn)", verified: "var(--nx-warn)", awaiting: "var(--nx-info)", issued: "var(--nx-ok)", rejected: "var(--nx-crit)" };
const PRIORITY_TH: Record<string, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const LINE_CLASS: Record<LineIssueState, string> = { go: "go", short: "short", offstock: "off", wait: "wait", done: "ok", dropped: "drop" };

/** หน้าต่างถูกวาดนอกหน้า — ผู้เรียกครอบด้วยกล่อง .nasx.nxpd-dlg เพื่อให้ตัวแปรสีของธีมใช้ได้ (ดู procurement-inbox.tsx) */
type PageOnly = { variant?: "page"; track: TicketTrack; facts: TicketFact[]; oldAssets: { assetId: string; label: string | null }[]; audit: TicketAudit[]; onClose?: undefined };
type DialogOnly = { variant: "dialog"; onClose: () => void; track?: undefined; facts?: undefined; oldAssets?: undefined; audit?: undefined };

export function ProcurementTicketNx({ row, departments, sites, categories, stockPick, vendorNames, openIssueItemId, track, facts, oldAssets, audit, variant = "page", onClose }: {
  row: ProcRow;
  departments: Dept[]; sites: SiteOpt[]; categories: Cat[]; stockPick: StockPick[]; vendorNames: string[];
  /** เปิดกล่องจ่ายของรายการนี้ทันที — มาจากลิงก์ "ไปจ่าย" หลังรับของเข้าคลัง */
  openIssueItemId?: number | null;
} & (PageOnly | DialogOnly)) {
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [issuing, setIssuing] = useState<IssueItem | null>(() => {
    const full = openIssueItemId != null ? row.items.find((x) => x.id === openIssueItemId) : null;
    // เปิดให้เฉพาะรายการที่ยังจ่ายได้จริง — ลิงก์เก่าที่รายการจ่ายไปแล้วต้องไม่เปิดกล่องค้าง
    if (!full || PROC_CLOSED.includes(row.status) || (full.status !== "pending" && full.status !== "awaiting_stock")) return null;
    return toIssueItem(full, row);
  });
  const [editing, setEditing] = useState<EditableItem | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);
  const [verifyNote, setVerifyNote] = useState(row.verifyNote ?? "");
  const [copied, setCopied] = useState(false);

  const closed = PROC_CLOSED.includes(row.status);
  const col = procColumnOf(row.status, row.items);
  const stockById = useMemo(() => new Map(stockPick.map((s) => [s.id, s])), [stockPick]);
  const onHandOf = (i: ProcItemRow) => (i.stockItemId != null ? stockById.get(i.stockItemId)?.onHand ?? null : null);
  const outstanding = outstandingSummary(row.items);
  // รางขั้น: ขั้นปัจจุบัน = ขั้นที่กำลังทำ · ใบที่ปิดแล้ว (จ่ายครบ/ไม่อนุมัติ/ยกเลิก) หยุดที่ขั้นสุดท้ายและไม่วิ่ง
  const railActive = track ? track.steps.findIndex((s) => s.state === "active" || s.state === "dead") : -1;
  const railAt = track ? (railActive >= 0 ? railActive : track.steps.length - 1) : 0;
  const railStill = closed || railActive < 0;
  const railTone = RAIL_TONE[col];

  // ของที่ขอแบ่งตามสิ่งที่ต้องทำ — ของที่ต้องลงมืออยู่บนเสมอ
  const todo = row.items.filter((i) => pendingReason(i) === "ready");
  const waiting = row.items.filter((i) => pendingReason(i) === "awaiting_stock");
  const finished = row.items.filter((i) => outstandingQty(i) === 0);

  // NB: ต้อง try/catch — ถ้า server action reject (action-id ไม่ตรงหลัง deploy, เน็ตหลุด) จะเด้ง error boundary แทน toast
  function run(fn: () => Promise<Result>, msg: string, after?: () => void) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); setRejecting(false); setRejectReason(""); if (after) after(); else router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }
  // ยืนยันก่อนทำงานที่ย้อนกลับยาก — ถามให้จบก่อนค่อยเริ่ม transition (เรียก confirm ใน startTransition แล้วหน้าต่างไม่เปิด)
  async function confirmRun(title: string, fn: () => Promise<Result>, msg: string) {
    if (!(await confirm({ title, description: "ยืนยันเพื่อดำเนินการต่อ" }))) return;
    run(fn, msg);
  }
  /** งานที่ปิดทั้งใบ: ในหน้าต่าง = โหลดรายการใหม่แล้วปิดหน้าต่าง · ในหน้าเต็ม = โหลดหน้าใหม่ตามปกติ */
  const afterClose = onClose ? () => { router.refresh(); onClose(); } : undefined;
  async function runDelete() {
    if (!(await confirm({ title: `ลบคำขอ ${row.requestNo}?`, description: "ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า", tone: "destructive" }))) return;
    // หลังลบ URL ของหน้าเต็มจะ 404 — ออกไปหน้ารายการแทนการ refresh
    run(() => deleteRequest(row.id), "ลบคำขอแล้ว", afterClose ?? (() => router.push("/procurement")));
  }
  async function copyLink() {
    if (!row.trackToken) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${row.trackToken}`);
      setCopied(true);
      toast.success("คัดลอกลิงก์ติดตามแล้ว");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }
  async function rejectItem(it: ProcItemRow) {
    const reason = await prompt({
      title: `ไม่อนุมัติรายการ #${it.lineNo}`,
      description: `${it.itemDescription} — ผู้ขอจะเห็นเหตุผลนี้ในหน้าติดตาม`,
      label: "เหตุผลที่ไม่อนุมัติ", placeholder: "เช่น มีเครื่องสำรองให้ใช้แทนแล้ว", confirmLabel: "ไม่อนุมัติ",
    });
    if (reason != null) run(() => rejectRequestItem(it.id, reason), "ไม่อนุมัติรายการแล้ว");
  }
  async function cutItem(it: ProcItemRow) {
    const reason = await prompt({
      title: `ตัดส่วนที่เหลือของรายการ #${it.lineNo} ออก`,
      description: `${it.itemDescription} — ที่จ่ายไปแล้วยังคงอยู่ ปิดเฉพาะส่วนที่ยังไม่ได้จ่าย`,
      label: "เหตุผล", confirmLabel: "ตัดออก",
    });
    if (reason != null) run(() => cancelRequestItem(it.id, reason), "ตัดส่วนที่เหลือออกแล้ว");
  }
  async function cancelAll() {
    const reason = await prompt({
      title: `ยกเลิกคำขอ ${row.requestNo}`,
      description: "รายการที่ยังไม่จ่ายจะถูกปิดทั้งหมด (ที่จ่ายไปแล้วคงเดิม) — ใช้เมื่อผู้ขอถอนเรื่อง",
      label: "เหตุผลที่ยกเลิก", confirmLabel: "ยกเลิกคำขอ",
    });
    if (reason != null) run(() => cancelRequest(row.id, reason), "ยกเลิกคำขอแล้ว", afterClose);
  }

  const line = (it: ProcItemRow) => {
    const stock = onHandOf(it);
    const state = lineIssueState(it, stock);
    const left = outstandingQty(it);
    const dropped = isDropped(it.status);
    const label = state === "dropped" ? (it.status === "rejected" ? "ไม่อนุมัติ" : "ตัดออก")
      : state === "done" ? "จ่ายครบ" : state === "wait" ? "รอของเข้า"
      : state === "short" ? (stock ? `ของไม่พอ มี ${stock.toLocaleString()}` : "ของหมด")
      : state === "offstock" ? "ของนอกคลัง" : "จ่ายได้เลย";
    const sub = [
      [it.stockItemBrand, it.stockItemModel].filter(Boolean).join(" ") || null,
      it.categoryLabel ? `ครุภัณฑ์ · ${it.categoryLabel}` : "สิ้นเปลือง",
      it.stockItemUnitPrice != null ? `${formatCurrency(it.stockItemUnitPrice)}${it.stockItemUnit ? ` / ${it.stockItemUnit}` : ""}` : null,
      it.companyName ? `เบิกให้บริษัท ${it.companyName}` : null,
    ].filter(Boolean).join(" · ");
    const actionable = !closed && !dropped && left > 0;
    const canGive = state === "go" || (state === "short" && !!stock);
    return (
      <div key={it.id} className={`nxpd-line${dropped ? " off drop" : left === 0 ? " off" : ""}`}>
        <div className="nxpd-lt">
          <span className="no">{it.lineNo}</span>
          <span className="nm">
            <b>{it.itemDescription}</b>
            <small>
              {sub}
              {it.createdAssetLabel && <> · ขึ้นทะเบียนเป็น <Link href={`/assets/item/${it.createdAssetLabel}`} className="nxpq-id" translate="no">{it.createdAssetLabel}</Link></>}
            </small>
          </span>
          <span className="num" data-l="ขอ">{it.quantity.toLocaleString()}</span>
          <span className="num" data-l="จ่ายแล้ว">{it.issuedQty.toLocaleString()}</span>
          <span className="num b" data-l="ค้าง">{dropped ? "—" : left.toLocaleString()}</span>
          <span className="num" data-l="ในคลัง">{stock == null ? <span className="nxpd-mu">นอกคลัง</span> : stock.toLocaleString()}</span>
          <span className="st"><span className={`nxpq-ls ${LINE_CLASS[state]}`}>{label}</span></span>
        </div>
        {dropped && it.resolutionNote && <p className="nxpd-note">เหตุผล: <b>{it.resolutionNote}</b></p>}
        <IssueLog issues={it.issues} fallbackUnitPrice={it.stockItemUnitPrice} />
        {actionable && (
          <div className="nxpd-la">
            <button type="button" className={canGive ? "nxsk-btn sm solid" : "nxsk-btn sm"} onClick={() => setIssuing(toIssueItem(it, row))}>
              {isPartiallyIssued(it) ? `จ่ายที่เหลือ (${left.toLocaleString()})` : "จ่าย"}
            </button>
            {it.status === "pending"
              ? <button type="button" className="nxsk-btn sm" disabled={pending} onClick={() => run(() => markItemAwaitingStock(it.id), "ตั้งเป็นรอของเข้าแล้ว")}>ของหมด รอของเข้า</button>
              : <Link className="nxsk-btn sm" href="/stock?tab=reorder">ดูยอดต้องสั่ง</Link>}
            {it.issuedQty === 0
              ? <button type="button" className="nxsk-btn sm" onClick={() => rejectItem(it)}>ไม่อนุมัติ</button>
              : <button type="button" className="nxsk-btn sm" onClick={() => cutItem(it)}>ตัดส่วนที่เหลือออก</button>}
            <button type="button" className="nxsk-btn sm" aria-label={`แก้รายการ #${it.lineNo} (${it.itemDescription})`}
              onClick={() => setEditing({ id: it.id, lineNo: it.lineNo, itemDescription: it.itemDescription, quantity: it.quantity, stockItemId: it.stockItemId, categoryId: it.categoryId, requestKind: it.requestKind, oldAssetId: it.oldAssetId, oldAssetLabel: it.oldAssetLabel, issuedQty: it.issuedQty })}>
              แก้รายการ
            </button>
          </div>
        )}
      </div>
    );
  };
  const group = (title: string, hint: string, cls: string, items: ProcItemRow[]) => items.length > 0 && (
    <div className={`nxpd-grp ${cls}`}>
      <h3>{title}<b>{items.length}</b><small>{hint}</small></h3>
      {items.map(line)}
    </div>
  );

  const addItemButton = !closed && (
    <button type="button" className="nxsk-btn sm"
      onClick={() => setEditing({ id: null, lineNo: 0, itemDescription: "", quantity: 1, stockItemId: null, categoryId: null, requestKind: "new", oldAssetId: null, oldAssetLabel: null })}>
      <Plus aria-hidden="true" />เพิ่มรายการ
    </button>
  );
  const itemsBox = (
    <section className="nxpd-box nx-still">
      <div className="nxpd-bh">
        <h2>ของที่ขอ<span>{row.items.length} รายการ{!closed && outstanding.qty > 0 ? ` · ค้างจ่าย ${outstanding.qty.toLocaleString()} ชิ้น${outstanding.awaitingStock > 0 ? ` · รอของ ${outstanding.awaitingStock.toLocaleString()}` : ""}` : ""}</span></h2>
        {addItemButton}
      </div>
      {row.items.length === 0 ? (
        <div className="nxpd-pad"><div className="nxsk-empty"><b>ใบนี้ยังไม่มีรายการ</b>{closed ? "" : "กด “เพิ่มรายการ” เพื่อใส่ของที่ขอ"}</div></div>
      ) : (
        <>
          <div className="nxpd-lh nxpd-lt" aria-hidden="true"><span>#</span><span>ของที่ขอ</span><span>ขอ</span><span>จ่ายแล้ว</span><span>ค้าง</span><span>ในคลัง</span><span>จ่ายได้ไหม</span></div>
          {group("ต้องจ่าย", "ของที่ยังค้างและไม่ได้รอของ", "go", todo)}
          {group("รอของเข้า", "ของหมด รอรับเข้าคลัง", "wait", waiting)}
          {group("จบแล้ว", "จ่ายครบ ไม่อนุมัติ หรือตัดออก", "fin", finished)}
        </>
      )}
    </section>
  );
  const startVerify = () => confirmRun(`เริ่มตรวจของชำรุดของ ${row.requestNo}?`, () => setProcStatus(row.id, "verified"), "ตั้งเป็นตรวจของชำรุดแล้ว");
  const verifyForm = (
    <div className="nxpd-pad nxpd-verify">
      <label>ผลตรวจของชำรุด (ไม่บังคับ)
        <input type="text" className="nxsk-in" value={verifyNote} onChange={(e) => setVerifyNote(e.target.value)} placeholder="เช่น เมาส์ตัวเดิมปุ่มซ้ายเสีย ใช้ต่อไม่ได้" />
      </label>
      <div className="nxpd-row">
        <button type="button" className="nxsk-btn sm" disabled={pending} onClick={() => run(() => setProcStatus(row.id, "verified", verifyNote), "บันทึกผลตรวจแล้ว")}>{pending ? "กำลังบันทึก…" : "บันทึกผลตรวจ"}</button>
        <button type="button" className="nxsk-btn sm" onClick={() => confirmRun("ยกเลิกขั้นตรวจของชำรุด กลับไปรอพิจารณา?", () => setProcStatus(row.id, "requested"), "กลับไปรอพิจารณาแล้ว")}>ไม่ต้องตรวจแล้ว</button>
      </div>
    </div>
  );
  const rejectForm = (
    <>
      <input type="text" className="nxsk-in" autoFocus value={rejectReason} placeholder="เหตุผลที่ไม่อนุมัติ (ผู้ขอเห็นข้อความนี้)" aria-label="เหตุผลที่ไม่อนุมัติคำขอ" aria-invalid={rejectError ? true : undefined}
        onChange={(e) => { setRejectReason(e.target.value); if (rejectError) setRejectError(""); }} />
      <button type="button" className="nxsk-btn sm solid" disabled={pending}
        onClick={() => {
          if (!rejectReason.trim()) { setRejectError("กรุณาระบุเหตุผลที่ไม่อนุมัติ"); return; }
          run(() => rejectRequest(row.id, rejectReason), "ไม่อนุมัติคำขอแล้ว", afterClose);
        }}>{pending ? "กำลังบันทึก…" : "ยืนยันไม่อนุมัติ"}</button>
      <button type="button" className="nxsk-btn sm" onClick={() => { setRejecting(false); setRejectReason(""); setRejectError(""); }}>ยกเลิก</button>
    </>
  );
  const closedActions = (
    <>
      {(row.status === "rejected" || row.status === "cancelled") && (
        <button type="button" className="nxsk-btn sm" onClick={() => confirmRun(`เปิดเคส ${row.requestNo} ใหม่? สถานะจะกลับไป "รอพิจารณา" และรายการที่ปิดไว้จะเปิดให้จ่ายได้อีก`, () => reopenProcRequest(row.id), "เปิดเคสใหม่แล้ว")}>เปิดเคสใหม่</button>
      )}
      <button type="button" className="nxsk-btn sm" onClick={runDelete}>ลบคำขอ</button>
    </>
  );
  const modals = (
    <>
      {issuing && (
        <IssueItemDialog item={issuing}
          stock={issuing.stockItemId != null ? (() => { const s = stockById.get(issuing.stockItemId!); return s ? { canConvertToAsset: s.canConvertToAsset, onHand: s.onHand ?? 0 } : null; })() : null}
          departments={departments} sites={sites} categories={categories.map((c) => ({ code: c.code, nameTh: c.nameTh }))} vendorNames={vendorNames}
          onClose={() => setIssuing(null)}
          onDone={() => { setIssuing(null); router.refresh(); }} />
      )}
      {editing && (
        <RequestItemEditDialog item={editing} requestId={row.id} stockPick={stockPick} categories={categories}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); router.refresh(); }} />
      )}
      {editingHeader && (
        <RequestHeaderEditDialog row={row} departments={departments}
          onClose={() => setEditingHeader(false)}
          onDone={() => { setEditingHeader(false); router.refresh(); }} />
      )}
      {dialog}
      {promptDialog}
    </>
  );
  const statusPills = (
    <>
      <span className={`nxsk-st ${STATUS_TONE[col]}`}>{col === "awaiting" ? "รอของเข้า" : PROC_STATUS_TH[row.status]}</span>
      {row.priority === "high" ? <span className="nxpq-urg">เร่งด่วน</span> : <span className="nxsk-st none">{PRIORITY_TH[row.priority] ?? row.priority}</span>}
    </>
  );

  if (variant === "dialog") {
    const sum = procItemSummary(row.items);
    const late = isPastNeeded(row);
    return (
      <div className="nxsk nxpq nxpd">
        <div className="nxsk-page">
          <header className="nxpd-dh">
            <h2><span className="nxpq-id" translate="no">{row.requestNo}</span>{statusPills}</h2>
            <p>
              <b>{row.reporterName}</b> · {row.departmentName ?? "ไม่ระบุแผนก"} · {row.source === "public" ? "ฟอร์มพนักงาน" : "IT คีย์เอง"} · ต้องการภายใน{" "}
              {row.neededByDate ? <span className={late ? "late" : undefined}>{formatDate(row.neededByDate)}{late ? " (เลยกำหนด)" : ""}</span> : "ไม่ได้ระบุ"}
              {" "}<Link href={`/procurement/${row.requestNo}`}><ExternalLink aria-hidden="true" />เปิดเต็มหน้า</Link>
            </p>
          </header>
          {sum.qtyTotal > 0 && (
            <div className="nxpd-bar" role="img" aria-label={`จ่ายแล้ว ${sum.qtyIssued} จาก ${sum.qtyTotal} ชิ้น`}>
              <i style={{ "--p": `${(sum.qtyIssued / sum.qtyTotal) * 100}%` } as CSSProperties} />
              <span>
                จ่ายแล้ว {sum.qtyIssued.toLocaleString()} จาก {sum.qtyTotal.toLocaleString()} ชิ้น
                {sum.qtyTotal > sum.qtyIssued ? ` · ค้าง ${(sum.qtyTotal - sum.qtyIssued).toLocaleString()}` : ""}
                {!closed && outstanding.awaitingStock > 0 ? ` · รอของ ${outstanding.awaitingStock.toLocaleString()}` : ""}
                {sum.rejected > 0 ? ` · ไม่อนุมัติ ${sum.rejected} รายการ` : ""}
                {sum.cancelled > 0 ? ` · ตัดออก ${sum.cancelled} รายการ` : ""}
              </span>
            </div>
          )}
          <dl className="nxpd-facts">
            <div><dt>เหตุผล</dt><dd>{row.reason || <span className="nxpd-mu">ไม่ได้ระบุ</span>}</dd></div>
            {row.trackToken && (
              <div><dt>รหัสติดตาม</dt><dd><span className="nxpq-id" translate="no">{formatTrackToken(row.trackToken)}</span><button type="button" className="nxsk-btn sm" onClick={copyLink}><Link2 aria-hidden="true" />{copied ? "คัดลอกแล้ว" : "ลิงก์ติดตาม"}</button></dd></div>
            )}
          </dl>
          {!closed && row.status === "verified" && (
            <section className="nxpd-box"><div className="nxpd-bh"><h2>ตรวจของชำรุด<span>กำลังตรวจของเก่าก่อนจ่าย</span></h2></div>{verifyForm}</section>
          )}
          {itemsBox}
          <div className="nxpd-dfoot">
            {closed ? <div>{closedActions}</div> : rejecting ? (
              <div className="grow">{rejectForm}{rejectError && <p className="nxpd-err" role="alert">{rejectError}</p>}</div>
            ) : (
              <div>
                <button type="button" className="nxsk-btn sm" onClick={() => setEditingHeader(true)}><Pencil aria-hidden="true" />แก้ข้อมูลคำขอ</button>
                {row.status !== "verified" && <button type="button" className="nxsk-btn sm" onClick={startVerify}>ตรวจของชำรุดก่อนจ่าย</button>}
                <button type="button" className="nxsk-btn sm" onClick={() => setRejecting(true)}>ไม่อนุมัติทั้งใบ</button>
                <button type="button" className="nxsk-btn sm" onClick={cancelAll}>ยกเลิกคำขอ</button>
              </div>
            )}
            {(closed || !rejecting) && <div><button type="button" className="nxsk-btn sm" onClick={onClose}>ปิด</button></div>}
          </div>
        </div>
        {modals}
      </div>
    );
  }

  // โหมดหน้าเต็มต้องมีข้อมูลเส้นทางของใบครบ (ชนิดของ props บังคับไว้แล้ว — บรรทัดนี้ให้ TypeScript รู้หลังแตกตัวแปร)
  if (!track || !facts || !oldAssets || !audit) return null;

  return (
    <div className="nxsk nxpq nxpd">
      <div className="nxsk-page nx-enter">
        <nav className="nxpd-crumb" aria-label="ตำแหน่งของหน้า">
          <Link href="/procurement">คำขอเบิกอุปกรณ์</Link><span aria-hidden="true">›</span>
          <span className="nxpq-id" translate="no" aria-current="page">{row.requestNo}</span>
        </nav>
        <header className="nxsk-head nxpd-head">
          <div>
            <h1>
              <span className="nxpq-id" translate="no">{row.requestNo}</span>
              {statusPills}
            </h1>
            <p><b>{row.reporterName}</b> · {row.departmentName ?? "ไม่ระบุแผนก"} · {row.source === "public" ? "ฟอร์มพนักงาน" : "IT คีย์เอง"}</p>
          </div>
          <div className="nxsk-acts">
            {!closed && <button type="button" className="nxsk-btn" onClick={() => setEditingHeader(true)}><Pencil aria-hidden="true" />แก้ข้อมูลคำขอ</button>}
            {row.trackToken && <button type="button" className="nxsk-btn" onClick={copyLink}><Link2 aria-hidden="true" />{copied ? "คัดลอกแล้ว" : "ลิงก์ติดตาม"}</button>}
            <Link className="nxsk-btn" href={`/procurement/${row.requestNo}/print`}><Printer aria-hidden="true" />พิมพ์ใบเบิก</Link>
          </div>
        </header>

        <section className="nx-card nxpd-track nx-still" aria-label="เส้นทางของใบ">
          <div className="nxpd-th">
            <b className={track.tone || undefined}>{track.headline}</b>
            <span>ต้องการของภายใน {track.neededLabel}{!closed && outstanding.qty > 0 ? ` · ค้างจ่าย ${outstanding.qty.toLocaleString()} ชิ้น` : ""}</span>
          </div>
          {/* รางแสงตัวเดียวกับขั้นของงานในหน้าคำร้อง/ใบซ่อม (nx-requests.css) — มีสีเฉพาะขั้นปัจจุบัน สีตามสถานะของใบ */}
          <div className={cn("nxr-rail nxpd-rail", railStill && "done")} style={{ "--c": railTone, "--n": track.steps.length, "--f": `${track.steps.length > 1 ? (railAt / (track.steps.length - 1)) * 100 : 100}%` } as CSSProperties}>
            <div className="track" aria-hidden="true"><span className="fill" /></div>
            <ol>
              {track.steps.map((s, i) => (
                <li key={s.key} className={i === railAt ? "now" : s.state === "done" ? "ok" : undefined} aria-current={i === railAt ? "step" : undefined}>
                  <i aria-hidden="true" />
                  <div className="lab">
                    <b>{s.label}</b>
                    <span>{s.sub}</span>
                    {s.who && <span className="who" title={s.who}>{s.who}</span>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {track.qtyTotal > 0 && (
            <div className="nxpd-bar" role="img" aria-label={`จ่ายแล้ว ${track.qtyIssued} จาก ${track.qtyTotal} ชิ้น`}>
              <i style={{ "--p": `${(track.qtyIssued / track.qtyTotal) * 100}%` } as CSSProperties} />
              <span>
                จ่ายแล้ว {track.qtyIssued.toLocaleString()} จาก {track.qtyTotal.toLocaleString()} ชิ้น
                {track.qtyTotal > track.qtyIssued ? ` · ค้าง ${(track.qtyTotal - track.qtyIssued).toLocaleString()}` : ""}
                {track.rejected > 0 ? ` · ไม่อนุมัติ ${track.rejected} รายการ` : ""}
                {track.cancelled > 0 ? ` · ตัดออก ${track.cancelled} รายการ` : ""}
              </span>
            </div>
          )}
        </section>

        <div className="nxpd-cols">
          <div className="nxpd-col">
            {itemsBox}

            {!closed && (
              <section className="nxpd-box nx-still">
                <div className="nxpd-bh">
                  <h2>ตรวจของชำรุด<span>{row.status === "verified" ? "กำลังตรวจของเก่าก่อนจ่าย" : "ใช้เมื่อเบิกของใหม่แทนของเดิมที่เสีย"}</span></h2>
                  {row.status !== "verified" && (
                    <button type="button" className="nxsk-btn sm" onClick={startVerify}>ตรวจของชำรุดก่อนจ่าย</button>
                  )}
                </div>
                {row.status === "verified" && verifyForm}
              </section>
            )}

            <section className="nxpd-box nx-still">
              <div className="nxpd-bh"><h2>ปิดเรื่อง<span>{closed ? "ใบนี้ปิดแล้ว" : "ปิดทั้งใบโดยไม่จ่ายของที่เหลือ"}</span></h2></div>
              <div className="nxpd-pad">
                {closed ? (
                  <div className="nxpd-row">{closedActions}</div>
                ) : rejecting ? (
                  <>
                    <div className="nxpd-row">{rejectForm}</div>
                    {rejectError && <p className="nxpd-err" role="alert">{rejectError}</p>}
                  </>
                ) : (
                  <div className="nxpd-row">
                    <button type="button" className="nxsk-btn sm" onClick={() => setRejecting(true)}>ไม่อนุมัติทั้งใบ</button>
                    <button type="button" className="nxsk-btn sm" onClick={cancelAll}>ยกเลิกคำขอ</button>
                  </div>
                )}
              </div>
            </section>
          </div>

          <aside className="nxpd-col">
            <section className="nxpd-box nx-still">
              <div className="nxpd-bh"><h2>ข้อมูลคำขอ</h2></div>
              <div className="nxpd-pad">
                <dl className="nxpd-kv">
                  <div><dt>ผู้ขอ</dt><dd>{row.reporterName}<small>{row.departmentName ?? "ไม่ระบุแผนก"}</small></dd></div>
                  <div><dt>ยื่นเมื่อ</dt><dd>{formatDate(row.createdAt)}<small>{row.source === "public" ? "ฟอร์มออนไลน์ (พนักงาน)" : "IT คีย์เอง"}</small></dd></div>
                  <div><dt>ต้องการภายใน</dt><dd className={track.tone === "late" && !closed ? "late" : undefined}>{track.neededLabel}</dd></div>
                  <div><dt>เหตุผล</dt><dd>{row.reason || <span className="nxpd-mu">ไม่ได้ระบุ</span>}</dd></div>
                  <div><dt>รหัสติดตาม</dt><dd>{row.trackToken ? <><span className="nxpq-id" translate="no">{formatTrackToken(row.trackToken)}</span><small>ผู้ขอใช้ดูสถานะได้โดยไม่ต้องล็อกอิน</small></> : <span className="nxpd-mu">ไม่มี</span>}</dd></div>
                  {oldAssets.length > 0 && (
                    <div><dt>ของเก่าที่จะถูกแทน</dt><dd>{oldAssets.map((a) => <Link key={a.assetId} href={`/assets/item/${a.assetId}`} style={{ display: "flex" }}><span className="nxpq-id" translate="no">{a.assetId}</span>{a.label}</Link>)}</dd></div>
                  )}
                </dl>
              </div>
            </section>

            {facts.length > 0 && (
              <section className="nxpd-box nx-still">
                <div className="nxpd-bh"><h2>บันทึกการดำเนินการ</h2></div>
                <div className="nxpd-pad">
                  <ul className="nxpd-log">
                    {facts.map((f) => <li key={f.label}><b style={{ fontWeight: 500 }}>{f.label}</b><small>{f.when}{f.by ? ` · ${f.by}` : ""}</small>{f.note && <span>{f.note}</span>}</li>)}
                  </ul>
                </div>
              </section>
            )}

            <section className="nxpd-box nx-still">
              <div className="nxpd-bh"><h2>ประวัติการแก้ไข<span>{audit.length} รายการ</span></h2></div>
              <div className="nxpd-pad">
                {audit.length === 0 ? <p className="nxpd-mu" style={{ margin: 0, fontSize: 14 }}>ยังไม่มีการเปลี่ยนแปลงในใบนี้</p> : (
                  <ul className="nxpd-log">
                    {audit.map((a) => <li key={a.id}><span>{a.summary}</span><small>{a.when}{a.by ? ` · ${a.by}` : ""}</small></li>)}
                  </ul>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {modals}
    </div>
  );
}

function toIssueItem(full: ProcItemRow, row: ProcRow): IssueItem {
  return {
    id: full.id, lineNo: full.lineNo, itemDescription: full.itemDescription,
    quantity: full.quantity, issuedQty: full.issuedQty,
    stockItemId: full.stockItemId, categoryId: full.categoryId, categoryCode: full.categoryCode,
    requestKind: full.requestKind, oldAssetId: full.oldAssetId, oldAssetLabel: full.oldAssetLabel,
    requester: { employeeId: row.requesterEmployeeId, name: row.reporterName, departmentId: row.departmentId, departmentName: row.departmentName }, requestNo: row.requestNo,
  };
}

/**
 * ประวัติการจ่ายของรายการหนึ่ง — บรรทัดละครั้ง (ดู "Issue event" ใน CONTEXT.md)
 * ราคา ณ ครั้งที่จ่ายก่อนเสมอ ตกไปใช้ราคาปัจจุบันของคลังเฉพาะรายการเก่าที่ไม่ได้บันทึกไว้ คิดทีละครั้งแล้วบวกกัน
 */
function IssueLog({ issues, fallbackUnitPrice }: { issues: ProcIssueEvent[]; fallbackUnitPrice: number | null }) {
  if (issues.length === 0) return null;
  const priced = issues.map((ev) => ({ ev, price: ev.unitPrice ?? fallbackUnitPrice }));
  const total = priced.reduce((sum, { ev, price }) => (price != null ? sum + price * ev.quantity : sum), 0);
  const hasTotal = priced.some(({ price }) => price != null);
  return (
    <ul className="nxpd-hist" aria-label="ประวัติการจ่าย">
      {priced.map(({ ev }) => (
        <li key={ev.id}>
          <span>{formatDate(ev.txnDate)}</span>
          <span>จ่าย <b>{ev.quantity.toLocaleString()}</b></span>
          {/* ป้ายกลับด้านตามโหมดจ่าย: customer = คนของเราที่เอาไปส่ง · ที่เหลือ = คนที่รับของไปใช้ (ดู "Issue actor" ใน CONTEXT.md) */}
          {ev.actorName && <span>{ev.issueType === "customer" ? "ส่งมอบโดย" : "ผู้เบิก"} {ev.actorName}{ev.actorDepartment ? ` (${ev.actorDepartment})` : ""}</span>}
          {ev.approverName && <span>อนุมัติ {ev.approverName}</span>}
          {ev.performedByEmail && <span>บันทึกโดย {ev.performedByEmail}</span>}
        </li>
      ))}
      {hasTotal && <li><span>รวมที่จ่าย <b>{formatCurrency(total)}</b></span></li>}
    </ul>
  );
}
