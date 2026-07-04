"use client";

import { useState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Loader2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { linkDeviceToComputer, searchLinkableDevices } from "@/lib/actions/links";

const CAT_LABEL: Record<string, string> = {
  "02": "จอมอนิเตอร์", "03": "คีย์บอร์ด/เมาส์", "04": "อุปกรณ์เสริม", "05": "UPS",
};

export function LinkDeviceDialog({
  computerAssetId,
  revalidatePath,
}: {
  computerAssetId: number;
  revalidatePath: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: number; assetId: string; categoryCode: string; label: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchLinkableDevices(query);
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open]);

  function link(childAssetId: number) {
    startTransition(async () => {
      const res = await linkDeviceToComputer({ childAssetId, computerAssetId, revalidatePaths: [revalidatePath] });
      if (res.ok) { toast.success("ผูกอุปกรณ์เรียบร้อย"); setOpen(false); setQuery(""); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> ผูกอุปกรณ์
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ผูกอุปกรณ์เข้ากับเครื่องนี้</DialogTitle>
            <DialogDescription>ค้นหาจอมอนิเตอร์ / UPS / อุปกรณ์เสริม ที่ยังไม่ถูกผูก</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหา Asset ID, ยี่ห้อ, serial..."
          />
          <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
            {loading && (
              <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...
              </div>
            )}
            {!loading && results.length === 0 && (
              <div className="px-3 py-3 text-xs text-muted-foreground">ไม่พบอุปกรณ์ที่ผูกได้</div>
            )}
            {!loading && results.map((d) => (
              <button
                key={d.id}
                disabled={pending}
                onClick={() => link(d.id)}
                className="flex w-full items-center justify-between border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04] disabled:opacity-50"
              >
                <div>
                  <p className="font-mono text-xs text-primary">{d.assetId}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {CAT_LABEL[d.categoryCode] ?? d.categoryCode} · {d.label}
                  </p>
                </div>
                <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
