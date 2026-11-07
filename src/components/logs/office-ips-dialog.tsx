"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { saveOfficeIps } from "@/lib/actions/office-ips";
import type { OfficeIp } from "@/lib/client-info.pure";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * IP สาธารณะของบริษัท/สาขา — แถวหน้าสาธารณะ/ล็อกอินไม่สำเร็จที่มาจาก IP เหล่านี้ขึ้นว่า "เครือข่ายบริษัท"
 * ยังไม่ตั้งเลย = ไม่บอกเครือข่าย (ไม่เดาว่าภายนอก) · ปุ่ม "เพิ่ม IP ที่ใช้อยู่ตอนนี้" ใช้ตอนเปิดจากเน็ตของสาขานั้น
 */
export function OfficeIpsDialog({ office, myIp }: { office: OfficeIp[]; myIp: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<OfficeIp[]>(office);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const known = myIp !== "unknown";
  const hasMine = rows.some((r) => r.ip === myIp);

  const openDlg = () => { setRows(office.length ? office : []); setError(null); setOpen(true); };
  const set = (i: number, patch: Partial<OfficeIp>) => { setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r))); setError(null); };
  const save = () => start(async () => {
    const r = await saveOfficeIps(rows);
    if (!r.ok) { setError(r.error); return; }
    toast.success(r.ips.length ? `บันทึก IP ของบริษัท ${r.ips.length} รายการแล้ว` : "ล้าง IP ของบริษัทแล้ว");
    setOpen(false);
    router.refresh();
  });

  return (
    <>
      <button type="button" className="nxr-btn" onClick={openDlg}><Wifi aria-hidden="true" />IP ของบริษัท{office.length ? ` (${office.length})` : ""}</button>
      {/* หน้าต่างอยู่นอก .nasx — ใช้ชิ้นส่วนกลาง ไม่ใช้คลาส nxdm- */}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) setOpen(v); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>IP ของบริษัท</DialogTitle>
            <DialogDescription>IP สาธารณะของสำนักงานและสาขา — ผู้เข้าชมหน้าสาธารณะหรือล็อกอินไม่สำเร็จจาก IP เหล่านี้จะขึ้นว่า “เครือข่ายบริษัท”</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {rows.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่ได้ตั้ง — หน้าบันทึกจะไม่บอกว่ามาจากเครือข่ายไหน</p>}
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                <Input aria-label={`IP แถวที่ ${i + 1}`} value={r.ip} onChange={(e) => set(i, { ip: e.target.value })} placeholder="IP เช่น 183.88.x.x" inputMode="decimal" />
                <Input aria-label={`ชื่อเรียกของ IP แถวที่ ${i + 1}`} value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="ชื่อเรียก เช่น อาคาร 115" />
                <Button variant="ghost" size="icon" aria-label={`ลบ IP ${r.ip || "แถวนี้"}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setRows((rs) => [...rs, { ip: "", label: "" }])}><Plus className="h-4 w-4" aria-hidden="true" />เพิ่มแถว</Button>
              {known && !hasMine && (
                <Button variant="outline" onClick={() => setRows((rs) => [...rs, { ip: myIp, label: "" }])}><Plus className="h-4 w-4" aria-hidden="true" />เพิ่ม IP ที่ใช้อยู่ตอนนี้ ({myIp})</Button>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} onClick={save}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
