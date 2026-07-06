"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { searchAssetsByCategory } from "@/lib/actions/lookups";
import { openRepair } from "@/lib/actions/repairs";

type Cat = { code: string; nameTh: string };
type Found = { id: number; assetId: string; label: string; serialNo?: string | null; ipAddress?: string | null };

export function OpenRepairDialog({ categories }: { categories: Cat[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [cat, setCat] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);
  const [type, setType] = useState<"repair" | "claim">("repair");
  const [vendorName, setVendorName] = useState("");
  const [cost, setCost] = useState("");
  const [expected, setExpected] = useState("");
  const [symptom, setSymptom] = useState("");

  useEffect(() => {
    if (!cat) { setResults([]); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsByCategory(cat, query);
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [cat, query]);

  function reset() {
    setCat(""); setQuery(""); setResults([]); setPicked(null); setType("repair");
    setVendorName(""); setCost(""); setExpected(""); setSymptom("");
  }

  function submit() {
    if (!picked) return;
    start(async () => {
      const r = await openRepair({
        assetId: picked.id, type, vendorName: vendorName || null, symptom: symptom || null,
        cost: cost ? Number(cost) : null, expectedReturn: expected || null,
      });
      if (r.ok) { toast.success(`เปิดใบงาน ${r.ticketNo}`); setOpen(false); reset(); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เปิดใบงานซ่อม
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>เปิดใบงานซ่อม / เคลม</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>ประเภทอุปกรณ์</Label>
                <Select value={cat} onChange={(e) => { setCat(e.target.value); setPicked(null); }}>
                  <option value="">— เลือกหมวด —</option>
                  {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>งาน</Label>
                <Select value={type} onChange={(e) => setType(e.target.value as "repair" | "claim")}>
                  <option value="repair">ซ่อม</option>
                  <option value="claim">เคลมประกัน</option>
                </Select>
              </div>
            </div>

            {cat && !picked && (
              <div className="grid gap-1.5">
                <Label>เลือกเครื่อง</Label>
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ, serial..." />
                <div className="max-h-48 overflow-y-auto rounded-xl border border-border">
                  {loading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</div>}
                  {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                  {results.map((r) => (
                    <button key={r.id} onClick={() => setPicked(r)} className="flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                      <span><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-[11px] text-muted-foreground">{r.label}</span></span>
                      {(r.serialNo || r.ipAddress) && (
                        <span className="text-[10px] text-muted-foreground/80">
                          {r.serialNo ? `S/N: ${r.serialNo}` : ""}{r.serialNo && r.ipAddress ? " · " : ""}{r.ipAddress ? `IP: ${r.ipAddress}` : ""}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {picked && (
              <>
                <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="h-4 w-4 text-primary" />
                  <span className="font-mono text-xs text-primary">{picked.assetId}</span>
                  <span className="text-[11px] text-muted-foreground">{picked.label}</span>
                  <button onClick={() => setPicked(null)} className="ml-auto text-[11px] text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5"><Label>ร้าน / ศูนย์ซ่อม</Label><Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} /></div>
                  <div className="grid gap-1.5"><Label>ค่าซ่อม (ประมาณ)</Label><Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
                  <div className="grid gap-1.5"><Label>คาดว่าจะได้คืน</Label><Input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} /></div>
                </div>
                <div className="grid gap-1.5"><Label>อาการ / รายละเอียด</Label><Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} /></div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} disabled={pending || !picked}>{pending ? "กำลังบันทึก..." : "เปิดใบงาน"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
