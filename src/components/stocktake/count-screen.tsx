"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, CheckCircle2, ListPlus, Camera, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { recordScan, confirmLocationUpdate } from "@/lib/actions/stocktake";

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export function CountScreen({ sessionId, sessionOpen }: { sessionId: number; sessionOpen: boolean }) {
  const { confirm, dialog } = useConfirm();
  const [mode, setMode] = useState<"scan" | "list">("scan");
  const [location, setLocation] = useState("");
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [tally, setTally] = useState({ matched: 0, mismatch: 0, unregistered: 0 });
  const busyRef = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraStatus, setCameraStatus] = useState<"idle" | "starting" | "scanning" | "error">("idle");

  // ตำแหน่งที่พิมพ์ครั้งล่าสุดมักใช้ซ้ำกับเครื่องถัดไปในห้องเดียวกัน — ไม่ต้องพิมพ์ใหม่ทุกครั้ง
  // เก็บใน ref เพราะ effect กล้องด้านล่าง (deps แค่ mode/sessionOpen) ปิด closure ของ handleResolved
  // ไว้ตอนสร้าง scanner ครั้งเดียว ถ้าอ่านจาก state ตรง ๆ จะได้ค่า location เก่าค้างตลอด
  const locationRef = useRef(location);
  useEffect(() => { locationRef.current = location; }, [location]);

  async function handleResolved(rawCode: string, method: "scan" | "list") {
    if (busyRef.current) return;
    const loc = locationRef.current.trim();
    if (!loc) {
      toast.error("กรอกตำแหน่งก่อนสแกน — เช่น อาคาร/ชั้น หรือชื่อห้อง");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await recordScan({ sessionId, rawCode, method, scannedLocation: loc });
      if (!res.ok) {
        toast.error(res.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      if (res.result === "unregistered") {
        setTally((t) => ({ ...t, unregistered: t.unregistered + 1 }));
        toast.error(`ไม่พบอุปกรณ์สำหรับรหัส "${rawCode}"`, { description: "บันทึกไว้ในแท็บ \"ไม่มีในระบบ\" แล้ว" });
        return;
      }
      if (res.result === "matched") {
        setTally((t) => ({ ...t, matched: t.matched + 1 }));
        toast.success(`นับแล้ว: ${res.assetLabel}`);
        return;
      }
      // mismatch — ต้องถามก่อนย้ายเสมอ ไม่ปรับเงียบ ๆ
      setTally((t) => ({ ...t, mismatch: t.mismatch + 1 }));
      const ok = await confirm({
        title: `ตำแหน่งไม่ตรงกับระบบ — ${res.assetLabel}`,
        description: (
          <span>
            ระบบบันทึกไว้ว่า <b className="text-foreground">{res.previousLocation || "(ยังไม่เคยระบุ)"}</b>
            {" "}แต่ตอนนี้เจอที่ <b className="text-foreground">{loc}</b> — ปรับตำแหน่งในระบบให้ตรงกับที่เจอจริงไหม?
          </span>
        ),
        confirmLabel: "ยืนยันย้าย",
        cancelLabel: "ไม่ย้าย (นับไว้ก่อน)",
      });
      if (ok && res.scanId != null) {
        const upd = await confirmLocationUpdate({ scanId: res.scanId });
        if (!upd.ok) toast.error(upd.error ?? "ปรับตำแหน่งไม่สำเร็จ");
        else toast.success("ปรับตำแหน่งแล้ว");
      }
    } finally {
      setBusy(false);
      setTimeout(() => { busyRef.current = false; }, 400);
    }
  }

  // กล้อง — เปิดเฉพาะตอนอยู่โหมด scan และรอบยังไม่ปิด
  useEffect(() => {
    if (mode !== "scan" || !sessionOpen) return;
    let cancelled = false;
    const el = "stocktake-reader";
    const scanner = new Html5Qrcode(el, { formatsToSupport: FORMATS, verbose: false });
    scannerRef.current = scanner;
    setCameraStatus("starting");
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => { if (!cancelled) handleResolved(decoded, "scan"); },
        () => {}
      )
      .then(() => { if (!cancelled) setCameraStatus("scanning"); })
      .catch(() => { if (!cancelled) setCameraStatus("error"); });

    return () => {
      cancelled = true;
      scanner.stop().then(() => scanner.clear()).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sessionOpen]);

  function pickFromList(asset: AssetHit) {
    handleResolved(asset.assetId, "list");
  }

  if (!sessionOpen) {
    return (
      <div className="surface flex flex-col items-center gap-2 rounded-xl p-8 text-center">
        <CheckCircle2 className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-foreground">รอบนี้ปิดไปแล้ว นับเพิ่มไม่ได้</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {dialog}

      <div className="surface flex items-center justify-around rounded-xl p-3 text-center text-xs">
        <div><p className="font-manrope text-lg font-bold tabular-nums text-primary">{tally.matched}</p><p className="text-muted-foreground">ตรงระบบ</p></div>
        <div><p className="font-manrope text-lg font-bold tabular-nums text-warm">{tally.mismatch}</p><p className="text-muted-foreground">ตำแหน่งต่าง</p></div>
        <div><p className="font-manrope text-lg font-bold tabular-nums text-destructive">{tally.unregistered}</p><p className="text-muted-foreground">ไม่มีในระบบ</p></div>
      </div>

      <Field label="ตำแหน่งที่กำลังนับอยู่ตอนนี้" hint="พิมพ์ครั้งเดียว ใช้ซ้ำกับเครื่องถัดไปในจุดเดียวกันได้">
        <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น 115/4 หรือ ห้องจ่ายยา" className="[&]:text-base" />
      </Field>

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
          <div className="overflow-hidden rounded-2xl border border-border bg-black/40">
            <div id="stocktake-reader" className="aspect-[4/3] w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
          </div>
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            {cameraStatus === "starting" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังเปิดกล้อง...</>}
            {cameraStatus === "scanning" && !busy && <><ScanLine className="h-3.5 w-3.5 text-primary" /> เล็งสติ๊กเกอร์อุปกรณ์</>}
            {busy && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังบันทึก...</>}
            {cameraStatus === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — สลับไปเลือกจากรายการแทน</span>}
          </div>
          <div className="flex gap-2">
            <Input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="หรือพิมพ์รหัสเอง เช่น 11001002"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; }
                const v = manual.trim(); setManual(""); handleResolved(v, "scan");
              }}
            />
            {/* คู่กับ Enter เสมอ — คีย์บอร์ดมือถือบางตัว (โดยเฉพาะ Android) ไม่ยิง keydown "Enter"
                เชื่อถือได้จากปุ่ม Go/Done เดิม (ดู barcode-scanner.tsx ที่ทำแบบนี้อยู่แล้ว) */}
            <Button
              variant="primary"
              aria-label="ค้นหารหัสที่พิมพ์"
              onClick={() => {
                if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; }
                const v = manual.trim(); setManual(""); handleResolved(v, "scan");
              }}
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <AssetPicker
          placeholder="ค้นชื่อ/Asset ID/serial..."
          minQueryLength={2}
          onPick={pickFromList}
        />
      )}
    </div>
  );
}
