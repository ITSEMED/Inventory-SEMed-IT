"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, CheckCircle2, ListPlus, Camera, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { CameraPreviewFrame } from "@/components/scan/barcode-scanner";
import { recordCount, resolveScan } from "@/lib/actions/stock-count";

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

type EntryItem = { stockItemId: number; name: string; unit: string; systemOnHand: number };

export function CountEntryScreen({ sessionId, sessionOpen, items }: { sessionId: number; sessionOpen: boolean; items: EntryItem[] }) {
  const [mode, setMode] = useState<"scan" | "list">("scan");
  const [selected, setSelected] = useState<EntryItem | null>(null);
  const [qty, setQty] = useState("");
  const [manual, setManual] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tally, setTally] = useState({ counted: 0, variance: 0 });
  const busyRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraStatus, setCameraStatus] = useState<"idle" | "starting" | "scanning" | "error">("idle");

  async function handleIdentified(rawCode: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { stockItemId } = await resolveScan(rawCode);
      if (!stockItemId) {
        toast.error(`ไม่พบรายการนี้ในระบบ ("${rawCode}")`);
        return;
      }
      const found = items.find((i) => i.stockItemId === stockItemId);
      if (!found) {
        toast.error("รายการนี้อยู่หมวดอื่น ไม่ใช่หมวดที่กำลังนับ");
        return;
      }
      setSelected(found);
      setQty(String(found.systemOnHand));
    } finally {
      setBusy(false);
      setTimeout(() => { busyRef.current = false; }, 400);
    }
  }

  // กล้อง — เปิดเฉพาะตอนอยู่โหมด scan, รอบยังไม่ปิด, และยังไม่ได้เลือกรายการค้างอยู่ (พักกล้องระหว่างกรอกจำนวน)
  useEffect(() => {
    if (mode !== "scan" || !sessionOpen || selected) return;
    let cancelled = false;
    const el = "stock-count-reader";
    const scanner = new Html5Qrcode(el, { formatsToSupport: FORMATS, verbose: false });
    scannerRef.current = scanner;
    setCameraStatus("starting");
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => { if (!cancelled) handleIdentified(decoded); },
        () => {}
      )
      .then(() => { if (!cancelled) setCameraStatus("scanning"); })
      .catch(() => { if (!cancelled) setCameraStatus("error"); });

    return () => {
      cancelled = true;
      scanner.stop().then(() => scanner.clear()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionOpen, selected]);

  async function submitCount() {
    if (!selected) return;
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 0) {
      toast.error("จำนวนต้องเป็นเลขจำนวนเต็มไม่ติดลบ");
      return;
    }
    setSubmitting(true);
    const res = await recordCount({ sessionId, stockItemId: selected.stockItemId, countedQty: n, method: mode });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error ?? "บันทึกไม่สำเร็จ");
      return;
    }
    const diff = n - selected.systemOnHand;
    setTally((t) => ({ counted: t.counted + 1, variance: t.variance + (diff !== 0 ? 1 : 0) }));
    toast.success(diff === 0 ? `นับแล้ว: ${selected.name} ตรงระบบ` : `นับแล้ว: ${selected.name} ต่างจากระบบ ${diff > 0 ? "+" : ""}${diff}`);
    setSelected(null);
    setQty("");
    setManual("");
    setListQuery("");
  }

  if (!sessionOpen) {
    return (
      <div className="surface flex flex-col items-center gap-2 rounded-xl p-8 text-center">
        <CheckCircle2 className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-foreground">รอบนี้ปิดไปแล้ว นับเพิ่มไม่ได้</p>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="surface space-y-3 rounded-xl p-4">
        <div>
          <p className="text-sm font-semibold text-foreground">{selected.name}</p>
          <p className="text-xs text-muted-foreground">ยอดในระบบ: {selected.systemOnHand.toLocaleString()} {selected.unit}</p>
        </div>
        <Field label="จำนวนที่นับได้จริง">
          <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} className="text-base" autoFocus />
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => { setSelected(null); setQty(""); }} disabled={submitting}>
            ยกเลิก
          </Button>
          <Button type="button" variant="primary" className="flex-1 gap-1.5" disabled={submitting} onClick={submitCount}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            บันทึก
          </Button>
        </div>
      </div>
    );
  }

  const listMatches = listQuery.trim()
    ? items.filter((i) => i.name.toLowerCase().includes(listQuery.trim().toLowerCase())).slice(0, 8)
    : items.slice(0, 8);

  return (
    <div className="space-y-3">
      <div className="surface flex items-center justify-around rounded-xl p-3 text-center text-xs">
        <div><p className="font-manrope text-lg font-bold tabular-nums text-primary">{tally.counted}</p><p className="text-muted-foreground">นับแล้ว</p></div>
        <div><p className="font-manrope text-lg font-bold tabular-nums text-warm">{tally.variance}</p><p className="text-muted-foreground">มีส่วนต่าง</p></div>
      </div>

      <div className="flex gap-1.5 rounded-xl border border-border bg-card/60 p-1">
        <button
          type="button"
          aria-pressed={mode === "scan"}
          onClick={() => setMode("scan")}
          className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${mode === "scan" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
        >
          <Camera className="h-3.5 w-3.5" /> สแกน{mode === "scan" && " (กำลังใช้)"}
        </button>
        <button
          type="button"
          aria-pressed={mode === "list"}
          onClick={() => setMode("list")}
          className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${mode === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}
        >
          <ListPlus className="h-3.5 w-3.5" /> เลือกจากรายการ{mode === "list" && " (กำลังใช้)"}
        </button>
      </div>

      {mode === "scan" ? (
        <div className="space-y-2">
          <CameraPreviewFrame elementId="stock-count-reader" />
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            {cameraStatus === "starting" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังเปิดกล้อง...</>}
            {cameraStatus === "scanning" && !busy && <><ScanLine className="h-3.5 w-3.5 text-primary" /> เล็งบาร์โค้ดสินค้า</>}
            {busy && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</>}
            {cameraStatus === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — สลับไปเลือกจากรายการแทน</span>}
          </div>
          <div className="flex gap-2">
            <Input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="หรือพิมพ์รหัส/บาร์โค้ดเอง"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; }
                const v = manual.trim(); setManual(""); handleIdentified(v);
              }}
            />
            <Button
              variant="primary"
              aria-label="ค้นหารหัสที่พิมพ์"
              onClick={() => {
                if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; }
                const v = manual.trim(); setManual(""); handleIdentified(v);
              }}
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Input value={listQuery} onChange={(e) => setListQuery(e.target.value)} placeholder="ค้นชื่อสินค้า..." className="text-base" />
          <div className="space-y-1">
            {listMatches.length === 0 && <p className="px-1 text-xs text-muted-foreground">ไม่พบรายการ</p>}
            {listMatches.map((i) => (
              <button
                key={i.stockItemId}
                type="button"
                onClick={() => { setSelected(i); setQty(String(i.systemOnHand)); }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-3 py-2.5 text-left hover:bg-foreground/[0.05]"
              >
                <span className="truncate text-sm text-foreground">{i.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{i.systemOnHand.toLocaleString()} {i.unit}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
