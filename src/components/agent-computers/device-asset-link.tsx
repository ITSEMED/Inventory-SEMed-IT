"use client";

import { useState, useTransition } from "react";
import { linkAgentDeviceToAsset, unlinkAgentDeviceFromAsset } from "@/lib/actions/agent-computers";
import type { AssetLinkSuggestion } from "@/lib/agent-computers/asset-link";
import { AssetPicker, type AssetHit } from "@/components/agent-computers/asset-picker";

const CONFIDENCE_LABEL: Record<AssetLinkSuggestion["confidence"], string> = {
  high: "มั่นใจสูง",
  medium: "น่าจะใช่",
  low: "อาจจะใช่",
};
const CONFIDENCE_TONE: Record<AssetLinkSuggestion["confidence"], string> = { high: "", medium: "warn", low: "mute" };

/** ปุ่ม "ถอนการผูก" ข้างชื่อเครื่องในทะเบียน (หัวหน้าของหน้ารายละเอียดเครื่อง) */
export function DeviceUnlinkButton({ deviceId }: { deviceId: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button" className="nxag-linkbtn" disabled={pending}
        onClick={() => start(async () => {
          const r = await unlinkAgentDeviceFromAsset(deviceId);
          setError(r.ok ? null : r.error ?? "ถอนไม่สำเร็จ");
        })}
      >
        {pending ? "กำลังถอน…" : "ถอนการผูก"}
      </button>
      {error && <span className="nxag-err" role="alert">{error}</span>}
    </>
  );
}

/** การ์ดผูกเครื่องกับทะเบียน — แสดงเมื่อเครื่องยังไม่ผูก: เครื่องที่ระบบเสนอ (กดยืนยัน) หรือค้นหาเอง */
export function DeviceAssetLink({ deviceId, suggestions = [] }: { deviceId: number; suggestions?: AssetLinkSuggestion[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handlePick(asset: Pick<AssetHit, "id">) {
    setError(null);
    start(async () => {
      const r = await linkAgentDeviceToAsset(deviceId, asset.id);
      if (!r.ok) setError(r.error ?? "ผูกไม่สำเร็จ");
    });
  }

  return (
    // z-index: รายการของช่องค้นหาต้องลอยทับการ์ดที่ตามมา
    <section className="nx-card" style={{ zIndex: 20 }} aria-label="ผูกกับทะเบียนอุปกรณ์">
      <div className="nxag-ch"><h2>ยังไม่ผูกกับทะเบียนอุปกรณ์</h2><span>ผูกแล้วสเปกในทะเบียนจะอัปเดตตามที่ Agent เห็น</span></div>
      {suggestions.map((s) => (
        <div key={s.assetId} className="nxag-sug">
          <div>
            <b>{s.assetCode}</b>
            <span>{s.deviceName ?? "ไม่มีชื่อเครื่อง"}</span>{" "}
            <span className={`nxag-tag ${CONFIDENCE_TONE[s.confidence]}`} style={{ whiteSpace: "normal" }}>{CONFIDENCE_LABEL[s.confidence]} — {s.reason}</span>
          </div>
          <button type="button" className="nxag-btn" disabled={pending} onClick={() => handlePick({ id: s.assetId })}>ใช่เครื่องนี้</button>
        </div>
      ))}
      <div style={{ maxWidth: 420, marginTop: suggestions.length ? 12 : 8 }}>
        <AssetPicker onPick={handlePick} placeholder={suggestions.length > 0 ? "หรือค้นหาเครื่องอื่นในทะเบียน…" : "ค้นหารหัส / ชื่อเครื่อง / serial…"} triggerClassName="nxag-pick-btn" />
      </div>
      {pending && <p className="nx-note" role="status">กำลังผูก…</p>}
      {error && <p className="nxag-err" role="alert">{error}</p>}
    </section>
  );
}
