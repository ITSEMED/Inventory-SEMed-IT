"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Search, Loader2, Printer, RefreshCw, Monitor, FileText } from "lucide-react";
import { searchAssetsWithRepairs } from "@/lib/actions/lookups";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";

type Found = { id: number; assetId: string; label: string; category: string; status: string; user: string | null };

export function DeviceReportPicker({ current, pdfSpec, pdfName }: { current?: { id: number; assetId: string; label: string; category: string } | null; pdfSpec?: ReportSpec; pdfName?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(!current);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();

  async function exportPdf() {
    if (!pdfSpec) return;
    setPdfLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...pdfSpec, inkSaver }, `${pdfName ?? "device-report"}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally { setPdfLoading(false); }
  }

  async function printReport() {
    if (!pdfSpec) { window.print(); return; }
    setPdfLoading(true);
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      await printReportPdf({ ...pdfSpec, inkSaver });
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("พิมพ์ PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally { setPdfLoading(false); }
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsWithRepairs(query);
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  const pick = (id: number) => { setOpen(false); router.push(`/repairs/device-report?assetId=${id}`); };

  return (
    <div className="no-print rounded-xl border border-border bg-card/50 p-3">
      {current && !open ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-sm">
            <Monitor className="h-4 w-4 text-primary" />
            <span className="font-mono text-primary">{current.assetId}</span>
            <span className="text-muted-foreground">{current.label} · {current.category}</span>
          </span>
          <div className="ml-auto flex items-center gap-2">
            {pdfSpec && <InkSaverToggle value={inkSaver} onChange={setInkSaver} />}
            <button onClick={() => { setOpen(true); setQuery(""); }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
              <RefreshCw className="h-3.5 w-3.5" /> เปลี่ยนเครื่อง
            </button>
            <button onClick={printReport} disabled={pdfLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60">
              <Printer className="h-3.5 w-3.5" /> พิมพ์
            </button>
            {pdfSpec && (
              <button onClick={exportPdf} disabled={pdfLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110 disabled:opacity-60">
                {pdfLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} {pdfLoading ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">เลือกอุปกรณ์ที่ต้องการดูประวัติซ่อม <span className="text-muted-foreground/60">(แสดงเฉพาะเครื่องที่เคยซ่อม)</span></p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ, serial, ผู้ใช้..."
              className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary/40" />
          </div>
          <div className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-border">
            {loading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</div>}
            {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
            {results.map((r) => (
              <button key={r.id} onClick={() => pick(r.id)} className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                <span className="min-w-0 flex-1 truncate text-sm"><span className="font-mono text-primary">{r.assetId}</span> <span className="text-muted-foreground">{r.label}</span></span>
                <span className="shrink-0 text-2xs text-muted-foreground/70">{r.category}{r.user ? ` · ${r.user}` : ""}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
