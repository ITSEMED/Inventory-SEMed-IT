"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { VisitFields, emptyVisitForm, validateVisitForm, submitVisitForm, type VisitForm, type VendorOption } from "./visit-fields";

export type AssetOption = { id: number; assetId: string; label: string; categoryCode: string; categoryNameTh: string };
export type { VendorOption };

export function CreateVisitDialog({
  assets,
  vendors,
  prefillAsset,
  triggerLabel,
  triggerVariant = "primary",
}: {
  assets: AssetOption[];
  vendors: VendorOption[];
  prefillAsset?: AssetOption;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<AssetOption | null>(prefillAsset ?? null);
  const [form, setForm] = useState<VisitForm>(emptyVisitForm);
  const [pickError, setPickError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const vendorNames = vendors.map((v) => v.name);
  const q = query.trim().toLowerCase();
  const results = q
    ? assets.filter((a) => a.assetId.toLowerCase().includes(q) || a.label.toLowerCase().includes(q)).slice(0, 30)
    : [];

  function reset() {
    setQuery(""); setPicked(prefillAsset ?? null); setForm(emptyVisitForm());
  }

  const isDirty = open && (
    picked !== (prefillAsset ?? null) ||
    JSON.stringify(form) !== JSON.stringify(emptyVisitForm())
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) { setPickError("กรุณาเลือกอุปกรณ์"); return; }
    setPickError(null);
    const err = validateVisitForm(form);
    setFormError(err);
    if (err) return;
    start(async () => {
      const r = await submitVisitForm(picked.id, form, vendors);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (r.warn) toast.warning(r.warn);
      else toast.success("บันทึกการเข้าซ่อมแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      <Button variant={triggerVariant} size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "บันทึกการเข้าซ่อม"}
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>บันทึกการเข้าซ่อมบำรุง (on-site)</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            {!prefillAsset && (
              <Field label="อุปกรณ์" required error={pickError ?? undefined} hint={picked || pickError ? undefined : "ค้นหาด้วย Asset ID, ชื่อเครื่อง, ยี่ห้อ"}>
                {picked ? (
                  <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-xs text-primary">{picked.assetId}</span>{" "}
                      <span className="text-xs text-muted-foreground">{picked.label}</span>
                    </div>
                    <button type="button" onClick={() => setPicked(null)} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ, ยี่ห้อ..." className="pl-9" />
                    </div>
                    {q && (
                      <div className="max-h-48 overflow-y-auto rounded-xl border border-border">
                        {results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                        {results.map((a) => (
                          <button key={a.id} type="button" onClick={() => { setPicked(a); setQuery(""); }}
                            className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                            <span className="font-mono text-xs text-primary">{a.assetId}</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{a.label}</span>
                            <span className="shrink-0 text-2xs text-muted-foreground">{a.categoryNameTh}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </Field>
            )}

            {formError && <p className="text-2xs text-destructive">{formError}</p>}
            <VisitFields value={form} onChange={setForm} vendorNames={vendorNames} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึกการเข้าซ่อม</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
