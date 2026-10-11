"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { cn, todayISOInThailand, TH_TIME_ZONE } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { runManualBackup, downloadBackup, removeBackup, fetchBackupList } from "@/lib/actions/backup";
import type { BackupFile, CategoryBreakdownRow } from "@/lib/backup";
import { DatabaseBackup, Download, Trash2, Loader2, CheckCircle2, AlertTriangle, ShieldCheck, FileArchive, LayoutGrid, RefreshCw } from "lucide-react";

function formatBytes(bytes: number | null): string {
  if (bytes == null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE,
  });
}

interface Props {
  initialBackups: BackupFile[];
  categoryBreakdown: CategoryBreakdownRow[];
}

export function BackupManager({ initialBackups, categoryBreakdown }: Props) {
  const { confirm, dialog } = useConfirm();
  const [backups, setBackups] = useState(initialBackups);
  const [isPending, startTransition] = useTransition();
  const [busyName, setBusyName] = useState<string | null>(null);
  const [zipLoading, setZipLoading] = useState(false);
  const [isRefreshing, startRefresh] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const totalAssets = categoryBreakdown.reduce((sum, c) => sum + c.count, 0);

  function handleRefreshList() {
    startRefresh(async () => {
      try {
        const fresh = await fetchBackupList();
        setBackups(fresh);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "รีเฟรชรายการล้มเหลว");
      }
    });
  }

  async function handleFullZipDownload() {
    setZipLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/backup/full-zip");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "ดาวน์โหลด Full Backup ล้มเหลว");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `full-backup-${todayISOInThailand()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage({ type: "success", text: "ดาวน์โหลด Full Backup (ZIP) สำเร็จ" });
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "ดาวน์โหลดล้มเหลว" });
    } finally {
      setZipLoading(false);
    }
  }

  function handleBackupNow() {
    setMessage(null);
    startTransition(async () => {
      const res = await runManualBackup();
      if (res.success) {
        setMessage({ type: "success", text: "สำรองข้อมูลสำเร็จ" });
        try {
          const fresh = await fetchBackupList();
          setBackups(fresh);
        } catch {
          // Optimistically prepend if the re-fetch itself fails
          setBackups((prev) => [
            { name: "กำลังอัปเดตรายการ...", size: null, createdAt: new Date().toISOString() },
            ...prev,
          ]);
        }
      } else {
        setMessage({ type: "error", text: res.error ?? "สำรองข้อมูลล้มเหลว" });
      }
    });
  }

  function handleDownload(name: string) {
    setBusyName(name);
    startTransition(async () => {
      const { url } = await downloadBackup(name);
      if (url) {
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
      } else {
        setMessage({ type: "error", text: "ไม่สามารถสร้างลิงก์ดาวน์โหลดได้" });
      }
      setBusyName(null);
    });
  }

  async function handleDelete(name: string) {
    const ok = await confirm({
      title: `ลบไฟล์สำรอง "${name}"?`,
      description: "ไฟล์จะถูกลบถาวรจาก Supabase Storage กู้คืนไม่ได้ — ถ้าเป็นไฟล์สำรองล่าสุด ระบบจะไม่มีจุดกู้คืนของวันนี้",
      confirmLabel: "ลบถาวร",
      tone: "destructive",
    });
    if (!ok) return;
    setBusyName(name);
    startTransition(async () => {
      const res = await removeBackup(name);
      if (res.success) {
        setBackups((prev) => prev.filter((b) => b.name !== name));
      } else {
        setMessage({ type: "error", text: res.error ?? "ลบไฟล์ล้มเหลว" });
      }
      setBusyName(null);
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4.5 w-4.5 text-primary" /> สถานะการสำรองข้อมูล
            </CardTitle>
            <CardDescription>
              ระบบสำรองข้อมูลอัตโนมัติทุกวันเวลา 18:00 น. (ผ่าน Vercel Cron) เก็บย้อนหลัง 7 วัน
              (ไฟล์ที่กดสำรองเองเก็บ 2 วัน และไม่ไปเบียดของอัตโนมัติ)
              — ข้อมูลถูกเก็บแยกใน Supabase Storage bucket &quot;db-backups&quot; แยกจากฐานข้อมูลหลัก
            </CardDescription>
          </div>
          <button
            onClick={handleBackupNow}
            disabled={isPending}
            className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-medium text-primary transition-all hover:bg-primary/15 disabled:opacity-50"
          >
            {isPending && !busyName ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />}
            สำรองข้อมูลตอนนี้
          </button>
        </CardHeader>
        {message && (
          <CardContent className="pt-0">
            <div className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
              message.type === "success"
                ? "border-primary/25 bg-primary/10 text-primary"
                : "border-destructive/25 bg-destructive/10 text-destructive"
            )}>
              {message.type === "success" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
              {message.text}
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <LayoutGrid className="h-4 w-4 text-primary" /> สรุปทรัพย์สินแยกตามประเภท ({totalAssets} รายการ)
            </CardTitle>
            <CardDescription>ใช้ตรวจสอบว่าข้อมูลใน backup ครบถ้วนตามจำนวนอุปกรณ์จริง</CardDescription>
          </div>
          <button
            onClick={handleFullZipDownload}
            disabled={zipLoading}
            className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-sm font-medium transition-all hover:bg-muted/70 disabled:opacity-50"
          >
            {zipLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileArchive className="h-4 w-4" />}
            Full Backup (ZIP + รูปภาพ)
          </button>
        </CardHeader>
        <CardContent>
          {categoryBreakdown.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูลทรัพย์สินในระบบ</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {categoryBreakdown.map((c) => (
                <div key={c.categoryCode} className="rounded-lg border border-border bg-muted/20 p-3">
                  <p className="text-lg font-bold tabular-nums text-foreground">{c.count}</p>
                  <p className="truncate text-xs text-muted-foreground" title={c.categoryName}>{c.categoryName}</p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Full Backup รวมไฟล์ data.json (ข้อมูลทุกตาราง) และ images-manifest.json (ลิงก์รูปภาพ asset ที่ signed ไว้ 1 ชั่วโมง)
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-semibold">ประวัติไฟล์สำรอง ({backups.length})</CardTitle>
          <button
            onClick={handleRefreshList}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-3 w-3", isRefreshing && "animate-spin")} />
            รีเฟรชรายการ
          </button>
        </CardHeader>
        <CardContent className="p-0">
          {backups.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              ยังไม่มีไฟล์สำรอง — กด &quot;สำรองข้อมูลตอนนี้&quot; เพื่อสร้างไฟล์แรก
            </p>
          ) : (
            <>
            {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); เดิมไม่มี overflow-x-auto เลย
                ปุ่ม "ดาวน์โหลด"/"ลบ" มีข้อความยาว บีบลงจอแคบล้นได้ */}
            <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-xs">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-6 py-2.5">ชื่อไฟล์</th>
                  <th className="px-6 py-2.5">ขนาด</th>
                  <th className="px-6 py-2.5">วันที่สร้าง</th>
                  <th className="px-6 py-2.5 text-right">การกระทำ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {backups.map((b) => (
                  <tr key={b.name} className="hover:bg-muted/20">
                    <td className="px-6 py-3 font-mono text-foreground">{b.name}</td>
                    <td className="px-6 py-3 text-muted-foreground">{formatBytes(b.size)}</td>
                    <td className="px-6 py-3 text-muted-foreground">{formatDateTime(b.createdAt)}</td>
                    <td className="px-6 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => handleDownload(b.name)}
                          disabled={isPending && busyName === b.name}
                          className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted/50 disabled:opacity-50"
                        >
                          {busyName === b.name && isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                          ดาวน์โหลด
                        </button>
                        <button
                          onClick={() => handleDelete(b.name)}
                          disabled={isPending && busyName === b.name}
                          className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          ลบ
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            {/* การ์ด (<sm) */}
            <div className="space-y-2 p-3 sm:hidden">
              {backups.map((b) => (
                <div key={b.name} className="space-y-2 rounded-xl border border-border p-3">
                  <p className="break-all font-mono text-xs text-foreground">{b.name}</p>
                  <p className="text-2xs text-muted-foreground">{formatBytes(b.size)} · {formatDateTime(b.createdAt)}</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDownload(b.name)}
                      disabled={isPending && busyName === b.name}
                      className="tap-target flex flex-1 items-center justify-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-muted/50 disabled:opacity-50"
                    >
                      {busyName === b.name && isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      ดาวน์โหลด
                    </button>
                    <button
                      onClick={() => handleDelete(b.name)}
                      disabled={isPending && busyName === b.name}
                      className="tap-target flex flex-1 items-center justify-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        หมายเหตุ: ไฟล์สำรองเป็น JSON ที่มีข้อมูลทุกตารางในระบบ ใช้สำหรับกู้คืนข้อมูลกรณีฉุกเฉินเท่านั้น
        ควรดาวน์โหลดเก็บไว้นอกระบบ (เช่น Google Drive ของบริษัท) เป็นระยะเพื่อความปลอดภัยสูงสุด
      </p>
      {dialog}
    </div>
  );
}
