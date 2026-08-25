"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Loader2, Link2, Unlink } from "lucide-react";
import { cn } from "@/lib/utils";
import { searchAssetsByCategory } from "@/lib/actions/lookups";
import { linkAgentDeviceToAsset, unlinkAgentDeviceFromAsset } from "@/lib/actions/agent-computers";
import type { AssetLinkSuggestion } from "@/lib/agent-computers/asset-link";

type AssetHit = { id: number; assetId: string; label: string; serialNo: string | null };

/** ตัวเลือก asset หมวด Computer แบบพิมพ์ค้นหา — mirror ของ EmployeeCombobox */
function AssetPicker({ onPick }: { onPick: (asset: AssetHit) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AssetHit[]>([]);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = setTimeout(async () => {
      if (!active) return;
      setLoading(true);
      try {
        const r = await searchAssetsByCategory("01", query);
        if (active) setResults(r);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-full items-center justify-between rounded-xl border border-border bg-card/60 px-3 text-sm text-foreground shadow-sm transition-all hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
      >
        <span className="text-muted-foreground">พิมพ์เพื่อค้นหา asset_id / ชื่อเครื่อง / serial...</span>
        <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          <Command shouldFilter={false}>
            <div className="border-b border-border px-3">
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="เช่น 11001005 หรือชื่อเครื่อง..."
                className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
            <Command.List className="max-h-56 overflow-y-auto p-1">
              {loading && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
                </div>
              )}
              {!loading && results.length === 0 && (
                <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบ asset หมวดคอมพิวเตอร์ที่ตรงกับที่ค้นหา</div>
              )}
              {results.map((a) => (
                <Command.Item
                  key={a.id}
                  value={String(a.id)}
                  onSelect={() => { onPick(a); setOpen(false); setQuery(""); }}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground data-[selected=true]:bg-primary/10"
                >
                  <div>
                    <p className="font-medium">{a.assetId} <span className="font-normal text-muted-foreground">{a.label}</span></p>
                    {a.serialNo && <p className="font-mono text-xs text-muted-foreground">SN: {a.serialNo}</p>}
                  </div>
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </div>
      )}
    </div>
  );
}

const CONFIDENCE_LABEL: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "มั่นใจสูง",
  medium: "น่าจะใช่",
  low: "อาจจะใช่",
};
const CONFIDENCE_CLASS: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "border-active/40 bg-active/5",
  medium: "border-primary/30 bg-primary/5",
  low: "border-border bg-muted/30",
};

export function DeviceAssetLink({
  deviceId,
  linkedAsset,
  linkedVia,
  suggestions = [],
}: {
  deviceId: number;
  linkedAsset: { id: number; assetId: string; deviceName: string | null } | null;
  linkedVia: string | null;
  suggestions?: AssetLinkSuggestion[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handlePick(asset: AssetHit) {
    setError(null);
    startTransition(async () => {
      const r = await linkAgentDeviceToAsset(deviceId, asset.id);
      if (!r.ok) setError(r.error ?? "ผูกไม่สำเร็จ");
    });
  }

  function handleUnlink() {
    setError(null);
    startTransition(async () => {
      const r = await unlinkAgentDeviceFromAsset(deviceId);
      if (!r.ok) setError(r.error ?? "ถอนไม่สำเร็จ");
    });
  }

  if (linkedAsset) {
    return (
      <div className="space-y-1.5 text-sm">
        <div className="flex items-center justify-between">
          <a href={`/assets/item/${linkedAsset.assetId}`} className="flex items-center gap-1.5 font-medium text-primary hover:underline">
            <Link2 className="h-3.5 w-3.5" /> {linkedAsset.assetId} {linkedAsset.deviceName ?? ""}
          </a>
          <button
            type="button"
            onClick={handleUnlink}
            disabled={pending}
            className={cn("flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive", pending && "opacity-50")}
          >
            <Unlink className="h-3 w-3" /> ถอนการผูก
          </button>
        </div>
        <p className="text-2xs text-muted-foreground">
          {linkedVia === "auto_serial" ? "จับคู่อัตโนมัติ (serial ตรงกัน)" : "ยืนยันโดยคน"} — ถ้าเครื่องนี้ยังไม่ track RAM ผ่าน BOM ช่อง RAM ในทะเบียนจะอัปเดตอัตโนมัติตามที่ agent ตรวจพบจริงทุกรอบสแกน (ถ้า track ผ่าน BOM แล้วให้แก้ผ่านหน้า BOM แทน)
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">เครื่องที่น่าจะใช่ — กดยืนยันถ้าถูกต้อง</p>
          {suggestions.map((s) => (
            <div key={s.assetId} className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-sm", CONFIDENCE_CLASS[s.confidence])}>
              <div>
                <p className="font-medium">{s.assetCode} <span className="font-normal text-muted-foreground">{s.deviceName ?? ""}</span></p>
                <p className="text-xs text-muted-foreground">{CONFIDENCE_LABEL[s.confidence]} — {s.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => handlePick({ id: s.assetId, assetId: s.assetCode, label: s.deviceName ?? "", serialNo: s.serialNo })}
                disabled={pending}
                className="shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-50"
              >
                ใช่เครื่องนี้
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">{suggestions.length > 0 ? "หรือค้นหาเอง" : "ค้นหา asset เอง"}</p>
        <AssetPicker onPick={handlePick} />
      </div>
      <p className="text-2xs text-muted-foreground">
        <Check className="mr-1 inline h-3 w-3" /> เครื่องนี้ยังไม่ได้ผูกกับ Asset ในทะเบียน
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {pending && <p className="text-xs text-muted-foreground">กำลังผูก...</p>}
    </div>
  );
}
