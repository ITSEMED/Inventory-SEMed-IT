"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { Fragment, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, FileText, Plus, Trophy } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { deletePriceComparison, deletePriceQuote, unselectPriceWinner } from "@/lib/actions/price-compare";
import {
  MAX_QUOTES, VAT_MODE_LABEL, formatMoney2, formatQty, formatScore, type QuoteResult, type Weights,
} from "@/lib/price-compare/price-compare.pure";
import { CRITERIA, byRank, cheapestNet, scoreParts, sheetStep, type VendorSuggestion } from "@/lib/price-compare/price-compare-view.pure";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";
import { formatDate, formatDateTime } from "@/lib/utils";
import { CopySheetDialog } from "./copy-sheet-dialog";
import { ItemsDialog } from "./items-dialog";
import { Pop, dateOfKey } from "./nx-pc-bits";
import { QuoteFormDialog } from "./quote-form-dialog";
import { SelectWinnerDialog } from "./select-winner-dialog";
import { SheetFormDialog } from "./sheet-form-dialog";
import { WeightsDialog } from "./weights-dialog";
import "@/styles/nx-theme.css";
import "./nx-price-compare.css";

/**
 * หน้าใบเปรียบเทียบราคา แบบ A "โต๊ะเทียบราคา" (docs/mockups/price-compare-nx-minimal.html)
 * รางขั้นตอน 4 ขั้น → การ์ดร้านเรียงตามอันดับ (ยอดสุทธิ ส่วนต่างจากร้านถูกสุด แถบคะแนนแยกตามเกณฑ์) → ตารางเทียบ
 * กล่องหน้าแคบกว่า 760px ซ่อนตาราง แล้วเปิดดูราคารายรายการในการ์ดของร้านแทน (ค่าเดียวกับ @container ใน nx-price-compare.css)
 * ล็อกเมื่อเลือกผู้ชนะแล้ว (selectedQuoteId): ซ่อนปุ่มแก้ทั้งหมด · server ตรวจล็อกซ้ำทุก action เสมอ
 * ตัวเลขทุกตัวมาจาก data.result (computeComparison ตัวเดียวกับใบพิมพ์) ไฟล์นี้ไม่คำนวณเงินหรือคะแนนเอง
 */

type Dlg =
  | { k: "header" } | { k: "items" } | { k: "weights" } | { k: "winner" } | { k: "copy" }
  /** quoteId = null → เพิ่มใหม่ · uploadRetry → เพิ่งสร้างแต่แนบไฟล์ไม่ครบ เปิดต่อเป็นโหมดแก้ไข (รอให้ข้อมูลใหม่มาถึงก่อนจึงแสดง) */
  | { k: "quote"; quoteId: number | null; uploadRetry?: boolean }
  | null;

/** ความเข้มของแถบคะแนนต่อเกณฑ์ — ใช้คู่กับคำอธิบายสัญลักษณ์เหนือการ์ด และตัวเลขในตารางเทียบ (ไม่สื่อด้วยสีอย่างเดียว) */
const SHADE: Record<keyof Weights, number> = { price: 0.95, delivery: 0.6, warranty: 0.36, quality: 0.18 };
const shade = (key: keyof Weights) => ({ "--o": SHADE[key] }) as CSSProperties;
const nil = (text = "—") => <span className="nil">{text}</span>;

function QuoteTags({ q, r, selected }: { q: PcQuote; r: QuoteResult | undefined; selected: boolean }) {
  return (
    <>
      {selected && <span className="nxpc-tag inv">เลือกแล้ว</span>}
      {r?.invalidReason && <span className="nxpc-tag crit" title={r.invalidReason}>ยอดไม่ถูกต้อง</span>}
      {r && r.missingCount > 0 && <span className="nxpc-tag warn">ยังกรอกไม่ครบ {r.missingCount} รายการ</span>}
      {r && r.missingCount === 0 && r.notOfferedCount > 0 && <span className="nxpc-tag warn">ไม่เสนอ {r.notOfferedCount} รายการ</span>}
      {r?.soleQuote && <span className="nxpc-tag">ผู้เสนอราคารายเดียว</span>}
      {q.blacklisted && <span className="nxpc-tag crit">บัญชีดำ</span>}
      {q.expired && <span className="nxpc-tag warn">ยืนราคาหมดอายุ</span>}
    </>
  );
}

function FileLinks({ q }: { q: PcQuote }) {
  return <>{q.attachments.map((a) => <ImagePopupLink key={a.id} href={a.url} images={viewerImages(q.attachments)}>{a.fileName ?? "ไฟล์แนบ"}</ImagePopupLink>)}</>;
}

export function NxPriceCompareSheet({ data, suggestions, defaultWeights, isAdmin }: {
  data: PriceComparisonDetail;
  suggestions: VendorSuggestion[];
  defaultWeights: Weights;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [pending, start] = useTransition();
  const { items, quotes, result, weights, locked } = data;
  const close = () => setDlg(null);

  const qOf = (id: number) => quotes.find((q) => q.id === id);
  const rOf = (id: number) => result.quotes.find((r) => r.quoteId === id);
  const selected = data.selectedQuoteId != null ? qOf(data.selectedQuoteId) : undefined;
  const selectedResult = data.selectedQuoteId != null ? rOf(data.selectedQuoteId) : undefined;
  const cheapest = cheapestNet(result);
  const step = sheetStep({ itemCount: items.length, rankedCount: result.rankedCount, locked });
  const printHref = `/tools/price-compare/${data.compareNo}/print`;

  const lockedMsg = (what: string) => toast.info(`ใบถูกล็อก ยกเลิกการเลือกผู้ชนะก่อนจึง${what}ได้`);
  const editItems = () => (locked ? lockedMsg("แก้รายการ") : setDlg({ k: "items" }));
  function addQuote() {
    if (locked) return void lockedMsg("เพิ่มใบเสนอราคา");
    if (items.length === 0) return void toast.info("เพิ่มรายการที่จะซื้อก่อน จึงเพิ่มใบเสนอราคาได้");
    if (quotes.length >= MAX_QUOTES) return void toast.info(`เพิ่มใบเสนอราคาได้ไม่เกิน ${MAX_QUOTES} ร้านต่อใบ`);
    setDlg({ k: "quote", quoteId: null });
  }
  const pickWinner = () => (quotes.length ? setDlg({ k: "winner" }) : toast.info("ยังไม่มีใบเสนอราคาให้เลือก"));

  async function removeQuote(q: PcQuote) {
    const ok = await confirm({
      title: "ลบใบเสนอราคานี้?",
      description: `ใบเสนอราคาของ "${q.vendorName}" รวมราคาและไฟล์แนบจะถูกลบถาวร กู้คืนไม่ได้`,
      confirmLabel: "ลบใบเสนอราคา", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deletePriceQuote(q.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ลบใบเสนอราคาแล้ว");
      router.refresh();
    });
  }

  async function unselect() {
    const ok = await confirm({
      title: "ยกเลิกการเลือกผู้ชนะ?",
      description: "ใบจะปลดล็อกให้แก้ราคา น้ำหนัก และไฟล์แนบได้อีกครั้ง คะแนนที่บันทึกไว้ตอนเลือกจะถูกล้าง ต้องเลือกผู้ชนะใหม่ก่อนพิมพ์ฉบับสรุป",
      confirmLabel: "ยกเลิกการเลือก", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await unselectPriceWinner(data.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ยกเลิกการเลือกแล้ว ใบปลดล็อก");
      router.refresh();
    });
  }

  async function removeSheet() {
    const ok = await confirm({
      title: "ลบใบเปรียบเทียบราคานี้?",
      description: `"${data.title}" (${data.compareNo}) จะถูกย้ายไปถังขยะ กู้คืนได้จากหน้าถังขยะ`,
      confirmLabel: "ลบใบ", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deletePriceComparison(data.id);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("ลบใบแล้ว");
      router.push("/tools/price-compare");
    });
  }

  async function exportXlsx() {
    const [{ downloadXlsxAoaStyled }, { buildPriceCompareXlsx }] = await Promise.all([import("@/lib/export/xlsx-styled"), import("@/lib/export/price-compare-xlsx")]);
    await downloadXlsxAoaStyled(`price-compare-${data.compareNo}`, [buildPriceCompareXlsx(data, dateOfKey)]);
  }

  // ── รางขั้นตอน ──
  const rail: { label: string; sub: string; run: () => void }[] = [
    { label: "รายการที่จะซื้อ", sub: items.length ? `${items.length} รายการ` : "ยังไม่มีรายการ", run: editItems },
    { label: "ใบเสนอราคา", sub: quotes.length ? `${quotes.length} ร้าน · ครบ ${result.rankedCount}` : "ยังไม่มีร้าน", run: addQuote },
    {
      label: "เลือกผู้ชนะ", run: locked ? unselect : pickWinner,
      sub: locked ? selected?.vendorName ?? "เลือกแล้ว" : result.rankedCount ? "ระบบจัดอันดับแล้ว รอเลือก" : "รอใบเสนอราคา",
    },
    { label: "พิมพ์แนบผู้บริหาร", sub: locked ? "ฉบับสรุป" : "ตอนนี้เป็นฉบับร่าง", run: () => router.push(printHref) },
  ];

  // ── การ์ดของร้าน ──
  function shopCard(r: QuoteResult) {
    const q = qOf(r.quoteId);
    if (!q) return null;
    const isSelected = q.id === data.selectedQuoteId;
    const diff = cheapest != null && r.rankable ? r.money.net - cheapest : null;
    return (
      <article key={q.id} className={`nxpc-box nxpc-rk${r.rank === 1 ? " first" : ""}${isSelected ? " sel" : ""}${r.rankable ? "" : " out"}`}>
        <div className="top">
          <span className="rank">{r.rank != null ? `อันดับ ${r.rank}` : "ไม่จัดอันดับ"}</span>
          <QuoteTags q={q} r={r} selected={isSelected} />
        </div>
        <h3 title={q.vendorName}>{q.vendorName}</h3>
        {r.rankable ? (
          <div>
            <div className="net">฿{formatMoney2(r.money.net)}<small>รวม VAT</small></div>
            <div className="dif">
              {diff == null || cheapest == null ? "" : diff > 0 ? `แพงกว่าร้านถูกสุด ฿${formatMoney2(diff)} (${((diff / cheapest) * 100).toFixed(1)}%)` : "ยอดสุทธิถูกสุด"}
              {r.money.overridden ? " · ยอดตามใบเสนอราคา" : ""}
            </div>
            {r.scores && r.total != null && (
              <div className="nxpc-sc">
                <div className="bar" role="img" aria-label={`คะแนนรวม ${formatScore(r.total)} จาก 100`}>
                  {scoreParts(r.scores, weights).map((p) => <i key={p.key} style={{ ...shade(p.key), width: `${p.points}%` }} title={`${p.label} ${formatScore(p.points)}`} />)}
                </div>
                <div className="t">
                  <b>{formatScore(r.total)} คะแนน</b>
                  <span>ส่ง {q.deliveryDays ?? "-"} วัน · ประกัน {q.warrantyMonths ?? "-"} เดือน</span>
                </div>
              </div>
            )}
            {r.flags.map((f) => <div key={f} className="dif">{f}</div>)}
          </div>
        ) : (
          <div className="why">
            {r.invalidReason ?? `${[r.missingCount > 0 ? `ยังกรอกราคาไม่ครบ ${r.missingCount} รายการ` : "", r.notOfferedCount > 0 ? `ร้านไม่เสนอ ${r.notOfferedCount} รายการ` : ""].filter(Boolean).join(" และ")} จึงไม่รวมยอดและไม่นำไปเทียบ`}
          </div>
        )}

        {/* จอแคบไม่มีตารางเทียบ — ราคารายรายการและเงื่อนไขของร้านอยู่ในนี้ */}
        <details>
          <summary>ราคาแต่ละรายการและเงื่อนไข</summary>
          <dl>
            {items.map((it, i) => {
              const l = r.lines.find((x) => x.itemId === it.id);
              const model = q.lines.find((x) => x.itemId === it.id)?.offeredModel;
              return (
                <LineRow key={it.id} label={<>{i + 1}. {it.description}<small>{formatQty(it.quantity)} {it.unit ?? ""}{model ? ` · ${model}` : ""}</small></>}
                  warn={!l || l.state === "missing"}>
                  {l?.state === "priced" ? <>{formatMoney2(l.unitPrice)}{l.cheapest && <small className="b">ถูกสุด</small>}</> : l?.state === "notOffered" ? "ไม่เสนอ" : "ยังไม่กรอก"}
                </LineRow>
              );
            })}
            <dt className="g">เงื่อนไข</dt>
            <LineRow label="ระยะส่งมอบ">{q.deliveryDays != null ? `${q.deliveryDays} วัน` : "ไม่ระบุ"}</LineRow>
            <LineRow label="รับประกัน">{q.warrantyMonths != null ? `${q.warrantyMonths} เดือน` : "ไม่ระบุ"}</LineRow>
            <LineRow label="ชำระเงิน">{q.paymentTerms ?? "ไม่ระบุ"}</LineRow>
            <LineRow label="VAT">{VAT_MODE_LABEL[q.vatMode]}</LineRow>
            <LineRow label="เลขที่ / วันที่">{[q.quoteNo, q.quoteDateKey ? dateOfKey(q.quoteDateKey) : null].filter(Boolean).join(" · ") || "ไม่ระบุ"}</LineRow>
            <LineRow label="ยืนราคาถึง">{q.validUntilKey ? `${dateOfKey(q.validUntilKey)}${q.expired ? " (หมดอายุ)" : ""}` : "ไม่ระบุ"}</LineRow>
            {q.attachments.length > 0 && <LineRow label="ไฟล์ใบเสนอราคา"><FileLinks q={q} /></LineRow>}
          </dl>
        </details>

        <div className="ft">
          {q.attachments.length ? <span className="nxpc-tag">ไฟล์แนบ {q.attachments.length}</span> : <span className="nofile">ยังไม่แนบไฟล์</span>}
          {!locked && (
            <>
              <button type="button" className="nxpc-btn sm x" onClick={() => setDlg({ k: "quote", quoteId: q.id })}>แก้ไข</button>
              <button type="button" className="nxpc-btn sm danger" disabled={pending} aria-label={`ลบใบเสนอราคา ${q.vendorName}`} onClick={() => removeQuote(q)}>ลบ</button>
            </>
          )}
        </div>
      </article>
    );
  }

  // ── ตารางเทียบ ──
  const selCls = (id: number, extra = "") => [extra, id === data.selectedQuoteId ? "sel" : ""].filter(Boolean).join(" ") || undefined;
  const row = (label: ReactNode, cell: (q: PcQuote, r: QuoteResult | undefined) => ReactNode, cls?: string) => (
    <tr className={cls}>
      <th scope="row"><b>{label}</b></th>
      {quotes.map((q) => <td key={q.id} className={selCls(q.id)}>{cell(q, rOf(q.id)) ?? nil("ไม่ระบุ")}</td>)}
    </tr>
  );
  const group = (label: string) => (
    <tr className="g"><th colSpan={quotes.length + 1} scope="rowgroup"><span>{label}</span></th></tr>
  );

  const matrix = (
    <section className="nxpc-box nxpc-mxbox" aria-label="ตารางเทียบ">
      <div className="nxpc-bh">
        <h2>ตารางเทียบ<span>{items.length} รายการ × {quotes.length} ร้าน</span></h2>
        <div className="nxpc-tools"><button type="button" className="nxpc-btn sm" onClick={exportXlsx}>ส่งออก Excel</button></div>
      </div>
      <div className="nxpc-mxw">
        <table className="nxpc-mx">
          <caption className="nx-sr">ตารางเปรียบเทียบราคา {data.compareNo} แถวคือรายการและเงื่อนไข คอลัมน์คือร้านที่เสนอราคา</caption>
          <thead>
            <tr>
              <th scope="col">รายการ</th>
              {quotes.map((q) => { const r = rOf(q.id); return <th key={q.id} scope="col" className={selCls(q.id)}>{q.vendorName}<small>{r?.rank != null ? `อันดับ ${r.rank}` : "ไม่จัดอันดับ"}</small></th>; })}
            </tr>
          </thead>
          <tbody>
            {group("ราคาต่อหน่วย")}
            {items.map((it, i) => (
              <tr key={it.id}>
                <th scope="row">
                  <b>{i + 1}. {it.description}</b>
                  <small>{formatQty(it.quantity)} {it.unit ?? ""}{it.refUnitPrice != null ? ` · เคยซื้อ ${formatMoney2(it.refUnitPrice)}` : ""}</small>
                  {it.refNote && <small>{it.refNote}</small>}
                </th>
                {quotes.map((q) => {
                  const l = rOf(q.id)?.lines.find((x) => x.itemId === it.id);
                  const model = q.lines.find((x) => x.itemId === it.id)?.offeredModel;
                  return (
                    <td key={q.id} className={selCls(q.id, l?.cheapest ? "best" : "")}>
                      {l?.state === "priced" ? (
                        <>
                          {formatMoney2(l.unitPrice)}
                          {l.cheapest && <small className="b">ถูกสุด</small>}
                          <small>รวม {formatMoney2(l.lineTotal)}</small>
                          {l.refDeltaPct != null && <small>{l.refDeltaPct >= 0 ? "+" : ""}{l.refDeltaPct.toFixed(1)}% จากราคาเดิม</small>}
                        </>
                      ) : l?.state === "notOffered" ? nil("ไม่เสนอ") : <span className="warn">ยังไม่กรอก</span>}
                      {model && <small title={model}>{model}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}

            {group("สรุปยอด")}
            {row("ส่วนลด", (_, r) => (r && r.money.discount > 0 ? `-${formatMoney2(r.money.discount)}` : nil()))}
            {row("ค่าใช้จ่ายอื่น (ค่าส่ง/ติดตั้ง)", (_, r) => (r && r.money.otherCharges > 0 ? formatMoney2(r.money.otherCharges) : nil()))}
            {row("VAT", (q, r) => (q.vatMode === "none" ? nil("ไม่จด VAT") : (
              <>{r ? formatMoney2(r.money.vat) : nil()}<small>{q.vatMode === "inclusive" ? `รวมในราคาแล้ว (${q.vatRate}%)` : `เพิ่ม ${q.vatRate}%`}</small></>
            )))}
            {row("ยอดสุทธิ (รวม VAT)", (_, r) => (r?.rankable
              ? <>฿{formatMoney2(r.money.net)}{r.money.overridden && <small>ตามใบเสนอราคา</small>}</>
              : nil(r?.invalidReason ?? "ยังไม่ครบ จึงไม่รวมยอด")), "sum")}

            {group("เงื่อนไข")}
            {row("ระยะส่งมอบ", (q) => (q.deliveryDays != null ? `${q.deliveryDays} วัน` : null))}
            {row("รับประกัน", (q) => (q.warrantyMonths != null ? `${q.warrantyMonths} เดือน` : null))}
            {row("เงื่อนไขชำระเงิน", (q) => q.paymentTerms)}
            {row("แบบ VAT ของใบเสนอราคา", (q) => VAT_MODE_LABEL[q.vatMode])}
            {row("เลขที่ / วันที่ใบเสนอราคา", (q) => [q.quoteNo, q.quoteDateKey ? dateOfKey(q.quoteDateKey) : null].filter(Boolean).join(" · ") || null)}
            {row("ยืนราคาถึง", (q) => (q.validUntilKey ? <>{dateOfKey(q.validUntilKey)}{q.expired && <span className="warn"> (หมดอายุ)</span>}</> : null))}
            {row("ไฟล์ใบเสนอราคา", (q) => (q.attachments.length ? <FileLinks q={q} /> : nil()))}

            {group("คะแนน (0–100 ต่อเกณฑ์ × น้ำหนัก)")}
            {CRITERIA.map((c) => <Fragment key={c.key}>{row(`${c.label} (${weights[c.key]}%)`, (_, r) => (r?.scores ? formatScore(r.scores[c.key]) : nil()))}</Fragment>)}
            {row("คะแนนรวม", (_, r) => (r?.total != null ? formatScore(r.total) : nil()), "sum")}
            {row("อันดับ", (_, r) => (r?.rank != null ? `อันดับ ${r.rank}` : nil("ไม่จัดอันดับ")), "sum")}
          </tbody>
        </table>
      </div>
      <p className="nxpc-note">
        จัดอันดับจากคะแนนรวมถ่วงน้ำหนัก ราคาใช้ยอดสุทธิรวม VAT (ร้านที่เสนอราคาไม่รวม VAT ถูกบวก VAT ก่อนเทียบ)
        ร้านที่เสนอไม่ครบทุกรายการหรือยอดไม่ถูกต้องไม่ถูกจัดอันดับ อันดับเป็นข้อมูลประกอบ ผู้พิจารณาเป็นผู้เลือกผู้ชนะเอง
        ราคาที่เคยซื้อ (ถ้ามี) ไม่ระบุว่ารวม VAT หรือไม่
      </p>
    </section>
  );

  return (
    <div className="nxpc nx-enter">
      <Link className="nxpc-back" href="/tools/price-compare"><ArrowLeft aria-hidden="true" />ใบเปรียบเทียบทั้งหมด</Link>

      <div className="nxpc-head">
        <div className="nxpc-meta">
          <span className="no" translate="no">{data.compareNo}</span>
          <span className={`nxpc-tag${locked ? " ok" : ""}`}>{locked ? "เลือกผู้ชนะแล้ว" : "ร่าง"}</span>
          <span>จัดทำโดย {data.createdByName ?? "-"} · {formatDate(data.createdAt)}</span>
        </div>
        {/* ปุ่มสีทึบมีปุ่มเดียว = งานถัดไปของใบตามขั้น */}
        <div className="nxpc-acts">
          {items.length === 0 ? (
            <button type="button" className="nxpc-btn solid" onClick={editItems}><Plus aria-hidden="true" />เพิ่มรายการ</button>
          ) : locked ? (
            <Link className="nxpc-btn solid" href={printHref}><FileText aria-hidden="true" />ใบเปรียบเทียบ PDF</Link>
          ) : (
            <button type="button" className="nxpc-btn solid" onClick={addQuote} disabled={pending}><Plus aria-hidden="true" />เพิ่มใบเสนอราคา</button>
          )}
          {locked ? (
            <button type="button" className="nxpc-btn" onClick={unselect} disabled={pending}>ยกเลิกการเลือก</button>
          ) : (
            <>
              <button type="button" className="nxpc-btn" onClick={pickWinner} disabled={quotes.length === 0 || pending}><Trophy aria-hidden="true" />เลือกผู้ชนะ</button>
              <Link className="nxpc-btn" href={printHref}>ตัวอย่าง PDF</Link>
            </>
          )}
          <Pop summary="⋯" summaryClass="nxpc-more ring" label="ตัวเลือกของใบนี้">
            {!locked && (
              <>
                <button type="button" onClick={() => setDlg({ k: "items" })}>แก้รายการ</button>
                <button type="button" onClick={() => setDlg({ k: "weights" })}>น้ำหนักคะแนน</button>
                <button type="button" onClick={() => setDlg({ k: "header" })}>แก้หัวใบ</button>
              </>
            )}
            <button type="button" onClick={exportXlsx} disabled={quotes.length === 0}>ส่งออก Excel</button>
            <button type="button" onClick={() => setDlg({ k: "copy" })}>คัดลอกเป็นใบใหม่</button>
            <button type="button" className="danger" onClick={removeSheet} disabled={pending}>ลบใบ</button>
          </Pop>
        </div>
      </div>

      <nav className="nxpc-box nxpc-rail" aria-label="ขั้นตอนของใบ">
        {rail.map((s, i) => {
          const n = i + 1;
          return (
            <button key={s.label} type="button" className={n < step ? "done" : n === step ? "now" : undefined} aria-current={n === step ? "step" : undefined} onClick={s.run}>
              <span className="n" aria-hidden="true">{n < step ? "✓" : n}</span>
              <span className="l">{s.label}</span>
              <span className="s">{s.sub}</span>
            </button>
          );
        })}
      </nav>

      {locked && selected && (
        <div className="nxpc-win">
          <b>
            เลือก {selected.vendorName}
            {selectedResult?.rankable ? ` · ฿${formatMoney2(selectedResult.money.net)}` : ""}
            {selectedResult?.rank != null ? ` (อันดับ ${selectedResult.rank})` : " (ไม่มีอันดับ)"}
          </b>
          <span>เลือกโดย {data.selectedByName ?? "-"}{data.selectedAt ? ` · ${formatDateTime(data.selectedAt)}` : ""}</span>
          {data.selectionReason && <span>เหตุผล: {data.selectionReason}</span>}
          <span>ใบถูกล็อก ยกเลิกการเลือกก่อนจึงแก้ราคา น้ำหนัก หรือไฟล์แนบได้</span>
        </div>
      )}
      {data.note && <p className="nxpc-meta" style={{ flex: "none" }}>หมายเหตุ: {data.note}</p>}

      {items.length === 0 ? (
        <section className="nxpc-box">
          <div className="nxpc-empty first">
            <b>เริ่มจากรายการที่จะซื้อ</b>
            <p>ใส่ชื่อของ จำนวน และหน่วย ค้นราคาที่เคยซื้อจากประวัติมาเทียบได้ เมื่อมีรายการแล้วจึงเพิ่มใบเสนอราคาของแต่ละร้านพร้อมชื่อร้าน</p>
          </div>
        </section>
      ) : quotes.length === 0 ? (
        <section className="nxpc-box">
          <div className="nxpc-bh">
            <h2>รายการที่จะขอราคา<span>{items.length} รายการ</span></h2>
            {!locked && <div className="nxpc-tools"><button type="button" className="nxpc-btn sm" onClick={editItems}>แก้รายการ</button></div>}
          </div>
          <div className="nxpc-items">
            {items.map((it, i) => (
              <div key={it.id}>
                <span>{i + 1}. {it.description}</span>
                <span>{formatQty(it.quantity)} {it.unit ?? ""}</span>
                {it.refUnitPrice != null && <small>เคยซื้อ {formatMoney2(it.refUnitPrice)}{it.refNote ? ` · ${it.refNote}` : ""}</small>}
              </div>
            ))}
          </div>
          <div className="nxpc-empty">
            <b>ยังไม่มีใบเสนอราคา</b>
            <p>เพิ่มใบเสนอราคาของแต่ละร้าน เลือกชื่อร้านจากทะเบียนผู้ขายหรือพิมพ์ชื่อใหม่ได้ ใส่ได้สูงสุด {MAX_QUOTES} ร้านต่อใบ</p>
          </div>
        </section>
      ) : (
        <>
          <div className="nxpc-leg" aria-label="น้ำหนักคะแนนของใบนี้">
            {CRITERIA.map((c) => <span key={c.key} style={shade(c.key)}>{c.label} {weights[c.key]}%</span>)}
          </div>
          <div className="nxpc-ranks">{byRank(result.quotes).map(shopCard)}</div>
          {matrix}
        </>
      )}

      {/* หน้าต่าง — mount เฉพาะตอนเปิด (เปิดใหม่ = state เริ่มใหม่เสมอ) และวาดนอกเมนู ⋯ เสมอ */}
      {dlg?.k === "header" && <SheetFormDialog initial={{ id: data.id, title: data.title, note: data.note }} onClose={close} />}
      {dlg?.k === "items" && <ItemsDialog comparisonId={data.id} items={items} onClose={close} />}
      {dlg?.k === "weights" && <WeightsDialog comparisonId={data.id} weights={weights} defaults={defaultWeights} isAdmin={isAdmin} onClose={close} />}
      {dlg?.k === "winner" && <SelectWinnerDialog data={data} onClose={close} />}
      {dlg?.k === "copy" && (
        <CopySheetDialog source={{ id: data.id, compareNo: data.compareNo, title: data.title, itemCount: items.length, quoteCount: quotes.length }} onClose={close} />
      )}
      {dlg?.k === "quote" && (dlg.quoteId == null || quotes.some((q) => q.id === dlg.quoteId)) && (
        <QuoteFormDialog
          key={dlg.quoteId ?? "new"}
          comparisonId={data.id}
          items={items}
          quote={dlg.quoteId != null ? qOf(dlg.quoteId) : undefined}
          suggestions={suggestions}
          uploadRetry={dlg.uploadRetry}
          onClose={close}
          onCreated={(id) => setDlg({ k: "quote", quoteId: id, uploadRetry: true })}
        />
      )}
      {confirmDialog}
    </div>
  );
}

function LineRow({ label, warn, children }: { label: ReactNode; warn?: boolean; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={warn ? "warn" : undefined}>{children}</dd>
    </>
  );
}
