"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2, ScanLine } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { searchAssetsAny, resolveScanToAssetHit } from "@/lib/actions/lookups";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import type { AssetStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

// dynamic เพราะ html5-qrcode (~250KB) อยู่หลังนี้ — AssetPicker mount ในหลายจุดรวมทั้งซ้ำหลายแถวในหน้า
// รายการ (เช่น OpenRepairDialog ใน /repairs) ไม่อยาก bundle เข้าไปเลยทั้งที่ไม่เคยกดสแกน
// (เดียวกับที่ทำไว้กับ BarcodeCaptureField ใน src/components/stock/new-stock-item.tsx)
const AssetScanBody = dynamic(() => import("./asset-picker-scan").then((m) => m.AssetScanBody), { ssr: false });

export type AssetHit = {
  id: number;
  assetId: string;
  label: string;
  category: string;
  status: string;
  user: string | null;
  /** Asset.location ถ้าไม่มีใช้ชื่อห้องในผังอาคาร — ตัวที่แยกเครื่องรุ่นเดียวกันออกจากกันได้จริง */
  place: string | null;
  department: string | null;
  serialNo: string | null;
  needsDisposal: boolean;
};

/** บรรทัดที่สองของแถว/การ์ดที่เลือกแล้ว: สถานที่ · แผนก · ผู้ใช้ (ไม่มีทั้งสามค่อยโชว์หมวด) */
export function assetHitWhere(a: AssetHit): string {
  return [a.place, a.department, a.user].filter(Boolean).join(" · ") || a.category;
}

/** ป้ายสถานะเฉพาะเครื่องที่ไม่ได้ "ใช้งาน" ปกติ — เลือกเครื่องที่ส่งซ่อม/ยกเลิกอยู่แล้วโดยไม่รู้ตัวคือจุดที่พลาดบ่อย */
export function AssetHitStatus({ status }: { status: string }) {
  if (status === "active") return null;
  const tone = status === "repair" ? "bg-warm/12 text-warm" : status === "spare" ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive";
  return <span className={cn("shrink-0 rounded px-1.5 py-px text-2xs font-medium", tone)}>{ASSET_STATUS_LABEL[status as AssetStatus] ?? status}</span>;
}

// เกิน 30 แถวค่อย virtualize — browse-by-category บางหมวด (เช่นคอมพิวเตอร์ ~219 ตัว) เปิดมาแล้ว
// scroll หนักถ้า render ทุก DOM node พร้อมกัน แต่ list สั้นๆ ไม่คุ้มความซับซ้อนของ virtualizer
const VIRTUALIZE_THRESHOLD = 30;
const ROW_HEIGHT = 52;

/**
 * ช่องค้นหา+เลือกอุปกรณ์ ใช้ร่วมกัน 5 จุด (แจ้งชำรุด/นัด PM/รับของเก่าตอนเบิกทดแทน/แปลงคำร้องซ่อมเป็น
 * ใบซ่อม/เปิดใบงานซ่อม) เดิมแต่ละจุด copy fetch+list logic ของตัวเอง และ searchAssetsAny ตัดผลลัพธ์ที่
 * take:25 เสมอโดยไม่มีสัญญาณให้ผู้ใช้รู้ — โหมด browse (categoryId + ไม่พิมพ์ query) จึงต้องขอ limit
 * สูงกว่ามากแล้ว virtualize รายการแทน เพราะปัดข้อมูลออกไม่ได้ (ผู้ใช้ต้องเห็น "ทั้งหมด" ได้จริงตามที่
 * label สัญญา)
 *
 * มีปุ่มสแกนกล้อง (ทุกจุดโดยดีฟอลต์ ไม่มี prop ปิด) สแกนเจอตรงกับเงื่อนไข categoryId/includeInactive
 * ที่ตั้งไว้ -> เลือกให้ทันทีไม่ต้องกดยืนยันซ้ำ, ไม่เจอ/ผิดเงื่อนไข -> เตือนแล้วสแกนต่อได้เลย ไม่ปิดกล้อง
 * เหตุผลทั้งหมด (ทำไมย้าย OpenRepairDialog มาใช้ตัวนี้ด้วย, ทำไม AssetHit ไม่ยัดฟิลด์เฉพาะฟอร์มใดฟอร์ม
 * หนึ่งเข้ามา) ดู docs/adr/0008-asset-picker-owns-search-and-scan.md
 */
export function AssetPicker({
  categoryId,
  includeInactive = false,
  browseWhenEmpty = false,
  minQueryLength = 2,
  placeholder = "Asset ID, ชื่อ, serial, ผู้ใช้...",
  autoFocus = false,
  onPick,
  renderMeta,
  className,
}: {
  categoryId?: number;
  includeInactive?: boolean;
  /** true = categoryId ตั้งไว้แล้ว query ว่างได้ ("ไม่พิมพ์ = แสดงทั้งหมด") */
  browseWhenEmpty?: boolean;
  minQueryLength?: number;
  placeholder?: string;
  autoFocus?: boolean;
  onPick: (asset: AssetHit) => void;
  /** สรุปข้อมูลเสริมต่อแถว เช่น badge สถานะยกเลิก/ชิปปลายทางทดแทน — ดีฟอลต์โชว์หมวด+ผู้ใช้ */
  renderMeta?: (asset: AssetHit) => React.ReactNode;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AssetHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [scanOpen, setScanOpen] = useState(false);
  // feedback ของการสแกน/พิมพ์รหัสเต็ม+Enter — คนละเรื่องจาก "ไม่พบอุปกรณ์" ของ list ปกติด้านล่าง
  // (list ว่างเพราะพิมพ์ค้นหาไม่เจอ ส่วนอันนี้คือ "เจอเครื่องจริงแต่ไม่ตรงเงื่อนไข" ซึ่ง list บอกไม่ได้)
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const canBrowseEmpty = browseWhenEmpty && !!categoryId;

  // ใช้ร่วมกันทั้งกล้อง (handleScan) และปืนยิงบาร์โค้ดจริง (handleKeyDown Enter ด้านล่าง) — ปืนยิงจำลอง
  // ตัวเองเป็นคีย์บอร์ด พิมพ์รหัสใส่ช่องค้นหานี้ตรงๆ แล้วส่ง Enter ปิดท้าย ไม่ได้ผ่านกล้อง/dialog เลย
  // เจอตรงกันไม่ติดเงื่อนไข (categoryId/includeInactive) -> เลือกให้ทันที
  // ติดเงื่อนไข -> เตือน (บอกเหตุผลที่ list ธรรมดาบอกไม่ได้ เพราะ list ก็กรองแบบเดียวกันจนว่างเปล่าอยู่แล้ว)
  // ไม่เจอเลย -> silentNotFound เลือกได้ว่าจะเตือนไหม (กล้องไม่มี list ให้ดู ต้องเตือน แต่ Enter ในช่องพิมพ์
  // มี list "ไม่พบอุปกรณ์" ให้เห็นอยู่แล้ว เตือนซ้ำจะรำคาญเปล่าๆ) — docs/adr/0008-asset-picker-owns-search-and-scan.md
  async function resolveAndPick(text: string, opts?: { silentNotFound?: boolean }): Promise<boolean> {
    const res = await resolveScanToAssetHit(text, { categoryId, includeInactive });
    if (res.status === "found") {
      setScanFeedback(null);
      onPick(res.asset);
      return true;
    }
    if (res.status === "excluded") {
      setScanFeedback(res.reason === "category" ? "อุปกรณ์นี้ไม่ใช่หมวดที่กำลังค้นหา" : "อุปกรณ์นี้ปลดระวางแล้ว ไม่แสดงในรายการนี้");
    } else if (!opts?.silentNotFound) {
      setScanFeedback(`ไม่พบอุปกรณ์สำหรับ "${text}"`);
    }
    return false;
  }

  async function handleScan(text: string): Promise<boolean> {
    const picked = await resolveAndPick(text);
    if (picked) setScanOpen(false);
    return picked;
  }

  useEffect(() => {
    setScanFeedback(null);
    const term = query.trim();
    if (term.length < minQueryLength && !(canBrowseEmpty && term.length === 0)) {
      setResults([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(term, {
        includeInactive,
        categoryId,
        limit: canBrowseEmpty && term.length === 0 ? 500 : 25,
      });
      if (active) { setResults(r); setLoading(false); setActiveIndex(-1); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, categoryId, includeInactive, canBrowseEmpty, minQueryLength]);

  const listRef = useRef<HTMLDivElement>(null);
  const shouldVirtualize = results.length > VIRTUALIZE_THRESHOLD;
  const virtualizer = useVirtualizer({
    count: results.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && activeIndex < 0) {
      // ไม่มีแถวไหนถูกเลือกด้วยลูกศรไว้ — เข้าทางนี้เมื่อพิมพ์เอง+Enter เฉยๆ (เช็คแล้วไม่เจอ ก็แค่เงียบ
      // เพราะ list ด้านล่างโชว์ "ไม่พบอุปกรณ์" อยู่แล้ว) หรือปืนยิงบาร์โค้ดพิมพ์รหัสเต็มใส่มาแล้วส่ง Enter ทันที
      const text = query.trim();
      if (text) { e.preventDefault(); resolveAndPick(text, { silentNotFound: true }); }
      return;
    }
    if (results.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => (i + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => (i <= 0 ? results.length - 1 : i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); onPick(results[activeIndex]); }
  }

  const showList = query.trim().length >= minQueryLength || canBrowseEmpty;
  const rows = useMemo(() => results, [results]);

  return (
    <div className={className}>
      <div className="flex gap-1.5">
        <Input
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `asset-picker-option-${activeIndex}` : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
        />
        <Button type="button" variant="outline" size="icon" className="relative h-11 w-11 shrink-0 sm:h-9 sm:w-9 sm:after:absolute sm:after:-inset-1 sm:after:content-['']" title="สแกนด้วยกล้อง" aria-label="สแกนบาร์โค้ดค้นหาอุปกรณ์ด้วยกล้อง" onClick={() => setScanOpen(true)}>
          <ScanLine className="h-4 w-4" />
        </Button>
      </div>
      {scanFeedback && <p className="mt-1 text-2xs text-destructive">{scanFeedback}</p>}
      <Dialog open={scanOpen} onOpenChange={setScanOpen}>
        <DialogContent className={`${NX_DLG} max-w-md`}>
          <DialogHeader>
            <DialogTitle>สแกนบาร์โค้ดค้นหาอุปกรณ์</DialogTitle>
            <DialogDescription>เล็งกล้องไปที่บาร์โค้ดบนสติ๊กเกอร์อุปกรณ์</DialogDescription>
          </DialogHeader>
          {scanOpen && <AssetScanBody onDecode={handleScan} />}
        </DialogContent>
      </Dialog>
      {showList && (
        <div ref={listRef} className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-border">
          {loading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
            </div>
          )}
          {!loading && rows.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>
          )}
          {!loading && rows.length > 0 && (
            <div style={shouldVirtualize ? { height: virtualizer.getTotalSize(), position: "relative" } : undefined}>
              {(shouldVirtualize ? virtualizer.getVirtualItems() : rows.map((_, i) => ({ index: i, key: i, start: i * ROW_HEIGHT }))).map((v) => {
                const r = rows[v.index];
                return (
                  <button
                    key={r.id}
                    id={`asset-picker-option-${v.index}`}
                    type="button"
                    role="option"
                    aria-selected={v.index === activeIndex}
                    onClick={() => onPick(r)}
                    // ล็อกความสูงเท่า ROW_HEIGHT ทั้งสองโหมด (ไม่ใช่เฉพาะตอน virtualize) — โหมด virtualize
                    // วางแถวแบบ absolute ตามช่องสูง ROW_HEIGHT ตายตัว ถ้าเนื้อหาสูงกว่าจะวาดทับแถวถัดไป
                    // (บนจอ ~330px ในไดอะล็อก assetId+label ห่อเป็น 2-3 บรรทัดได้ง่ายมาก) คุมด้วย truncate
                    // ทั้งสองบรรทัด + overflow-hidden แทนการปล่อยให้ห่อ
                    style={shouldVirtualize
                      ? { position: "absolute", top: 0, left: 0, width: "100%", height: ROW_HEIGHT, transform: `translateY(${v.start}px)` }
                      : { height: ROW_HEIGHT }}
                    className={cn(
                      "flex w-full flex-col items-start justify-center gap-0.5 overflow-hidden border-b border-border px-3 text-left last:border-0",
                      v.index === activeIndex ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]"
                    )}
                  >
                    <span className="flex w-full min-w-0 items-center gap-1.5">
                      <span className="min-w-0 truncate"><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-xs text-foreground">{r.label}</span></span>
                      <AssetHitStatus status={r.status} />
                    </span>
                    {/* สถานที่ขึ้นต้นเสมอ แม้หน้านั้นจะส่ง renderMeta ของตัวเองมา — เครื่องรุ่นเดียวกันหลายเครื่อง
                        (เช่นเครื่องพิมพ์ 14004/14005 ต่างกันแค่ชั้น) แยกกันได้ด้วยสถานที่เท่านั้น */}
                    <span className="w-full min-w-0 truncate text-2xs text-muted-foreground">
                      {renderMeta ? <>{r.place ? `${r.place} · ` : ""}{renderMeta(r)}</> : assetHitWhere(r)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
