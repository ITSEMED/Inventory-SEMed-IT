"use client";

import { useState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, Users, Building2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { receiveStock, adjustStock, issueStockToCustomer, issueStockToInternal } from "@/lib/actions/stock";
import { searchAssetsAny } from "@/lib/actions/lookups";

type OldAsset = { id: number; assetId: string; label: string; category: string; status: string; user: string | null };

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

// รายชื่อผู้อนุมัติประจำ (เก็บว่าใครอนุมัติ order การเบิก)
const APPROVERS = [
  "รัชชานนท์ เสือสิงห์ · เจ้าหน้าที่เทคโนโลยีสารสนเทศ",
  "จิรพงษ์ ยนแสง · หัวหน้ากลุ่มงานเทคโนโลยีสารสนเทศ",
  "ปรเมศวร์ พันธ์เรืองฤทธิ์ · เจ้าหน้าที่พัฒนาระบบ",
];

export function StockRowActions({
  stockItemId,
  unit,
  onHand,
  departments,
  canConvertToAsset = false,
  employees = [],
  sites = [],
}: {
  stockItemId: number;
  unit: string;
  onHand: number;
  departments: Dept[];
  canConvertToAsset?: boolean;
  employees?: { id: number; fullName: string; department: string | null }[];
  sites?: SiteOpt[];
}) {
  const [open, setOpen] = useState<null | "receive" | "issue" | "adjust">(null);
  const [issueMode, setIssueMode] = useState<"customer" | "internal">("internal");
  const [pending, startTransition] = useTransition();
  const [qty, setQty] = useState("");
  const [newOnHand, setNewOnHand] = useState("");
  const [emp, setEmp] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [note, setNote] = useState("");
  // เบิกให้ลูกค้า (PDPA disclosure log)
  const [recipientOrg, setRecipientOrg] = useState("");
  const [dataCategory, setDataCategory] = useState("");
  const [approverName, setApproverName] = useState("");
  // เบิกใช้ในองค์กร (แปลงเป็น Asset)
  const [siteId, setSiteId] = useState("");
  // รับคืนของเก่าที่เสีย
  const [returnOld, setReturnOld] = useState(false);
  const [oldQuery, setOldQuery] = useState("");
  const [oldResults, setOldResults] = useState<OldAsset[]>([]);
  const [oldLoading, setOldLoading] = useState(false);
  const [oldAsset, setOldAsset] = useState<OldAsset | null>(null);

  useEffect(() => {
    if (!returnOld || oldAsset) return;
    let active = true;
    setOldLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsAny(oldQuery);
      if (active) { setOldResults(r); setOldLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [oldQuery, returnOld, oldAsset]);

  function reset() {
    setQty(""); setNewOnHand(""); setEmp(null); setDeptId(""); setDocumentNo(""); setNote("");
    setRecipientOrg(""); setDataCategory(""); setApproverName(""); setSiteId("");
    setIssueMode("internal");
    setReturnOld(false); setOldQuery(""); setOldResults([]); setOldAsset(null);
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string; createdAssetId?: string }>, msg: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.createdAssetId ? `${msg} — Asset ID: ${res.createdAssetId}` : msg);
        setOpen(null); reset();
      }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen("issue")}>
        <ArrowUpFromLine className="h-3.5 w-3.5" /> เบิก
      </Button>
      <Button variant="outline" size="icon" className="h-8 w-8" title="รับเข้า" onClick={() => setOpen("receive")}>
        <ArrowDownToLine className="h-3.5 w-3.5" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" title="ปรับยอด" onClick={() => { setNewOnHand(String(onHand)); setOpen("adjust"); }}>
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </Button>

      {/* เบิก */}
      <Dialog open={open === "issue"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เบิกของออกจากคลัง</DialogTitle>
            <DialogDescription>คงเหลือ {onHand} {unit}</DialogDescription>
          </DialogHeader>

          {/* เลือกโหมดเบิก — โชว์เสมอ */}
          <div className="mb-1 flex gap-2 rounded-lg border border-border bg-muted/20 p-1">
            <button
              type="button"
              onClick={() => setIssueMode("internal")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                issueMode === "internal" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40"
              )}
            >
              <Users className="h-3.5 w-3.5" /> ใช้ในองค์กร
            </button>
            <button
              type="button"
              onClick={() => setIssueMode("customer")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                issueMode === "customer" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/40"
              )}
            >
              <Building2 className="h-3.5 w-3.5" /> ให้ลูกค้า
            </button>
          </div>

          {/* ── ให้ลูกค้า (บันทึกชื่อบริษัท ไม่เก็บ Asset ID) ── */}
          {issueMode === "customer" && (
            <>
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label>จำนวน ({unit})</Label>
                    <Input type="number" min={1} max={onHand} value={qty} onChange={(e) => setQty(e.target.value)} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>เลขที่เอกสาร</Label>
                    <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label>บริษัท/ลูกค้าที่รับ *</Label>
                  <Input value={recipientOrg} onChange={(e) => setRecipientOrg(e.target.value)} placeholder="เช่น บริษัท เอบีซี จำกัด" />
                </div>
                <div className="grid gap-1.5">
                  <Label>ประเภทข้อมูลที่ส่ง (PDPA)</Label>
                  <Input value={dataCategory} onChange={(e) => setDataCategory(e.target.value)} placeholder="เช่น ผลตรวจสุขภาพ, รูป X-ray" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label>ผู้ดำเนินการส่งมอบ</Label>
                    <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>แผนกผู้เบิก</Label>
                    <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                      <option value="">— เลือกแผนก —</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label>ผู้อนุมัติ</Label>
                  <Select value={approverName} onChange={(e) => setApproverName(e.target.value)}>
                    <option value="">— เลือกผู้อนุมัติ —</option>
                    {APPROVERS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>หมายเหตุ</Label>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
                <Button variant="primary" disabled={pending || !qty || !recipientOrg.trim()}
                  onClick={() => run(() => issueStockToCustomer({
                    stockItemId, quantity: Number(qty), recipientOrg,
                    dataCategory: dataCategory || null,
                    employeeId: emp?.id ?? null,
                    departmentId: deptId ? Number(deptId) : null,
                    approverName: approverName || null,
                    documentNo: documentNo || null, note: note || null,
                  }), "บันทึกการส่งมอบให้ลูกค้าเรียบร้อย")}>
                  {pending ? "กำลังบันทึก..." : "ยืนยันส่งมอบ"}
                </Button>
              </DialogFooter>
            </>
          )}

          {/* ── ใช้ในองค์กร · สร้าง Asset ID อัตโนมัติเสมอ (ลงทะเบียนเป็นทรัพย์สิน IT) ── */}
          {issueMode === "internal" && (
            <>
              <div className="grid gap-3">
                <p className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-[11px] text-muted-foreground">
                  ระบบจะสร้าง Asset ID ให้อัตโนมัติ 1 ชิ้น ลงทะเบียนเป็นทรัพย์สิน IT และหักสต๊อกออก 1 หน่วย
                </p>
                <div className="grid gap-1.5">
                  <Label>ผู้เบิก *</Label>
                  <EmployeeCombobox value={emp} onChange={setEmp} allowCustom={false} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label>แผนก</Label>
                    <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                      <option value="">— เลือกแผนก —</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label>อาคาร/สาขา</Label>
                    <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                      <option value="">— ไม่ระบุ —</option>
                      {sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label>เลขที่เอกสาร</Label>
                    <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>ผู้อนุมัติ</Label>
                    <Select value={approverName} onChange={(e) => setApproverName(e.target.value)}>
                      <option value="">— เลือกผู้อนุมัติ —</option>
                      {APPROVERS.map((a) => <option key={a} value={a}>{a}</option>)}
                    </Select>
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label>หมายเหตุ</Label>
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
                </div>

                {/* รับคืนของเก่าที่เสีย */}
                <div className="rounded-lg border border-border bg-muted/20 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <input type="checkbox" checked={returnOld} onChange={(e) => { setReturnOld(e.target.checked); if (!e.target.checked) setOldAsset(null); }} />
                    พนักงานนำของเก่าที่เสียมาคืนด้วย
                  </label>
                  {returnOld && (
                    <div className="mt-2">
                      {oldAsset ? (
                        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2.5 py-1.5">
                          <span className="min-w-0 flex-1 truncate text-xs"><span className="font-mono text-primary">{oldAsset.assetId}</span> <span className="text-muted-foreground">{oldAsset.label}</span></span>
                          <span className="shrink-0 text-[10px] text-amber-600 dark:text-amber-400">→ ตั้งเป็นชำรุด</span>
                          <button type="button" onClick={() => setOldAsset(null)} className="shrink-0 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                        </div>
                      ) : (
                        <>
                          <Input value={oldQuery} onChange={(e) => setOldQuery(e.target.value)} placeholder="ค้นหาของเก่า: Asset ID, ชื่อ, ผู้ใช้..." />
                          <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-border">
                            {oldLoading && <div className="flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> ค้นหา...</div>}
                            {!oldLoading && oldResults.length === 0 && <div className="px-2.5 py-1.5 text-[11px] text-muted-foreground">ไม่พบ</div>}
                            {oldResults.map((r) => (
                              <button type="button" key={r.id} onClick={() => setOldAsset(r)} className="flex w-full items-center gap-2 border-b border-border px-2.5 py-1.5 text-left last:border-0 hover:bg-foreground/[0.04]">
                                <span className="min-w-0 flex-1 truncate text-[11px]"><span className="font-mono text-primary">{r.assetId}</span> <span className="text-muted-foreground">{r.label}</span></span>
                                <span className="shrink-0 text-[10px] text-muted-foreground/70">{r.category}</span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
                <Button variant="primary" disabled={pending || !emp?.id}
                  onClick={() => emp?.id && run(() => issueStockToInternal({
                    stockItemId, employeeId: emp.id!,
                    departmentId: deptId ? Number(deptId) : null,
                    siteId: siteId ? Number(siteId) : null,
                    approverName: approverName || null,
                    documentNo: documentNo || null, note: note || null,
                    returnedOldAssetId: returnOld && oldAsset ? oldAsset.id : null,
                  }), oldAsset && returnOld ? `สร้าง Asset ใหม่ + ตั้งของเก่า ${oldAsset.assetId} เป็นชำรุด` : "สร้าง Asset จากสต๊อกเรียบร้อย")}>
                  {pending ? "กำลังบันทึก..." : "ยืนยันเบิก + สร้าง Asset"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* รับเข้า */}
      <Dialog open={open === "receive"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>รับของเข้าคลัง</DialogTitle>
            <DialogDescription>คงเหลือปัจจุบัน {onHand} {unit}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>จำนวนที่รับเข้า ({unit})</Label>
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>เลขที่เอกสาร</Label>
              <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>หมายเหตุ</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => run(() => receiveStock({
                stockItemId, quantity: Number(qty), documentNo: documentNo || null, note: note || null,
              }), "รับของเข้าคลังเรียบร้อย")}>
              {pending ? "กำลังบันทึก..." : "ยืนยันรับเข้า"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ปรับยอด */}
      <Dialog open={open === "adjust"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ปรับยอดคงเหลือ</DialogTitle>
            <DialogDescription>ตั้งค่ายอดคงเหลือใหม่ (เช่น หลังตรวจนับสต๊อก)</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>ยอดคงเหลือใหม่ ({unit})</Label>
              <Input type="number" min={0} value={newOnHand} onChange={(e) => setNewOnHand(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>เหตุผล</Label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending}
              onClick={() => run(() => adjustStock({
                stockItemId, newOnHand: Number(newOnHand), note: note || null,
              }), "ปรับยอดเรียบร้อย")}>
              {pending ? "กำลังบันทึก..." : "ยืนยันปรับยอด"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
