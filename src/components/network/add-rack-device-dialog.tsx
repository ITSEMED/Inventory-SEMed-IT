"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { addRackDevice } from "@/lib/actions/racks";

type AssetOption = { id: number; assetId: string; label: string };

export function AddRackDeviceDialog({ rackId, totalU, assets }: { rackId: number; totalU: number; assets: AssetOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<AssetOption | null>(null);
  const [startU, setStartU] = useState("1");
  const [heightU, setHeightU] = useState("1");
  const [pickError, setPickError] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const results = q ? assets.filter((a) => a.assetId.toLowerCase().includes(q) || a.label.toLowerCase().includes(q)).slice(0, 20) : [];

  function reset() { setQuery(""); setPicked(null); setStartU("1"); setHeightU("1"); }

  const isDirty = open && (picked != null || query !== "" || startU !== "1" || heightU !== "1");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) { setPickError("กรุณาเลือกอุปกรณ์"); return; }
    setPickError(null);
    start(async () => {
      const r = await addRackDevice({ rackId, assetId: picked.id, startU: Number(startU) || 1, heightU: Number(heightU) || 1 });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("เพิ่มอุปกรณ์เข้าตู้แล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์เข้าตู้
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (pending) return; guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์เข้าตู้ Rack</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label="อุปกรณ์" required error={pickError ?? undefined}>
              {picked ? (
                <div className="flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                  <span><span className="font-mono text-primary">{picked.assetId}</span> · {picked.label}</span>
                  <button type="button" onClick={() => setPicked(null)} className="text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ..." className="pl-9" />
                  </div>
                  {q && (
                    <div className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-border">
                      {results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                      {results.map((a) => (
                        <button key={a.id} type="button" onClick={() => { setPicked(a); setQuery(""); }}
                          className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                          <span className="font-mono text-xs text-primary">{a.assetId}</span>
                          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{a.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ตำแหน่ง U เริ่มต้น" hint={`1–${totalU}`}><Input type="number" min={1} max={totalU} value={startU} onChange={(e) => setStartU(e.target.value)} /></Field>
              <Field label="ความสูง (U)"><Input type="number" min={1} value={heightU} onChange={(e) => setHeightU(e.target.value)} /></Field>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
