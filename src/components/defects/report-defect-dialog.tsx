"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { searchAssetsAny } from "@/lib/actions/lookups";
import { retireAsset, markLost } from "@/lib/actions/assets";

type Found = { id: number; assetId: string; label: string; category: string; status: string; user: string | null };

export function ReportDefectDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);
  const [kind, setKind] = useState<"retire" | "lost">("retire");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(query);
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  function reset() { setQuery(""); setResults([]); setPicked(null); setKind("retire"); setReason(""); }

  function submit() {
    if (!picked) return;
    start(async () => {
      const fn = kind === "lost" ? markLost : retireAsset;
      const r = await fn({ assetId: picked.id, note: reason || null, revalidatePaths: ["/defects"] });
      if (r.ok) { toast.success(kind === "lost" ? "บันทึกอุปกรณ์สูญหาย" : "บันทึกอุปกรณ์ชำรุด"); setOpen(false); reset(); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <AlertTriangle className="h-3.5 w-3.5" /> แจ้งอุปกรณ์ชำรุด / สูญหาย
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>แจ้งอุปกรณ์ชำรุด / สูญหาย</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {!picked ? (
              <div className="grid gap-1.5">
                <Label>ค้นหาอุปกรณ์</Label>
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Asset ID, ชื่อ, serial, ผู้ใช้..." autoFocus />
                <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
                  {loading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</div>}
                  {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                  {results.map((r) => (
                    <button key={r.id} onClick={() => setPicked(r)} className="flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                      <span><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-[11px] text-muted-foreground">{r.label}</span></span>
                      <span className="text-[10px] text-muted-foreground/80">{r.category}{r.user ? ` · ${r.user}` : ""}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs text-primary">{picked.assetId}</span> <span className="text-[11px] text-muted-foreground">{picked.label}</span>
                    <p className="text-[10px] text-muted-foreground/80">{picked.category}{picked.user ? ` · ${picked.user}` : ""}</p>
                  </div>
                  <button onClick={() => setPicked(null)} className="shrink-0 text-[11px] text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
                <div className="grid gap-1.5">
                  <Label>ประเภท</Label>
                  <Select value={kind} onChange={(e) => setKind(e.target.value as "retire" | "lost")}>
                    <option value="retire">ชำรุด / เสีย (retired)</option>
                    <option value="lost">สูญหาย (lost)</option>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>สาเหตุ / รายละเอียด</Label>
                  <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น จอเสีย เปิดไม่ติด, ตกน้ำ, ใช้งานหนักจนพัง..." />
                </div>
                <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
                  ระบบจะตั้งสถานะอุปกรณ์เป็น “{kind === "lost" ? "สูญหาย" : "ชำรุด"}” ปลดผู้ใช้งาน และบันทึกลงประวัติ (นำไปออกรายงานได้)
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} disabled={pending || !picked}>{pending ? "กำลังบันทึก..." : "บันทึก"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
