"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, X, ShieldCheck, Trash2, Layers, ShoppingCart } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn, formatDateTime, formatDate, formatCurrency } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { searchStockItems } from "@/lib/actions/lookups";
import { issueStock, deleteStockTransaction } from "@/lib/actions/stock";
import { BuyPartDialog } from "./buy-part-dialog";
import "@/styles/nx-theme.css";
import "./nx-repair-parts.css";

type StockOption = { id: number; name: string; sku: string | null; onHand: number; unit: string; unitPrice: number | null; warrantyEnd: string | null };
export type PendingPart = { stockItemId: number; name: string; unit: string; quantity: number; note: string | null; warrantyEnd: string | null; unitPrice: number | null };
export type IssuedPart = { id: number; stockItemName: string; quantity: number; unit: string; note: string | null; createdAt: string; warrantyEnd: string | null; unitPrice: number | null };

/**
 * เลือกอะไหล่ — เปิดมาเห็นรายการหมวด "อะไหล่" (16) ทันทีไม่ต้องพิมพ์ก่อน (กันเบิกผิดของ ดู
 * searchStockItems) พิมพ์กรองต่อได้ในหมวดเดิม ถ้าหาไม่เจอมีปุ่ม "ค้นหาทุกหมวด" แยกให้กดเอง —
 * ไม่ขยายอัตโนมัติเงียบๆ เพราะจะทำให้เผลอเบิกของนอกหมวดโดยไม่รู้ตัว
 */
function PartPicker({ onPick }: { onPick: (item: StockOption) => void }) {
  const [listOpen, setListOpen] = useState(false);
  const [q, setQ] = useState("");
  const [allCategories, setAllCategories] = useState(false);
  const [results, setResults] = useState<StockOption[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  function runSearch(text: string, wide: boolean) {
    setSearching(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { setResults(await searchStockItems(text, { allCategories: wide })); } catch { /* */ }
      setSearching(false);
    }, 250);
  }

  // เปิดรายการ → โหลดทันที (ไม่ต้องรอพิมพ์) · เรียกจาก handler โดยตรง ไม่ผ่าน effect
  function openList() {
    if (listOpen) return;
    setListOpen(true);
    runSearch(q, allCategories);
  }

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setListOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={wrapRef} className="nxvt-pp-pick" onKeyDown={(e) => { if (e.key === "Escape") setListOpen(false); }}>
      <Search aria-hidden="true" />
      <input
        type="text" value={q} onFocus={openList} onClick={openList}
        onChange={(e) => { setQ(e.target.value); setListOpen(true); runSearch(e.target.value, allCategories); }}
        placeholder={allCategories ? "ค้นหาอะไหล่ทุกหมวด: ชื่อ หรือรหัส" : "เลือกจากหมวดอะไหล่ หรือพิมพ์ค้นหา"}
        aria-label="เลือกอะไหล่"
      />
      {listOpen && (
        <div className="nxvt-pp-list" aria-label="ผลการค้นหาอะไหล่">
          {searching && <p className="nxvt-pp-msg">กำลังโหลด…</p>}
          {!searching && results.length === 0 && <p className="nxvt-pp-msg">{allCategories ? "ไม่พบอะไหล่ที่ตรงกับคำค้น" : "ไม่พบในหมวดอะไหล่"}</p>}
          {results.map((r) => (
            <button key={r.id} type="button" className="nxvt-pp-opt" onClick={() => { onPick(r); setQ(""); setListOpen(false); }}>
              <span className="nm" title={r.name}>{r.name}{r.sku && <small translate="no">{r.sku}</small>}</span>
              <span className="pr">{formatCurrency(r.unitPrice)}</span>
              <span className={cn("st", r.onHand <= 1 && "low")}>คงเหลือ {r.onHand} {r.unit}</span>
            </button>
          ))}
          {!allCategories && (
            <button type="button" className="nxvt-pp-wide" onClick={() => { setAllCategories(true); runSearch(q, true); }}>
              <Layers aria-hidden="true" />หาไม่เจอในหมวดอะไหล่? ค้นหาทุกหมวด
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * เบิกอะไหล่เข้าใบซ่อม (ธีม nx — แบบที่อนุมัติ: docs/mockups/repair-parts-subnav-nx.html) — 2 โหมด
 * - "ticket": เบิกตรงเข้าใบซ่อมที่เปิดอยู่แล้ว (เรียก issueStock ทันที)
 * - "pending": ยังไม่มีใบซ่อม (อยู่ในไดอะล็อกเปิดใบซ่อมจากคำร้อง) — สะสมรายการไว้ก่อน ส่งให้ parent ตอนกด "เปิดใบซ่อม"
 *
 * ปุ่ม "ซื้อมาใช้กับใบนี้" (อะไหล่สั่งเฉพาะงาน) มีเฉพาะโหมด "ticket" เพราะต้องมีใบซ่อมจริงให้ผูกก่อน
 * รากใส่ class nxs + ฟอนต์ของธีม เพราะโหมด "pending" อยู่ในไดอะล็อก (portal) ที่ไม่มี token ของธีม — ดูหัวไฟล์ nx-repair-parts.css
 */
export function RepairPartsCard(
  props:
    | { mode: "ticket"; ticketId: number; ticketNo: string; issued: IssuedPart[] }
    | { mode: "pending"; pending: PendingPart[]; onPendingChange: (parts: PendingPart[]) => void }
) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [busy, start] = useTransition();
  const [staged, setStaged] = useState<StockOption | null>(null);
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [warrantyEnd, setWarrantyEnd] = useState("");

  // เติมวันหมดประกันล่าสุดที่รับเข้าให้อัตโนมัติ (ยังแก้ไขในช่องได้ตามปกติ) แทนบังคับพิมพ์มือใหม่ทุกครั้ง
  function pick(item: StockOption) { setStaged(item); setQty("1"); setNote(""); setWarrantyEnd(item.warrantyEnd ?? ""); }
  function cancelStaged() { setStaged(null); setQty("1"); setNote(""); setWarrantyEnd(""); }
  const stagedQty = Math.max(1, parseInt(qty, 10) || 1);

  function confirmStaged() {
    if (!staged) return;
    if (props.mode === "ticket") {
      start(async () => {
        const r = await issueStock({ stockItemId: staged.id, quantity: stagedQty, note: note || null, repairTicketId: props.ticketId, partWarrantyEnd: warrantyEnd || null });
        if (!r.ok) { toast.error(r.error ?? "เบิกอะไหล่ไม่สำเร็จ"); return; }
        toast.success("เบิกอะไหล่แล้ว");
        cancelStaged();
        router.refresh();
      });
    } else {
      props.onPendingChange([...props.pending, { stockItemId: staged.id, name: staged.name, unit: staged.unit, quantity: stagedQty, note: note || null, warrantyEnd: warrantyEnd || null, unitPrice: staged.unitPrice }]);
      cancelStaged();
    }
  }

  const partsTotal = props.mode === "ticket"
    ? props.issued.reduce((sum, p) => sum + (p.unitPrice ?? 0) * p.quantity, 0)
    : props.pending.reduce((sum, p) => sum + (p.unitPrice ?? 0) * p.quantity, 0);
  const count = props.mode === "ticket" ? props.issued.length : props.pending.length;

  function removePending(idx: number) {
    if (props.mode !== "pending") return;
    props.onPendingChange(props.pending.filter((_, i) => i !== idx));
  }

  async function cancelIssued(p: IssuedPart) {
    const ok = await confirm({
      title: "ยกเลิกรายการเบิกนี้?",
      description: `จะเอารายการเบิก "${p.stockItemName}" ${p.quantity} ${p.unit} ออกจากใบซ่อม และคืนยอด ${p.quantity} ${p.unit} กลับเข้าสต็อก`,
      confirmLabel: "ยกเลิกรายการ",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteStockTransaction(p.id);
      if (!r.ok) { toast.error(r.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success("ยกเลิกรายการเบิกแล้ว — คืนยอดเข้าสต็อกเรียบร้อย");
      router.refresh();
    });
  }

  // แถวของรายการ (เบิกแล้ว / รอเบิก) — ฟังก์ชันธรรมดา ไม่ใช่ component (ประกาศ component ในตัว render จะ remount ทุกครั้ง)
  const row = (key: string | number, p: { name: string; quantity: number; unit: string; unitPrice: number | null; note: string | null; warrantyEnd: string | null; when?: string }, remove: { label: string; title?: string; icon: "trash" | "x"; run: () => void }) => (
    <li key={key} className="nxvt-pp-row">
      <div>
        <span className="k">อะไหล่</span>
        <span className="v b">{p.name}</span>
        {(p.when || p.note) && <small>{[p.when ? `เบิกเมื่อ ${p.when}` : null, p.note].filter(Boolean).join(" · ")}</small>}
        {p.warrantyEnd && <small className="w"><ShieldCheck aria-hidden="true" />รับประกันถึง {formatDate(p.warrantyEnd)}</small>}
      </div>
      <div><span className="k">จำนวน</span><span className="v">{p.quantity} {p.unit}</span></div>
      <div className="r"><span className="k">ราคาต่อหน่วย</span><span className="v">{formatCurrency(p.unitPrice)}</span></div>
      <div className="r"><span className="k">รวม</span><span className="v b">{formatCurrency((p.unitPrice ?? 0) * p.quantity)}</span></div>
      <div className="del">
        <button type="button" className="nxvt-pp-del" aria-label={remove.label} title={remove.title} disabled={busy} onClick={remove.run}>
          {remove.icon === "trash" ? <Trash2 aria-hidden="true" /> : <X aria-hidden="true" />}
        </button>
      </div>
    </li>
  );

  return (
    <div className={cn("nxvt-pp nxs", nxFontVars)}>
      <div className={cn("nxvt-pp-find", props.mode !== "ticket" && "solo")}>
        <PartPicker onPick={pick} />
        {props.mode === "ticket" && (
          <BuyPartDialog ticketId={props.ticketId} ticketNo={props.ticketNo}
            renderTrigger={(openDialog) => <button type="button" className="nxvt-pp-btn" onClick={openDialog}><ShoppingCart aria-hidden="true" />ซื้อมาใช้กับใบนี้</button>} />
        )}
      </div>
      {!staged && (
        <p className="nxvt-pp-hint">
          {props.mode === "ticket"
            ? "เลือกอะไหล่จากคลัง หรือกด \"ซื้อมาใช้กับใบนี้\" เมื่อเป็นของที่เพิ่งสั่งซื้อมาเฉพาะงานนี้"
            : "เลือกอะไหล่แล้วจะถูกเบิกให้อัตโนมัติตอนกด \"เปิดใบซ่อม\" ด้านล่าง"}
        </p>
      )}

      {staged && (
        <div className="nxvt-pp-stage">
          <header>
            <b>{staged.name}<small>คงเหลือในคลัง {staged.onHand} {staged.unit} · {formatCurrency(staged.unitPrice)} ต่อ{staged.unit}</small></b>
            <button type="button" className="nxvt-pp-x" aria-label="ยกเลิกรายการที่เลือก" onClick={cancelStaged}><X aria-hidden="true" /></button>
          </header>
          <div className="nxvt-pp-fields">
            <label>จำนวน
              <span><input type="number" min={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} aria-label="จำนวน" /><em>{staged.unit}</em></span>
            </label>
            <label>หมายเหตุ (ไม่บังคับ)
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <label>วันหมดประกันอะไหล่ (ไม่บังคับ)
              <DatePicker aria-label="วันหมดประกันอะไหล่ (ไม่บังคับ)" value={warrantyEnd} onChange={(nv: string) => setWarrantyEnd(nv)} quick="future" />
            </label>
          </div>
          <div className="nxvt-pp-go">
            <p>รวม<b>{formatCurrency((staged.unitPrice ?? 0) * stagedQty)}</b></p>
            <button type="button" className="nxvt-pp-pri" disabled={busy} onClick={confirmStaged}>
              <Plus aria-hidden="true" />{props.mode === "ticket" ? (busy ? "กำลังเบิก…" : "เบิกอะไหล่") : "เพิ่มในรายการ"}
            </button>
          </div>
        </div>
      )}

      {count === 0 ? (
        props.mode === "ticket" && <p className="nxvt-pp-empty">ยังไม่มีการเบิกอะไหล่ในใบนี้</p>
      ) : (
        <>
          <ul className="nxvt-pp-rows">
            {props.mode === "ticket"
              ? props.issued.map((p) => row(p.id, { name: p.stockItemName, quantity: p.quantity, unit: p.unit, unitPrice: p.unitPrice, note: p.note, warrantyEnd: p.warrantyEnd, when: formatDateTime(p.createdAt) },
                  { label: `ยกเลิกรายการเบิก ${p.stockItemName}`, title: "ยกเลิกรายการเบิก (คืนยอดเข้าสต็อก)", icon: "trash", run: () => cancelIssued(p) }))
              : props.pending.map((p, i) => row(i, p, { label: `เอา ${p.name} ออกจากรายการ`, icon: "x", run: () => removePending(i) }))}
          </ul>
          <p className="nxvt-pp-total">รวมค่าอะไหล่ทั้งหมด<b>{formatCurrency(partsTotal)}</b></p>
        </>
      )}
      {confirmDialog}
    </div>
  );
}
