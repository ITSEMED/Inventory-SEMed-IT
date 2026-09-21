"use client";

import { useConfirm } from "@/components/ui/use-confirm";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ThumbsDown, Trash2, Ban, Link2, Check, RotateCcw, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { PROC_CLOSED, PROC_INTERIM, outstandingSummary } from "@/lib/procurement";
import { sessionErrorToast } from "@/lib/session-error";
import { formatTrackToken } from "@/lib/track-token";
import { RequestItemsPanel, type PanelItem } from "@/app/(main)/procurement/request-items-panel";
import { IssueItemDialog, type IssueItem } from "@/app/(main)/procurement/issue-item-dialog";
import { RequestItemEditDialog, type EditableItem } from "@/app/(main)/procurement/request-item-edit-dialog";
import { MarkOrderedDialog } from "@/app/(main)/procurement/mark-ordered-dialog";
import {
  rejectRequest, setProcStatus, cancelRequest, deleteRequest,
  cancelRequestItem, markItemAwaitingStock, reopenProcRequest,
} from "@/lib/actions/procurement-requests";
import type { ProcRow } from "@/lib/queries/procurement-request-row";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };
type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

/**
 * เนื้อหาใบคำขอเบิก — ใช้ร่วมกันทั้งใน dialog (ProcurementInbox ส่ง onClose เพื่อปิด dialog เมื่อสำเร็จ)
 * และหน้าเต็ม /procurement/[requestNo] (ไม่ส่ง onClose — ไม่มี dialog ให้ปิด, router.refresh() ตามปกติ
 * ยกเว้นตอนลบซึ่งจะ router.push("/procurement") แทนเพราะ URL ปัจจุบันจะ 404 หลังลบสำเร็จ)
 * หัวข้อ/badge สถานะ-ความเร่งด่วนไม่ได้อยู่ในนี้ — แต่ละที่ที่เรียกใช้ render header ของตัวเอง
 * (dialog ใช้ DialogTitle, หน้าเต็มใช้ header band) เพราะหน้าตาต่างกัน
 */
export function ProcurementTicketBody({
  row, departments, sites, categories, stockPick, vendorNames = [], onClose, hideRequestInfo,
}: {
  row: ProcRow;
  departments: Dept[];
  sites: SiteOpt[];
  categories: Cat[];
  stockPick: StockPick[];
  vendorNames?: string[];
  onClose?: () => void;
  /** หน้าเต็มแสดง <RequestInfo> เองไว้ใต้เลข PR แล้ว — ตั้ง true เพื่อไม่ให้ซ้ำ */
  hideRequestInfo?: boolean;
}) {
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [issuing, setIssuing] = useState<IssueItem | null>(null);
  const [editing, setEditing] = useState<EditableItem | null>(null);
  const [markingOrdered, setMarkingOrdered] = useState(false);
  // หมายเหตุแนบไปกับการเปลี่ยนสถานะ — เขียนลง verifyNote/approveNote ตามสถานะที่กำลังจะเปลี่ยนไป
  // (setProcStatus เขียนเฉพาะฟิลด์ note ที่ตรงกับสถานะปลายทางเท่านั้น อีกฟิลด์ไม่ถูกแตะ)
  const [statusNote, setStatusNote] = useState("");

  const closed = PROC_CLOSED.includes(row.status);
  const stockById = useMemo(() => new Map(stockPick.map((s) => [s.id, s])), [stockPick]);
  const panelItems: PanelItem[] = row.items.map((i) => ({
    id: i.id, lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity, issuedQty: i.issuedQty,
    status: i.status, createdAssetLabel: i.createdAssetLabel,
    brand: i.stockItemBrand, model: i.stockItemModel, unitPrice: i.stockItemUnitPrice, unit: i.stockItemUnit,
    categoryLabel: i.categoryLabel, companyName: i.companyName, issues: i.issues,
  }));
  const outstanding = outstandingSummary(row.items);


  // NB: ต้อง try/catch — ถ้า server action reject (เช่น action-id ไม่ตรงหลัง deploy/รีสตาร์ท,
  // เน็ตหลุด) จะเด้ง error boundary โชว์ "ref: <digest>" แทน toast ที่อ่านรู้เรื่อง
  function run(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) {
          toast.success(msg);
          setRejectReason(""); setRejecting(false);
          router.refresh();
          onClose?.();
        } else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  // สั่งงานระดับรายการ (ตัดออก / รอของเข้า) — ไม่ปิด dialog/ไม่ออกจากหน้า แค่รีเฟรชข้อมูล
  function runItem(fn: () => Promise<{ success: boolean; error?: string }>, msg: string) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.success) { toast.success(msg); router.refresh(); }
        else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  // ยืนยันก่อนทำงานที่ย้อนกลับยาก (กันกดพลาด) — ใช้ <ConfirmDialog> ผ่าน useConfirm()
  // ห้ามใช้ window.confirm: ไม่เข้าธีม บล็อกเธรด และผู้ใช้ปิดถาวรได้ (DESIGN.md §11)
  async function confirmRun(message: string, fn: () => Promise<{ success: boolean; error?: string }>, msg: string, itemLevel = false) {
    if (!(await confirm({ title: message, description: "ยืนยันเพื่อดำเนินการต่อ" }))) return;
    (itemLevel ? runItem : run)(fn, msg);
  }

  // ลบคำขอต่างจากปุ่มอื่น — หลังลบสำเร็จ URL หน้าเต็ม /procurement/[requestNo] จะ 404 (soft delete)
  // ในโหมด dialog (มี onClose) รีเฟรช + ปิด dialog ได้ตามปกติ, ในโหมดหน้าเต็ม (ไม่มี onClose)
  // ต้อง push ออกจากหน้าไปที่ /procurement แทนการ refresh ในหน้าเดิม
  async function runDelete() {
    if (!(await confirm({ title: `ลบคำขอ ${row.requestNo}?`, description: "ย้ายไปถังขยะ กู้คืนได้ภายหลังจากหน้าตั้งค่า" }))) return;
    startTransition(async () => {
      try {
        const res = await deleteRequest(row.id);
        if (res.success) {
          toast.success("ลบคำขอแล้ว");
          if (onClose) { router.refresh(); onClose(); }
          else router.push("/procurement");
        } else toast.error(res.error ?? "เกิดข้อผิดพลาด");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <>
      <div className={cn("grid gap-4", onClose && "max-h-[68dvh] overflow-y-auto pr-1")}>
        {/* ในหน้าเต็ม ข้อมูลคำขอถูกยกไปไว้ใต้เลข PR แล้ว (ดู hideRequestInfo) — ที่นี่เหลือไว้สำหรับ dialog */}
        {!hideRequestInfo && <RequestInfo row={row} />}

        {!closed && (
          <Field label="อัปเดตสถานะ (ระหว่างดำเนินการ)">
            <Select value={["requested", "verified", "approved", "ordered"].includes(row.status) ? row.status : "requested"}
              onChange={(e) => {
                const next = e.target.value as "requested" | "verified" | "approved" | "ordered";
                const noteToSend = statusNote;
                setStatusNote(""); // เคลียร์ทันที กันพิมพ์ค้างแล้วหลุดไปติดสถานะถัดไปโดยไม่ตั้งใจ
                run(() => setProcStatus(row.id, next, noteToSend), "อัปเดตสถานะแล้ว");
              }}>
              {PROC_INTERIM.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
          </Field>
        )}
        {/* หมายเหตุประกอบการเปลี่ยนสถานะ (ไม่บังคับ) — เขียนลง verifyNote/approveNote ตามสถานะปลายทาง
            กรอกไว้ก่อนแล้วค่อยเปลี่ยน dropdown ด้านบน */}
        {!closed && (
          <Field label="หมายเหตุ (ไม่บังคับ — แนบไปกับการเปลี่ยนสถานะครั้งถัดไป)">
            <Input value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="เช่น เหตุผลที่อนุมัติ/ผลตรวจของชำรุด…" />
          </Field>
        )}

        {/* บันทึกเลข PO — ต่างจาก dropdown ด้านบนตรงที่เก็บเลข PO/ผู้ขาย/วันที่สั่งไปด้วย
            (เลือก "รอสั่งของ" จาก dropdown เฉยๆ ไม่มีที่เก็บเลข PO) แสดงเฉพาะตอนตรวจของชำรุด/อนุมัติแล้ว
            ยังไม่ได้บันทึก PO (มี PO แล้วไปแก้ที่นี่ซ้ำได้เหมือนกัน เผื่อเลขผิด) */}
        {!closed && (row.status === "verified" || row.status === "approved") && (
          <Button variant="outline" size="sm" className="w-fit gap-1.5" onClick={() => setMarkingOrdered(true)}>
            <PackageCheck className="h-3.5 w-3.5" /> บันทึกเลข PO (สั่งซื้อแล้ว)
          </Button>
        )}

        <div>
          <p className="mb-1.5 flex flex-wrap items-center gap-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            รายการ ({row.items.length})
            {/* สรุปของค้างซ้ำที่หัวข้อ — คนที่เลื่อนมาจากข้างบนต้องรู้ทันทีว่ายังมีงานเหลือ ไม่ต้องอ่านทีละการ์ด */}
            {!closed && outstanding.qty > 0 && (
              <span className="rounded-full border border-warm/35 bg-warm/10 px-2 py-0.5 font-semibold normal-case tracking-normal text-warm">
                ค้างจ่าย {outstanding.qty} ชิ้น
                {outstanding.awaitingStock > 0 && ` · รอของ ${outstanding.awaitingStock}`}
              </span>
            )}
          </p>
          <RequestItemsPanel items={panelItems} requestClosed={closed}
            onIssue={(it) => {
              const full = row.items.find((x) => x.id === it.id);
              if (full) setIssuing({
                id: full.id, lineNo: full.lineNo, itemDescription: full.itemDescription,
                quantity: full.quantity, issuedQty: full.issuedQty,
                stockItemId: full.stockItemId, categoryId: full.categoryId, categoryCode: full.categoryCode,
                requestKind: full.requestKind, oldAssetId: full.oldAssetId, oldAssetLabel: full.oldAssetLabel,
              });
            }}
            onAwaitStock={(it) => runItem(() => markItemAwaitingStock(it.id), "ตั้งเป็นรอของเข้าแล้ว")}
            onCancelItem={(it) => confirmRun(`ตัดรายการ #${it.lineNo} (${it.itemDescription}) ออกจากคำขอ?`, () => cancelRequestItem(it.id), "ตัดรายการออกแล้ว", true)}
            onEdit={(it) => {
              const full = row.items.find((x) => x.id === it.id);
              if (full) setEditing({
                id: full.id, lineNo: full.lineNo, itemDescription: full.itemDescription, quantity: full.quantity,
                stockItemId: full.stockItemId, categoryId: full.categoryId,
                requestKind: full.requestKind, oldAssetId: full.oldAssetId, oldAssetLabel: full.oldAssetLabel,
              });
            }} />
        </div>
      </div>

      <DialogFooter className="flex-wrap gap-2">
        {!closed && !rejecting && (
          <Button variant="outline" size="sm" className="gap-1 border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setRejecting(true)}><ThumbsDown className="h-3.5 w-3.5" /> ตีกลับ</Button>
        )}
        {!closed && rejecting && (
          <div className="flex flex-1 flex-col gap-1">
            <div className="flex items-center gap-2">
              <Input
                value={rejectReason}
                onChange={(e) => { setRejectReason(e.target.value); if (rejectError) setRejectError(""); }}
                placeholder="เหตุผลที่ตีกลับ"
                className="flex-1"
                aria-invalid={rejectError ? true : undefined}
              />
              <Button variant="primary" size="sm" loading={pending}
                onClick={() => {
                  if (!rejectReason.trim()) { setRejectError("กรุณาระบุเหตุผลที่ตีกลับ"); return; }
                  run(() => rejectRequest(row.id, rejectReason), "ตีกลับคำขอแล้ว");
                }}>ยืนยันตีกลับ</Button>
              <Button variant="ghost" size="sm" onClick={() => { setRejecting(false); setRejectReason(""); setRejectError(""); }}>ยกเลิก</Button>
            </div>
            {rejectError && <p role="alert" className="text-xs text-destructive">{rejectError}</p>}
          </div>
        )}
        {!closed && !rejecting && (
          <Button variant="ghost" size="sm" className="gap-1" onClick={() => confirmRun(`ยกเลิกคำขอ ${row.requestNo}? รายการที่ยังไม่จ่ายจะถูกปิดทั้งหมด`, () => cancelRequest(row.id), "ยกเลิกคำขอแล้ว")}><Ban className="h-3.5 w-3.5" /> ยกเลิกคำขอ</Button>
        )}
        {closed && (row.status === "rejected" || row.status === "cancelled") && (
          <Button variant="outline" size="sm" className="gap-1" onClick={() => confirmRun(`เปิดเคส ${row.requestNo} ใหม่? สถานะจะกลับไป "รอดำเนินการ"`, () => reopenProcRequest(row.id), "เปิดเคสใหม่แล้ว")}><RotateCcw className="h-3.5 w-3.5" /> เปิดเคสใหม่</Button>
        )}
        {closed && (
          <Button variant="ghost" size="sm" className="gap-1 text-destructive" onClick={runDelete}><Trash2 className="h-3.5 w-3.5" /> ลบ</Button>
        )}
        {onClose && !rejecting && <Button variant="ghost" size="sm" onClick={onClose}>ปิด</Button>}
      </DialogFooter>

      {issuing && (
        <IssueItemDialog item={issuing}
          stock={issuing.stockItemId != null ? (() => { const s = stockById.get(issuing.stockItemId!); return s ? { canConvertToAsset: s.canConvertToAsset, onHand: s.onHand ?? 0 } : null; })() : null}
          departments={departments} sites={sites} categories={categories.map((c) => ({ code: c.code, nameTh: c.nameTh }))} vendorNames={vendorNames}
          onClose={() => setIssuing(null)}
          onDone={() => { setIssuing(null); router.refresh(); }} />
      )}

      {editing && (
        <RequestItemEditDialog item={editing} stockPick={stockPick} categories={categories}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); router.refresh(); }} />
      )}

      {markingOrdered && (
        <MarkOrderedDialog requestId={row.id} requestNo={row.requestNo} vendorNames={vendorNames}
          onClose={() => setMarkingOrdered(false)}
          onDone={() => { setMarkingOrdered(false); router.refresh(); }} />
      )}
      {dialog}
    </>
  );
}

/**
 * กล่อง "ข้อมูลคำขอ" — ใครขอ ขออะไร ต้องการเมื่อไหร่
 * export ออกมาเพราะหน้าเต็มต้องวางไว้ใต้เลข PR (ก่อน tracker) ตามที่ผู้ใช้ขอ:
 * เปิดใบมาต้องรู้ทันทีว่าใครขออะไร แล้วค่อยดูว่าเรื่องเดินไปถึงไหน
 */
export function RequestInfo({ row }: { row: ProcRow }) {
  // จัดการ state คัดลอกลิงก์เอง เพื่อให้หน้าเต็ม (server component) วางลงไปได้เลยโดยไม่ต้องมี wrapper
  const [linkCopied, setLinkCopied] = useState(false);
  const onCopy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/track-request/${token}`);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1500);
    } catch { /* ignore */ }
  };
  return (
    <div>
      <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">ข้อมูลคำขอ</p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border bg-muted/20 p-3 text-xs md:grid-cols-3">
        <Detail label="ผู้ขอ / แผนก" value={`${row.reporterName}${row.departmentName ? ` · ${row.departmentName}` : ""}`} />
        <Detail label="ต้องการภายใน" value={fmtDate(row.neededByDate)} />
        <Detail label="ยื่นเมื่อ" value={fmtDate(row.createdAt)} />
        <Detail label="ที่มา" value={row.source === "public" ? "ฟอร์มออนไลน์ (พนักงาน)" : "IT คีย์เอง"} />
        {row.trackToken ? (
          <div className="space-y-0.5">
            <span className="block text-2xs text-muted-foreground">รหัสติดตาม</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-foreground">{formatTrackToken(row.trackToken)}</span>
              <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => onCopy(row.trackToken!)}>
                {linkCopied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Link2 className="h-3.5 w-3.5" />}
                {linkCopied ? "คัดลอกแล้ว" : "คัดลอกลิงก์ติดตาม"}
              </Button>
            </div>
          </div>
        ) : (
          <Detail label="รหัสติดตาม" value="—" mono />
        )}
        {row.reason && <Detail label="เหตุผล/รายละเอียด" value={row.reason} span />}
      </div>
    </div>
  );
}

function Detail({ label, value, mono, amber, span }: { label: string; value: string; mono?: boolean; amber?: boolean; span?: boolean }) {
  return (
    <div className={cn("space-y-0.5", span && "col-span-2 md:col-span-3")}>
      <span className="block text-2xs text-muted-foreground">{label}</span>
      <span className={cn("block break-words text-sm text-foreground", mono && "font-mono text-xs", amber && "text-warm")}>{value}</span>
    </div>
  );
}
