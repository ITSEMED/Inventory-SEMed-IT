"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronRight, ClipboardCheck, DatabaseBackup, Download, FileArchive, Loader2, RefreshCw, ScanSearch, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { runManualBackup, downloadBackup, removeBackup, fetchBackupList, setNextRestoreDrillDue, runIntegrityCheckNow } from "@/lib/actions/backup";
import type { BackupFile, CategoryBreakdownRow } from "@/lib/backup";
import type { IntegrityCheckResult } from "@/lib/backup-integrity";
import { TH_TIME_ZONE, daysUntil, formatDate, formatDateTime, todayISOInThailand } from "@/lib/utils";
import { DataPage, Tag, formatBytes } from "@/components/settings/nx-data-parts";
import type { RestoreDrillRow } from "@/lib/actions/backup";
import { DRILL_INTERVAL_MONTHS, DRILL_WARN_DAYS, RESTORE_DRILL_CHECKS, drillTargetLabel, drillResultLabel } from "@/lib/backup-drill.pure";
import { RestoreDrillDialog } from "./restore-drill-dialog";

const durationText = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} ชม.${min % 60 ? ` ${min % 60} นาที` : ""}` : `${min} นาที`);

interface Props {
  initialBackups: BackupFile[];
  categoryBreakdown: CategoryBreakdownRow[];
  drillDue: string | null;
  drillResult: IntegrityCheckResult | null;
  drills: RestoreDrillRow[];
  /** เวลาของ server ตอนเรนเดอร์ — ใช้นับวันถึงกำหนดซ้อมกู้คืน ให้ HTML ฝั่ง server กับเบราว์เซอร์ตรงกัน */
  nowMs: number;
}

/** ชื่อไฟล์ที่กดสำรองเองลงท้าย -manual (ดู MANUAL_SUFFIX ใน src/lib/backup.ts) */
const isManual = (name: string) => name.includes("-manual");
const dayLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TH_TIME_ZONE }) : "-");
const timeLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE }) : "-");

/**
 * สำรองข้อมูล (แบบ B "เส้นเวลา"): ขึ้นต้นด้วยคำตอบว่าถ้าข้อมูลเสียตอนนี้กู้กลับได้ถึงเมื่อไร
 * แล้วเส้นเวลาไฟล์สำรอง จุดละไฟล์ (เก่า → ใหม่) กดจุดเพื่อดาวน์โหลดหรือลบไฟล์นั้น
 * ถัดลงมาคือสามอย่างที่บอกว่ากู้ได้จริง: ผลตรวจไฟล์ · กำหนดซ้อมกู้คืน · ชุดเต็มสำหรับเก็บนอกระบบ
 */
export function BackupManager({ initialBackups, categoryBreakdown, drillDue, drillResult, drills, nowMs }: Props) {
  const { confirm, dialog } = useConfirm();
  const [backups, setBackups] = useState(initialBackups);
  const [selName, setSelName] = useState<string | null>(initialBackups[0]?.name ?? null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"backup" | "download" | "delete" | "refresh" | "check" | "drill" | "zip" | null>(null);
  const [check, setCheck] = useState(drillResult);
  const [due, setDue] = useState(drillDue ?? "");
  const [dueDraft, setDueDraft] = useState(drillDue ?? "");
  const [editingDue, setEditingDue] = useState(false);
  const [drillOpen, setDrillOpen] = useState(false);
  const [showAllDrills, setShowAllDrills] = useState(false);
  const router = useRouter();

  const sel = backups.find((b) => b.name === selName) ?? backups[0] ?? null;
  const latest = backups[0] ?? null;
  const oldest = backups[backups.length - 1] ?? null;
  const totalAssets = categoryBreakdown.reduce((n, c) => n + c.count, 0);
  const anomalies = check ? check.missingTables.length + check.truncatedTables.length + check.countDrift.length + check.fkViolations.length : 0;

  const daysLeft = due ? daysUntil(due, new Date(nowMs)) : null;
  const dueTone = daysLeft == null ? "warn" : daysLeft < 0 ? "bad" : daysLeft <= 14 ? "warn" : "ok";
  const dueText = daysLeft == null ? "ยังไม่ได้ตั้งกำหนด"
    : daysLeft < 0 ? `เลยกำหนดมาแล้ว ${Math.abs(daysLeft)} วัน · ${formatDate(due)}`
    : daysLeft === 0 ? `ถึงกำหนดวันนี้ · ${formatDate(due)}`
    : `อีก ${daysLeft} วัน · ${formatDate(due)}`;

  const run = (what: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(what);
    start(async () => { try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); } finally { setBusy(null); } });
  };
  const spin = (what: NonNullable<typeof busy>, icon: React.ReactNode) => (busy === what ? <Loader2 className="animate-spin" aria-hidden="true" /> : icon);

  const backupNow = () => run("backup", async () => {
    const res = await runManualBackup();
    if (!res.success) { toast.error(res.error ?? "สำรองข้อมูลล้มเหลว"); return; }
    const fresh = await fetchBackupList();
    setBackups(fresh);
    setSelName(fresh[0]?.name ?? null);
    toast.success("สำรองข้อมูลสำเร็จ");
  });

  const refresh = () => run("refresh", async () => { setBackups(await fetchBackupList()); toast.success("โหลดรายการไฟล์ใหม่แล้ว"); });

  const download = (name: string) => run("download", async () => {
    const { url } = await downloadBackup(name);
    if (!url) { toast.error("สร้างลิงก์ดาวน์โหลดไม่ได้"); return; }
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
  });

  async function removeFile(b: BackupFile) {
    const next = backups.find((x) => x.name !== b.name);
    const ok = await confirm({
      title: `ลบไฟล์สำรองของ ${formatDateTime(b.createdAt)}?`,
      description: `ไฟล์จะถูกลบถาวรจากที่เก็บไฟล์ กู้คืนไม่ได้${b.name === latest?.name ? ` และเป็นไฟล์ล่าสุด ลบแล้วจุดกู้คืนล่าสุดจะถอยไปเป็น ${next ? formatDateTime(next.createdAt) : "ไม่มีเลย"}` : ""}`,
      confirmLabel: "ลบไฟล์สำรอง",
      tone: "destructive",
    });
    if (!ok) return;
    run("delete", async () => {
      const res = await removeBackup(b.name);
      if (!res.success) { toast.error(res.error ?? "ลบไฟล์ล้มเหลว"); return; }
      const rest = backups.filter((x) => x.name !== b.name);
      setBackups(rest);
      setSelName(rest[0]?.name ?? null);
      toast.success("ลบไฟล์สำรองแล้ว");
    });
  }

  const checkNow = () => run("check", async () => {
    const res = await runIntegrityCheckNow();
    if (!res.success || !res.result) { toast.error(res.error ?? "ตรวจสอบล้มเหลว"); return; }
    setCheck(res.result);
    if (res.result.ok) toast.success("ตรวจแล้ว ผ่าน ไฟล์สำรองสมบูรณ์");
    else toast.error("ตรวจแล้ว ไม่ผ่าน ดูรายละเอียดในแถวผลตรวจ");
  });

  const saveDue = () => run("drill", async () => {
    const res = await setNextRestoreDrillDue(dueDraft);
    if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    setDue(dueDraft);
    setEditingDue(false);
    toast.success(dueDraft ? "บันทึกกำหนดซ้อมกู้คืนแล้ว" : "ยกเลิกกำหนดซ้อมกู้คืนแล้ว");
  });

  async function downloadZip() {
    setBusy("zip");
    try {
      const res = await fetch("/api/backup/full-zip");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "ดาวน์โหลดชุดเต็มล้มเหลว");
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = `full-backup-${todayISOInThailand()}.zip`; a.click();
      URL.revokeObjectURL(url);
      toast.success("ดาวน์โหลดชุดเต็มสำเร็จ");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ดาวน์โหลดล้มเหลว");
    } finally {
      setBusy(null);
    }
  }

  return (
    <DataPage
      title="สำรองข้อมูล"
      sub="สำรองอัตโนมัติทุกวัน 18:00 น. เก็บย้อนหลัง 7 วัน"
      actions={<button type="button" className="nxr-btn pri" disabled={pending} onClick={backupNow}>{spin("backup", <DatabaseBackup aria-hidden="true" />)}{busy === "backup" ? "กำลังสำรอง…" : "สำรองข้อมูลตอนนี้"}</button>}
    >
      <section className="nx-card nx-still nxdm-hero">
        <h2>
          {latest ? `ถ้าข้อมูลเสียตอนนี้ กู้กลับได้ถึง ${dayLabel(latest.createdAt)} เวลา ${timeLabel(latest.createdAt)} น.` : "ยังไม่มีไฟล์สำรอง"}
          <small>
            {latest
              ? `${backups.length} จุดกู้คืน ย้อนไปถึง ${dayLabel(oldest?.createdAt ?? null)} · กดจุดเพื่อดาวน์โหลดหรือลบไฟล์นั้น`
              : "กด “สำรองข้อมูลตอนนี้” เพื่อสร้างไฟล์แรก"}
          </small>
        </h2>

        {backups.length > 0 && (
          // เรียงเก่า → ใหม่ ซ้ายไปขวาแบบเส้นเวลา (รายการจาก server เรียงใหม่สุดก่อน)
          <div className="nxdm-line" role="group" aria-label="ไฟล์สำรอง เรียงจากเก่าไปใหม่">
            {backups.slice().reverse().map((b) => (
              <button key={b.name} type="button" className="nxdm-dayb" aria-pressed={sel?.name === b.name} onClick={() => setSelName(b.name)}
                aria-label={`ไฟล์สำรองของ ${dayLabel(b.createdAt)} เวลา ${timeLabel(b.createdAt)} ขนาด ${formatBytes(b.size)}${isManual(b.name) ? " กดสำรองเอง" : ""}`}>
                <i className={isManual(b.name) ? "m" : undefined} />
                <b>{dayLabel(b.createdAt)}</b>
                <small>{timeLabel(b.createdAt)}{isManual(b.name) ? " · กดเอง" : ""}</small>
              </button>
            ))}
          </div>
        )}

        {sel && (
          <div className="nxdm-row" style={{ borderTop: "1px solid var(--nx-line)", paddingBottom: 0 }}>
            <div className="nxdm-main">
              <b>
                {formatDateTime(sel.createdAt)}
                {isManual(sel.name) ? <Tag tone="info">กดสำรองเอง · เก็บ 2 วัน</Tag> : sel.name === latest?.name ? <Tag tone="ok">ล่าสุด</Tag> : null}
              </b>
              <small><code>{sel.name}</code> · {formatBytes(sel.size)}</small>
            </div>
            <div className="nxdm-acts">
              <button type="button" className="nxr-btn" disabled={pending} onClick={() => download(sel.name)}>{spin("download", <Download aria-hidden="true" />)}ดาวน์โหลด</button>
              <button type="button" className="nxr-btn dng" disabled={pending} onClick={() => removeFile(sel)}>{spin("delete", <Trash2 aria-hidden="true" />)}ลบไฟล์นี้</button>
            </div>
          </div>
        )}

        <div className="nxdm-acts" style={{ justifyContent: "space-between" }}>
          <p className="nxdm-note"><Tag tone="ok">สำรองอัตโนมัติ</Tag> &nbsp; <Tag tone="info">กดสำรองเอง</Tag></p>
          <button type="button" className="nxr-btn" disabled={pending} onClick={refresh}>{spin("refresh", <RefreshCw aria-hidden="true" />)}โหลดรายการใหม่</button>
        </div>
      </section>

      <div className="nxdm-sec">
        <h2><span>ความมั่นใจว่ากู้ได้จริง</span></h2>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxdm-row">
            <div className="nxdm-main">
              <b>ตรวจไฟล์สำรองล่าสุด{check ? <Tag tone={check.ok ? "ok" : "bad"}>{check.ok ? "ผ่าน" : "ไม่ผ่าน"}</Tag> : <Tag tone="warn">ยังไม่เคยตรวจ</Tag>}</b>
              <small>
                {check
                  ? `${check.ok ? "ครบทุกตาราง จำนวนแถวตรงกับฐานข้อมูล ไม่มีการอ้างอิงขาด" : check.error ?? `พบความผิดปกติ ${anomalies} จุด`} · ไฟล์ ${check.backupFile ?? "-"} · ตรวจเมื่อ ${formatDateTime(check.checkedAt)}`
                  : "ตรวจว่าไฟล์อ่านได้ครบทุกตาราง จำนวนแถวใกล้เคียงฐานข้อมูลจริง และการอ้างอิงไม่ขาด"}
                {" · ตรวจอัตโนมัติทุกวันพุธ"}
              </small>
              {check && anomalies > 0 && (
                <ul className="nxdm-diff">
                  {check.missingTables.length > 0 && <li><b>ตารางหายไปจากไฟล์สำรอง</b> {check.missingTables.join(", ")}</li>}
                  {check.truncatedTables.length > 0 && <li><b>จำนวนแถวไม่ตรงกับที่ประกาศไว้ (ไฟล์อาจถูกตัดตอน)</b> {check.truncatedTables.join(", ")}</li>}
                  {check.countDrift.map((d) => <li key={d.table}><b>{d.table}</b> ฐานข้อมูลจริง {d.live} แถว / ไฟล์สำรอง {d.backup} แถว (ต่าง {d.pct}%)</li>)}
                  {check.fkViolations.map((v) => <li key={v.relation}><b>{v.relation}</b> อ้างอิงขาด {v.count} รายการ (ตัวอย่าง: {v.sample.join(", ")})</li>)}
                </ul>
              )}
            </div>
            <div className="nxdm-acts">
              <button type="button" className="nxr-btn" disabled={pending} onClick={checkNow}>{spin("check", <ScanSearch aria-hidden="true" />)}{busy === "check" ? "กำลังตรวจ…" : "ตรวจตอนนี้"}</button>
            </div>
          </div>

          <div className="nxdm-row">
            <div className="nxdm-main">
              <b>ซ้อมกู้คืนจริง{drills.length === 0 && !due ? <Tag tone="warn">ยังไม่เคยซ้อม</Tag> : <Tag tone={dueTone}>{dueText}</Tag>}</b>
              <small>การตรวจไฟล์ไม่ได้ยืนยันว่ากู้ได้จริง ต้องมีคนลองกู้ไฟล์สำรองลงที่ทดสอบเอง ทุก {DRILL_INTERVAL_MONTHS} เดือน · บันทึกผลแล้วระบบตั้งรอบถัดไปให้ และเตือนในศูนย์แจ้งเตือนก่อนครบ {DRILL_WARN_DAYS} วัน</small>
            </div>
            <div className="nxdm-acts">
              {!editingDue && <button type="button" className="nxr-btn" disabled={pending} onClick={() => setDrillOpen(true)}><ClipboardCheck aria-hidden="true" />บันทึกผลซ้อม</button>}
              {editingDue ? (
                <>
                  <DatePicker className="nxdm-in" style={{ width: "auto" }} aria-label="วันที่ซ้อมกู้คืนครั้งถัดไป (เว้นว่าง = ยกเลิกกำหนด)" value={dueDraft} onChange={(nv: string) => setDueDraft(nv)} quick="future" />
                  <button type="button" className="nxr-btn" disabled={pending} onClick={saveDue}>{spin("drill", null)}บันทึกกำหนด</button>
                  <button type="button" className="nxr-btn" disabled={pending} onClick={() => { setEditingDue(false); setDueDraft(due); }}>ยกเลิก</button>
                </>
              ) : (
                <button type="button" className="nxr-btn" onClick={() => setEditingDue(true)}><CalendarClock aria-hidden="true" />{due ? "เปลี่ยนกำหนด" : "ตั้งกำหนด"}</button>
              )}
            </div>
          </div>

          {/* ประวัติซ้อมกู้คืน — หลักฐาน ISO ไม่มีปุ่มแก้/ลบ (ดู BackupRestoreDrill ใน schema) */}
          <div className="nxdm-drills">
            <h3>ประวัติการซ้อม{drills.length > 0 && <span> · {drills.length} ครั้ง</span>}</h3>
            {drills.length === 0 ? (
              <p className="nxdm-note">ยังไม่มีบันทึก — กด &quot;บันทึกผลซ้อม&quot; หลังลองกู้ไฟล์สำรองลงฐานข้อมูลทดสอบ</p>
            ) : (
              <ul>
                {drills.slice(0, showAllDrills ? drills.length : 5).map((d) => (
                  <li key={d.id}>
                    <span className="d">{formatDate(d.drilledOn)}</span>
                    <span className="t">
                      <b>กู้ลง{drillTargetLabel(d.target)}{d.durationMin != null ? ` · ${durationText(d.durationMin)}` : ""}</b>
                      <small>
                        {d.backupFile} · ตรวจ {d.checks.length} จาก {RESTORE_DRILL_CHECKS.length} ข้อ · โดย {d.byEmail.split("@")[0]}
                        {d.note ? ` · ${d.note}` : ""}
                      </small>
                    </span>
                    <Tag tone={d.result === "pass" ? "ok" : d.result === "partial" ? "warn" : "bad"}>{drillResultLabel(d.result)}</Tag>
                  </li>
                ))}
              </ul>
            )}
            {drills.length > 5 && (
              <button type="button" className="nxr-btn" onClick={() => setShowAllDrills((v) => !v)}>{showAllDrills ? "ย่อรายการ" : `ดูทั้งหมด ${drills.length} ครั้ง`}</button>
            )}
          </div>

          <div className="nxdm-row">
            <div className="nxdm-main">
              <b>ชุดเต็มสำหรับเก็บนอกระบบ (ZIP)</b>
              <small>ข้อมูลทุกตาราง (data.json) และรายการรูปอุปกรณ์ (images-manifest.json ลิงก์ใช้ได้ 1 ชั่วโมง) · ควรเก็บสำเนาไว้นอกระบบเป็นระยะ เช่น Google Drive ของบริษัท</small>
            </div>
            <div className="nxdm-acts">
              <button type="button" className="nxr-btn" disabled={busy === "zip"} onClick={downloadZip}>{spin("zip", <FileArchive aria-hidden="true" />)}ดาวน์โหลดชุดเต็ม</button>
            </div>
          </div>

          <details>
            <summary>จำนวนอุปกรณ์ที่ควรอยู่ในไฟล์สำรอง · {totalAssets.toLocaleString("th-TH")} รายการ<ChevronRight aria-hidden="true" /></summary>
            {categoryBreakdown.length === 0 ? (
              <p className="nxdm-note" style={{ paddingBottom: 16 }}>ยังไม่มีข้อมูลอุปกรณ์ในระบบ</p>
            ) : (
              <div className="nxdm-assets">
                {categoryBreakdown.map((c) => <span key={c.categoryCode}>{c.categoryName}<b>{c.count.toLocaleString("th-TH")}</b></span>)}
              </div>
            )}
          </details>
        </section>
      </div>

      <p className="nxdm-note">
        ไฟล์สำรองเป็น JSON ของข้อมูลทุกตาราง เก็บแยกจากฐานข้อมูลหลักในที่เก็บไฟล์ <code>db-backups</code> ใช้กู้คืนกรณีฉุกเฉินเท่านั้น
        · ไฟล์ที่กดสำรองเองเก็บ 2 วัน และไม่เบียดไฟล์อัตโนมัติ
      </p>
      {dialog}
      {drillOpen && <RestoreDrillDialog backups={backups} onClose={() => setDrillOpen(false)} onSaved={(next) => { setDrillOpen(false); if (next) { setDue(next); setDueDraft(next); } router.refresh(); }} />}
    </DataPage>
  );
}
