"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { bulkLinkAgentDevices } from "@/lib/actions/agent-computers";
import { AssetPicker, type AssetHit } from "@/components/agent-computers/asset-picker";
import type { AssetLinkSuggestion } from "@/lib/agent-computers/asset-link";

const CONFIDENCE_LABEL: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "มั่นใจสูง", medium: "น่าจะใช่", low: "อาจจะใช่",
};
const CONFIDENCE_CLASS: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "border-active/40 bg-active/5",
  medium: "border-primary/30 bg-primary/5",
  low: "border-border bg-muted/30",
};

export type UnlinkedDeviceRow = {
  id: number;
  hostname: string;
  ipAddress: string | null;
  topSuggestion: AssetLinkSuggestion | null;
};

type RowState = { checked: boolean; assetId: number | null; assetLabel: string | null };

export function BulkDeviceLink({ devices }: { devices: UnlinkedDeviceRow[] }) {
  const [pending, start] = useTransition();
  const [rowState, setRowState] = useState<Record<number, RowState>>(() =>
    Object.fromEntries(
      devices.map((d) => [
        d.id,
        {
          // มั่นใจสูง (serial ตรงกัน) เท่านั้นที่ pre-check ให้ — medium/low ต้องรีวิวเองก่อน
          checked: d.topSuggestion?.confidence === "high",
          assetId: d.topSuggestion?.assetId ?? null,
          assetLabel: d.topSuggestion ? `${d.topSuggestion.assetCode} ${d.topSuggestion.deviceName ?? ""}` : null,
        },
      ])
    )
  );
  const [results, setResults] = useState<Record<number, { ok: boolean; error?: string }> | null>(null);

  const selectedCount = Object.values(rowState).filter((r) => r.checked && r.assetId).length;

  function toggle(id: number, checked: boolean) {
    setRowState((s) => ({ ...s, [id]: { ...s[id], checked } }));
  }

  function pickAsset(id: number, asset: AssetHit) {
    setRowState((s) => ({ ...s, [id]: { checked: true, assetId: asset.id, assetLabel: `${asset.assetId} ${asset.label}` } }));
  }

  function onConfirm() {
    const pairs = devices
      .filter((d) => rowState[d.id]?.checked && rowState[d.id]?.assetId)
      .map((d) => ({ deviceId: d.id, assetId: rowState[d.id].assetId as number }));
    if (pairs.length === 0) {
      toast.error("ยังไม่ได้เลือกเครื่องไหนเลย");
      return;
    }
    start(async () => {
      const r = await bulkLinkAgentDevices(pairs);
      const map = Object.fromEntries(r.results.map((x) => [x.deviceId, { ok: x.ok, error: x.error }]));
      setResults(map);
      const successCount = r.results.filter((x) => x.ok).length;
      const failCount = r.results.length - successCount;
      if (failCount === 0) {
        toast.success(`ผูกสำเร็จ ${successCount} เครื่อง`);
      } else {
        toast.warning(`ผูกสำเร็จ ${successCount} เครื่อง — ล้มเหลว ${failCount} เครื่อง (ดูรายละเอียดที่แถว)`);
      }
    });
  }

  if (devices.length === 0) {
    return <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">ไม่มีเครื่องที่ยังไม่ได้ผูก — ทุกเครื่องผูกกับ Asset ครบแล้ว</p>;
  }

  return (
    <div className="space-y-3 pb-24">
      <div className="space-y-2">
        {devices.map((d) => {
          const state = rowState[d.id];
          const result = results?.[d.id];
          return (
            <div key={d.id} className={cn("rounded-xl border p-3", d.topSuggestion ? CONFIDENCE_CLASS[d.topSuggestion.confidence] : "border-border")}>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  checked={state.checked}
                  disabled={!state.assetId}
                  onChange={(e) => toggle(d.id, e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-border"
                />
                <div className="min-w-[10rem] flex-1">
                  <p className="text-sm font-medium">{d.hostname}</p>
                  <p className="text-xs text-muted-foreground">{d.ipAddress ?? "-"}</p>
                </div>
                <div className="min-w-[14rem] flex-1">
                  {state.assetLabel ? (
                    <p className="text-sm">
                      {state.assetLabel}
                      {d.topSuggestion && (
                        <span className="ml-1.5 text-xs text-muted-foreground">({CONFIDENCE_LABEL[d.topSuggestion.confidence]} — {d.topSuggestion.reason})</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">ไม่พบเครื่องที่น่าจะใช่ — ค้นหาเอง</p>
                  )}
                </div>
                <div className="w-full max-w-xs sm:w-64">
                  <AssetPicker onPick={(a) => pickAsset(d.id, a)} placeholder="เปลี่ยน / เลือกเอง..." />
                </div>
              </div>
              {result && !result.ok && <p className="mt-2 text-xs text-destructive">ล้มเหลว: {result.error}</p>}
              {result?.ok && <p className="mt-2 flex items-center gap-1 text-xs text-primary"><Check className="h-3 w-3" /> ผูกสำเร็จ</p>}
            </div>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-3 px-4">
          <span className="text-sm text-muted-foreground">เลือกไว้ {selectedCount} เครื่อง</span>
          <Button onClick={onConfirm} disabled={pending || selectedCount === 0} className="gap-1.5">
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} ยืนยันที่เลือกไว้ ({selectedCount} เครื่อง)
          </Button>
        </div>
      </div>
    </div>
  );
}
