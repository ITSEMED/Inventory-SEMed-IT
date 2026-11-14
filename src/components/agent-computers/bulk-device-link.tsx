"use client";

import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { bulkLinkAgentDevices } from "@/lib/actions/agent-computers";
import { AssetPicker, type AssetHit } from "@/components/agent-computers/asset-picker";
import { formatSilence } from "@/lib/agent-computers/overview-view.pure";
import type { AssetLinkSuggestion } from "@/lib/agent-computers/asset-link";
import "@/styles/nx-theme.css";
import "./nx-agent.css";

/**
 * แท็บ "ผูกเครื่อง" ในธีม nx (docs/mockups/agent-tabs-nx-minimal.html)
 * ซ้าย = เครื่องที่รายงานตัว · ขวา = เครื่องในทะเบียนที่ระบบเสนอ พร้อมเหตุผล · แถบยืนยันเกาะขอบล่าง
 */
const CONFIDENCE_LABEL: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "มั่นใจสูง", medium: "น่าจะใช่", low: "อาจจะใช่",
};
const CONFIDENCE_TONE: Record<AssetLinkSuggestion["confidence"], string> = { high: "", medium: "warn", low: "mute" };

export type UnlinkedDeviceRow = {
  id: number;
  hostname: string;
  ipAddress: string | null;
  /** นาทีตั้งแต่ heartbeat ล่าสุด · null = ไม่เคยรายงานตัว */
  silentMinutes: number | null;
  online: boolean;
  topSuggestion: AssetLinkSuggestion | null;
};

type RowState = { checked: boolean; assetId: number | null; assetCode: string | null; assetLabel: string | null; picked: boolean };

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
          assetCode: d.topSuggestion?.assetCode ?? null,
          assetLabel: d.topSuggestion?.deviceName ?? null,
          picked: false,
        },
      ])
    )
  );
  const [results, setResults] = useState<Record<number, { ok: boolean; error?: string }> | null>(null);

  const selectedCount = Object.values(rowState).filter((r) => r.checked && r.assetId).length;

  function toggle(id: number) {
    setRowState((s) => ({ ...s, [id]: { ...s[id], checked: !s[id].checked } }));
  }

  function pickAsset(id: number, asset: AssetHit) {
    setRowState((s) => ({ ...s, [id]: { checked: true, assetId: asset.id, assetCode: asset.assetId, assetLabel: asset.label, picked: true } }));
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
    return (
      <div className="nxag">
        <div className="nxag-wrap nx-enter">
          <section className="nx-card">
            <p className="nxag-okline">ทุกเครื่องที่รายงานตัวผูกกับทะเบียนครบแล้ว</p>
            <div className="nxag-acts"><Link href="/agent-computers/devices" className="nxag-btn">ไปรายการเครื่อง</Link></div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="nxag">
      <div className="nxag-wrap nx-enter">
        <div className="nxag-pairs">
          {devices.map((d) => {
            const state = rowState[d.id];
            const result = results?.[d.id];
            const sug = d.topSuggestion;
            const done = result?.ok === true;
            return (
              <section key={d.id} className="nx-card nxag-pair">
                <button
                  type="button" className="nxag-ck" aria-pressed={state.checked && !!state.assetId} disabled={!state.assetId || done}
                  aria-label={state.assetId ? `เลือกผูก ${d.hostname} กับ ${state.assetCode}` : `${d.hostname} ยังไม่ได้เลือกเครื่องในทะเบียน`}
                  onClick={() => toggle(d.id)}
                >
                  <Check aria-hidden="true" />
                </button>
                <div className="side">
                  <small>เครื่องที่รายงานตัว</small>
                  <b>{d.hostname}</b>
                  <span>{d.ipAddress ?? "ไม่ทราบ IP"} · {d.online ? "ออนไลน์" : d.silentMinutes == null ? "ไม่เคยรายงานตัว" : `เงียบ ${formatSilence(d.silentMinutes)}`}</span>
                </div>
                <ArrowRight className="nxag-ic arr" aria-hidden="true" />
                {state.assetId ? (
                  <div className="side">
                    <small>{state.picked ? "เครื่องในทะเบียนที่เลือกเอง" : "เครื่องในทะเบียนที่ระบบเสนอ"}</small>
                    <b>{state.assetCode}</b>
                    {state.assetLabel && <span>{state.assetLabel}</span>}
                    {!state.picked && sug && (
                      <span className={`nxag-tag ${CONFIDENCE_TONE[sug.confidence]}`} style={{ marginTop: 4 }}>{CONFIDENCE_LABEL[sug.confidence]} — {sug.reason}</span>
                    )}
                  </div>
                ) : (
                  <div className="side"><small>เครื่องในทะเบียน</small><span>ไม่พบเครื่องที่น่าจะใช่ ต้องค้นหาเอง</span></div>
                )}
                <div className="pk">
                  {!done && <AssetPicker onPick={(a) => pickAsset(d.id, a)} placeholder={state.assetId ? "เปลี่ยนเป็นเครื่องอื่น…" : "ค้นหารหัส / ชื่อเครื่อง…"} triggerClassName="nxag-pick-btn" />}
                </div>
                {result && !result.ok && <p className="nxag-err res" role="alert">ผูกไม่สำเร็จ: {result.error}</p>}
                {done && <p className="nxag-okmsg res"><Check className="nxag-ic" aria-hidden="true" />ผูกสำเร็จ</p>}
              </section>
            );
          })}
        </div>

        <div className="nxag-dock">
          <span>เลือกไว้ <b>{selectedCount}</b> จาก {devices.length} เครื่อง · ผูกแล้วสเปกในทะเบียนจะอัปเดตตามที่ Agent เห็น</span>
          <button type="button" className="nxag-btn pri" onClick={onConfirm} disabled={pending || selectedCount === 0}>
            {pending && <Loader2 className="nxag-ic animate-spin" aria-hidden="true" />}ผูก {selectedCount} เครื่องที่เลือก
          </button>
        </div>
      </div>
    </div>
  );
}
