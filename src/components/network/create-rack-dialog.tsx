"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createRack } from "@/lib/actions/racks";
import { listRackLocations } from "@/lib/actions/lookups";

type SiteOption = { id: number; name: string };

export function CreateRackDialog({ sites, defaultSiteId }: { sites: SiteOption[]; defaultSiteId?: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [siteId, setSiteId] = useState(defaultSiteId ? String(defaultSiteId) : "");
  const [totalU, setTotalU] = useState("42");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [locations, setLocations] = useState<string[]>([]);
  useEffect(() => { listRackLocations().then(setLocations).catch(() => {}); }, []);

  const isDirty = open && (
    name !== "" ||
    siteId !== (defaultSiteId ? String(defaultSiteId) : "") ||
    totalU !== "42" ||
    location !== "" ||
    notes !== ""
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { toast.error("กรุณากรอกชื่อตู้ Rack"); return; }
    if (!siteId) { toast.error("กรุณาเลือกสาขา"); return; }
    start(async () => {
      const r = await createRack({ name, siteId: Number(siteId), totalU: Number(totalU) || 42, location: location || null, notes: notes || null });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("สร้างตู้ Rack แล้ว");
      setOpen(false); setName(""); setLocation(""); setNotes(""); setTotalU("42");
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มตู้ Rack
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มตู้ Rack ใหม่</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <Field label="ชื่อตู้"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น Rack ชั้น 2 อาคาร 115" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="สาขา">
                  <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                    <option value="">เลือกสาขา</option>
                    {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="จำนวน U"><Input type="number" min={1} value={totalU} onChange={(e) => setTotalU(e.target.value)} /></Field>
              </div>
              <Field label="ตำแหน่ง/ห้อง" hint="ไม่บังคับ"><Combobox value={location} onChange={setLocation} options={locations} placeholder="เลือก/พิมพ์ตำแหน่ง" /></Field>
              <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>สร้าง</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
