"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  createAsset, nextAssetId, getAssetFieldOptions,
  updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail,
} from "@/lib/actions/assets";
import { listCustomFields } from "@/lib/actions/custom-fields";
import { resolveBaseFieldConfig, type ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { assetFieldFlags } from "./asset-field-flags";
import { AssetForm, BLANK_ASSET_FORM, type AssetFormState, type FieldOptions, type CustomFieldDef } from "./asset-form";
import { assetIdTaken } from "@/lib/actions/assets";
import { missingRequiredFields, type MissingField } from "@/lib/assets/required-check";
import { useFormDraft } from "@/lib/use-form-draft";
import { carryOverFields, readPrefill } from "@/lib/assets/asset-prefill";

type Dept = { id: number; name: string };

export function AddAssetDialog({ categoryCode, departments }: { categoryCode: string; departments: Dept[] }) {
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const isRouter = ["10", "11", "13"].includes(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // รหัสที่เพิ่มสำเร็จรอบล่าสุด (พิมพ์ป้ายได้) — null = ไม่มี, array เพราะกด "บันทึกแล้วเพิ่มอีก" ได้หลายชิ้นก่อนปิด dialog
  const [createdAssetIds, setCreatedAssetIds] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const [f, setF] = useState<AssetFormState>({ ...BLANK_ASSET_FORM });
  // นับจำนวนที่เพิ่มสำเร็จระหว่างกด "บันทึกแล้วเพิ่มอีก" ต่อเนื่อง — โชว์ตัวเลือกพิมพ์ป้ายรวมทีเดียวตอนปิด dialog
  // จริง แทนที่จะเด้ง modal ซ้อน modal ทุกครั้งที่บันทึก
  const [batchCreated, setBatchCreated] = useState<string[]>([]);
  const set = <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const [opts, setOpts] = useState<FieldOptions>({ types: [], brands: [], series: [], vendors: [], locations: [] });
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);
  const [fieldConfig, setFieldConfig] = useState<ResolvedFieldConfig>();
  /** ช่องที่ขาดทั้งหมด — เก็บไว้แสดงรวมกัน ไม่ใช่ toast ทีละอันแล้วหายไป */
  const [missing, setMissing] = useState<MissingField[]>([]);
  /** รหัสซ้ำหรือยัง — เช็กขณะพิมพ์ ไม่ต้องรอกดบันทึก */
  const [idTaken, setIdTaken] = useState(false);

  const { draft, applyDraft, clearDraft } = useFormDraft(
    open ? `asset-draft:${categoryCode}` : null,
    f,
    (v) => setF(v),
  );

  // เช็กรหัสซ้ำแบบหน่วง — ของเดิมรู้ตอนกดบันทึก คือหลังกรอกครบ 30–40 ช่องแล้ว
  useEffect(() => {
    const id = f.assetId.trim();
    if (!open || !id) { setIdTaken(false); return; }
    let active = true;
    const t = setTimeout(async () => {
      const taken = await assetIdTaken(id);
      if (active) setIdTaken(taken);
    }, 400);
    return () => { active = false; clearTimeout(t); };
  }, [open, f.assetId]);

  // เปิดฟอร์ม → เติม asset_id เลขล่าสุด+1 อัตโนมัติ (แก้ไขได้) + โหลดตัวเลือก combobox + custom fields
  useEffect(() => {
    if (!open) return;
    let active = true;
    nextAssetId(categoryCode).then((id) => { if (active && id) setF((s) => (s.assetId ? s : { ...s, assetId: id })); });
    getAssetFieldOptions(categoryCode).then((o) => { if (active) setOpts(o); });
    listCustomFields(categoryCode).then((r) => { if (active) setCustomFields(r.filter((f) => f.active).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required }))); });
    resolveBaseFieldConfig(categoryCode).then((c) => { if (active) setFieldConfig(c); });
    return () => { active = false; };
  }, [open, categoryCode]);

  // ปุ่ม "คัดลอก" จากหน้ารายละเอียดอุปกรณ์ (asset-copy-button.tsx) เก็บฟอร์มไว้ก่อนพาไปหน้านี้
  // เช็คตอน mount ครั้งเดียว — ใช้ sessionStorage ไม่ใช้ query string (กัน prerender ตอน build)
  useEffect(() => {
    const p = readPrefill(categoryCode);
    if (p) { setF((s) => ({ ...s, ...p })); setOpen(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(mode: "close" | "again" = "close") {
    const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
    // รวมช่องที่ขาด **ทั้งหมดในครั้งเดียว** — ของเดิมเตือนตัวแรกที่เจอแล้ว return
    // ผู้ใช้จึงต้องกดบันทึกวนหลายรอบกว่าจะรู้ว่าขาดอะไรบ้าง (ตรรกะอยู่ที่ required-check.ts มีเทสต์คุม)
    const miss = missingRequiredFields({
      categoryCode,
      values: f as unknown as Record<string, unknown>,
      fieldConfig: fieldConfig as Record<string, { label: string; required?: boolean; visible?: boolean }> | undefined,
    });
    setMissing(miss);
    if (miss.length > 0) return;
    if (idTaken) return;
    start(async () => {
      const res = await createAsset({
        assetId: f.assetId.trim(),
        categoryCode,
        data: {
          itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
          series: f.series || null, serialNo: f.serialNo || null, location: f.location || null,
          departmentId: f.departmentId ? Number(f.departmentId) : null,
          dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null,
          purchasePrice: num(f.purchasePrice), vendorName: f.vendorName || null,
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost", remark: f.remark || null,
          screenSize: f.screenSize || null, deviceType: isComputer ? (f.deviceType || f.itemType || null) : null,
          acquisitionSource: (f.acquisitionSource || "purchase") as "purchase" | "from_stock" | "donation" | "transfer",
          customData: f.customData,
        },
      });
      if (!res.ok || res.id == null) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      const id = res.id;
      const results: { ok: boolean; error?: string }[] = [];
      if (isComputer) {
        results.push(await updateComputerSpec({
          assetId: id,
          data: {
            deviceType: f.deviceType || f.itemType || null, cpu: f.cpu || null, ram: f.ram || null, vga: f.vga || null,
            monitorInfo: f.monitorInfo || null,
            osLicenseType: (f.osLicenseType || null) as "OEM" | "FPP" | "HOME" | "HOME_OEM" | "PRO" | "VOLUME" | "LINUX" | "NONE" | null,
            edrInstalled: f.edrInstalled,
            anyDeskId: f.anyDeskId || null,
            ...(f.osProductKey ? { osProductKey: f.osProductKey } : {}),
            ...(f.msProductKey ? { msProductKey: f.msProductKey } : {}),
            ...(f.anyDeskPass ? { anyDeskPass: f.anyDeskPass } : {}),
            ...(f.ubuntuPass ? { ubuntuPass: f.ubuntuPass } : {}),
            ...(f.omId ? { omId: f.omId } : {}),
            ...(f.omPass ? { omPass: f.omPass } : {}),
          },
        }));
      }
      if (isMobile) {
        results.push(await updateMobileDetail({
          assetId: id,
          data: {
            phoneNumber: f.phoneNumber || null, imei: f.imei || null, simPackage: f.simPackage || null,
            simPackagePrice: num(f.simPackagePrice), simBillingCycle: f.simBillingCycle || null,
          },
        }));
      }
      if (hasNetSection) {
        results.push(await updateNetworkDetail({
          assetId: id,
          data: {
            ipAddress: f.ipAddress || null, macAddress: f.macAddress || null, firmwareVersion: f.firmwareVersion || null,
            port: num(f.port), deviceNumber: num(f.deviceNumber),
            loginUser: f.loginUser || null,
            ...(f.loginPass ? { loginPass: f.loginPass } : {}),
            ...(f.hikconnectPass ? { hikconnectPass: f.hikconnectPass } : {}),
            ...(isRouter ? {
              publicIp: f.publicIp || null, dhcpRange: f.dhcpRange || null,
              ispProvider: f.ispProvider || null, ispPackage: f.ispPackage || null, ispMonthlyPrice: num(f.ispMonthlyPrice),
              ispContractMonths: num(f.ispContractMonths), ispContractEnd: f.ispContractEnd || null,
              ispSpeedDown: f.ispSpeedDown || null, ispSpeedUp: f.ispSpeedUp || null,
            } : {}),
          },
        }));
      }
      if (categoryCode === "06") {
        results.push(await updatePhoneDetail({ assetId: id, phoneNumber: f.deskPhone || null }));
      }
      const failed = results.find((r) => r && !r.ok);
      const createdId = res.assetId ?? f.assetId.trim();
      if (failed) {
        toast.warning(`เพิ่มอุปกรณ์ ${createdId} แล้ว แต่บันทึกรายละเอียดบางส่วนไม่สำเร็จ: ${failed.error ?? ""}`);
      } else {
        toast.success(`เพิ่มอุปกรณ์ ${createdId} แล้ว`);
      }
      router.refresh();
      setMissing([]);
      clearDraft(); // บันทึกสำเร็จแล้ว ร่างไม่มีประโยชน์อีก

      if (mode === "again") {
        // ไม่ปิด dialog — คงยี่ห้อ/รุ่น/ผู้ขาย/สถานที่/แผนกไว้ ล้างแค่ช่องเอกลักษณ์ (SN/หมายเหตุ/รหัสลับ)
        // แล้วรันเลขรหัสถัดไปให้ทันที เก็บรหัสไว้ถามพิมพ์ป้ายรวมทีเดียวตอนปิด dialog จริง
        // (ไม่เด้ง modal พิมพ์ป้ายซ้อน modal เพิ่มอุปกรณ์ทุกรอบ)
        setBatchCreated((b) => [...b, createdId]);
        setF(carryOverFields(f));
        nextAssetId(categoryCode).then((id) => { if (id) setF((s) => ({ ...s, assetId: id })); });
      } else {
        setOpen(false);
        setF({ ...BLANK_ASSET_FORM });
        // เพิ่มชิ้นเดียวจบ หรือกด "บันทึกแล้วเพิ่มอีก" มาหลายรอบก่อนหน้า → ถามพิมพ์ป้ายรวมทีเดียวตอนปิดจริง
        setCreatedAssetIds([...batchCreated, createdId]);
        setBatchCreated([]);
      }
    });
  }

  // ยกเลิก/ปิด dialog กลางคัน — ถ้าเพิ่งกด "บันทึกแล้วเพิ่มอีก" มาก่อนหน้า (มีของสำเร็จแล้วในรอบนี้)
  // ยังถามพิมพ์ป้ายให้ ไม่ทิ้งไปเฉย ๆ (ของพวกนั้นถูกสร้างจริงใน DB แล้ว ไม่ใช่ร่าง)
  function cancelDialog() {
    setOpen(false);
    setF({ ...BLANK_ASSET_FORM });
    if (batchCreated.length > 0) setCreatedAssetIds(batchCreated);
    setBatchCreated([]);
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
      </Button>
      <Dialog open={open} onOpenChange={(o) => !o && cancelDialog()}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์ใหม่</DialogTitle></DialogHeader>

          {/* ร่างที่ค้างอยู่ — ไม่เติมให้เอง เพราะผู้ใช้จะงงว่าค่าพวกนี้มาจากไหน ให้กดเลือกเอง */}
          {draft && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2 text-xs">
              <span className="text-foreground">มีร่างที่กรอกค้างไว้</span>
              <button type="button" onClick={applyDraft} className="rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 font-medium text-primary hover:bg-primary/15">
                กู้คืนร่าง
              </button>
              <button type="button" onClick={clearDraft} className="rounded-lg px-2 py-1 text-muted-foreground hover:text-foreground">
                ทิ้งร่าง
              </button>
            </div>
          )}

          {/* รหัสซ้ำรู้ตั้งแต่ตอนพิมพ์ ไม่ต้องกรอกครบ 40 ช่องก่อนแล้วค่อยรู้ */}
          {idTaken && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/[0.07] px-3 py-2 text-xs text-destructive">
              รหัส <span className="font-mono font-semibold">{f.assetId.trim()}</span> ถูกใช้ไปแล้ว — เปลี่ยนเป็นรหัสอื่นก่อนบันทึก
            </p>
          )}

          {/* ช่องที่ขาดแสดงรวมกันและค้างอยู่จนกว่าจะแก้ ไม่ใช่ toast ที่หายไปใน 4 วินาที */}
          {missing.length > 0 && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/[0.07] px-3 py-2 text-xs text-destructive">
              <p className="font-semibold">ยังกรอกไม่ครบ {missing.length} ช่อง</p>
              <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                {missing.map((m) => <li key={m.key}>· {m.label}</li>)}
              </ul>
            </div>
          )}

          {batchCreated.length > 0 && (
            <p className="rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2 text-xs text-foreground">
              เพิ่มไปแล้ว {batchCreated.length} ชิ้นในรอบนี้: <span className="font-mono">{batchCreated.join(", ")}</span>
            </p>
          )}
          <AssetForm mode="add" categoryCode={categoryCode} value={f} set={set} opts={opts} departments={departments} customFields={customFields} fieldConfig={fieldConfig} />
          <DialogFooter>
            <Button variant="ghost" onClick={cancelDialog} disabled={pending}>ยกเลิก</Button>
            <Button variant="outline" onClick={() => submit("again")} loading={pending} disabled={!f.assetId.trim() || idTaken}>บันทึกแล้วเพิ่มอีก</Button>
            <Button variant="primary" onClick={() => submit("close")} loading={pending} disabled={!f.assetId.trim() || idTaken}>เพิ่ม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!createdAssetIds} onOpenChange={(o) => !o && setCreatedAssetIds(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์สำเร็จ</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {createdAssetIds && createdAssetIds.length > 1 ? (
              <>เพิ่มอุปกรณ์ {createdAssetIds.length} ชิ้นเรียบร้อยแล้ว: <span className="font-mono font-semibold text-foreground">{createdAssetIds.join(", ")}</span> ต้องการพิมพ์สติกเกอร์ป้ายทั้งหมดเลยไหม?</>
            ) : (
              <>เพิ่มอุปกรณ์ <span className="font-mono font-semibold text-foreground">{createdAssetIds?.[0]}</span> เรียบร้อยแล้ว ต้องการพิมพ์สติกเกอร์ป้ายอุปกรณ์นี้เลยไหม?</>
            )}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreatedAssetIds(null)}>ข้าม</Button>
            <Button
              variant="primary"
              className="gap-1.5"
              onClick={() => {
                const ids = createdAssetIds ?? [];
                setCreatedAssetIds(null);
                router.push(`/assets/labels?preselect=${encodeURIComponent(ids.join(","))}`);
              }}
            >
              <Printer className="h-3.5 w-3.5" /> พิมพ์ป้าย
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
