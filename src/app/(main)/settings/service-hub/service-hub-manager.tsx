"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, ExternalLink, Undo2 } from "lucide-react";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { SERVICE_HUB_TITLE_MAX, SERVICE_HUB_DESC_MAX, type ServiceHubOverrideMap } from "@/lib/public-service-overrides";
import { saveServiceHubOverrides } from "@/lib/actions/service-hub";
import { ConfigPage, OwnTag, SaveBar } from "@/components/settings/nx-config-parts";

type Row = {
  key: ServiceKey;
  defaultTitle: string;
  defaultDesc: string;
  hubTitle: string;
  hubDesc: string;
};

/**
 * แก้ข้อความการ์ดทุกบริการในหน้าเดียวแล้วบันทึกครั้งเดียว — พับไว้ กางแก้ทีละบริการ (ผู้ใช้เลือก 2569-10-11)
 * ค่าที่พิมพ์ในช่องคือ "override" — เว้นว่าง = ไม่มี override (ใช้ค่าเริ่มต้นที่โชว์เป็น placeholder)
 * ตัวอย่างการ์ดข้างช่องเปลี่ยนตามที่พิมพ์ทันที ปุ่ม "ใช้ค่าเริ่มต้น" ล้างทั้ง 2 ช่อง (ยังไม่บันทึกจนกว่าจะกด "บันทึก")
 */
export function ServiceHubManager({ initial }: { initial: Row[] }) {
  const router = useRouter();
  const [base, setBase] = React.useState<Row[]>(initial);
  const [rows, setRows] = React.useState<Row[]>(initial);
  const [openKey, setOpenKey] = React.useState<ServiceKey | null>(initial[0]?.key ?? null);
  const [busy, setBusy] = React.useState(false);

  const dirtyCount = rows.reduce((n, r, i) => n + (r.hubTitle !== base[i].hubTitle ? 1 : 0) + (r.hubDesc !== base[i].hubDesc ? 1 : 0), 0);

  function update(key: ServiceKey, patch: Partial<Pick<Row, "hubTitle" | "hubDesc">>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function save() {
    setBusy(true);
    const payload: ServiceHubOverrideMap = {};
    for (const r of rows) payload[r.key] = { hubTitle: r.hubTitle, hubDesc: r.hubDesc };
    const res = await saveServiceHubOverrides(payload);
    setBusy(false);
    if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
    setBase(rows);
    toast.success("บันทึกแล้ว — หน้า /service ใช้ข้อความชุดใหม่ทันที");
    router.refresh();
  }

  return (
    <ConfigPage
      title="ข้อความหน้ารวมบริการ"
      sub="ชื่อและคำอธิบายบนการ์ดของหน้า /service ที่พนักงานสแกน QR เข้ามา · แก้แล้วมีผลทันที ไม่กระทบสี ไอคอน หรือลิงก์ของการ์ด"
      actions={<a className="nxr-btn" href="/service" target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />เปิดหน้า /service</a>}
    >
      <section className="nx-card nx-still nxcfg-card">
        {rows.map((r) => {
          const Icon = PUBLIC_SERVICES[r.key].icon;
          const own = !!(r.hubTitle || r.hubDesc);
          const isOpen = openKey === r.key;
          const title = r.hubTitle.trim() || r.defaultTitle, desc = r.hubDesc.trim() || r.defaultDesc;
          return (
            <div key={r.key} className="nxcfg-acc">
              <button type="button" className="nxcfg-acch" aria-expanded={isOpen} aria-controls={`svc-${r.key}`} onClick={() => setOpenKey(isOpen ? null : r.key)}>
                <ChevronRight aria-hidden="true" />
                <i aria-hidden="true"><Icon /></i>
                <b>{title}</b>
                <small>{desc}</small>
                <span><OwnTag show={own} /></span>
              </button>
              {isOpen && (
                <div className="nxcfg-accb" id={`svc-${r.key}`}>
                  <div className="nxcfg-flds">
                    <label>
                      <span>ชื่อที่แสดง (ว่าง = ค่าเริ่มต้น)<em>{r.hubTitle.length}/{SERVICE_HUB_TITLE_MAX}</em></span>
                      <input className="nxcfg-in" value={r.hubTitle} placeholder={r.defaultTitle} maxLength={SERVICE_HUB_TITLE_MAX} disabled={busy}
                        onChange={(e) => update(r.key, { hubTitle: e.target.value })} />
                    </label>
                    <label>
                      <span>คำอธิบาย (ว่าง = ค่าเริ่มต้น)<em>{r.hubDesc.length}/{SERVICE_HUB_DESC_MAX}</em></span>
                      <input className="nxcfg-in" value={r.hubDesc} placeholder={r.defaultDesc} maxLength={SERVICE_HUB_DESC_MAX} disabled={busy}
                        onChange={(e) => update(r.key, { hubDesc: e.target.value })} />
                    </label>
                  </div>
                  <div className="nxcfg-prev" aria-label="ตัวอย่างการ์ด">
                    <small>ตัวอย่างบนหน้า /service</small>
                    <b>{title}</b>
                    <span>{desc}</span>
                  </div>
                  {own && (
                    <div className="full">
                      <button type="button" className="nxr-btn" disabled={busy} onClick={() => update(r.key, { hubTitle: "", hubDesc: "" })}>
                        <Undo2 aria-hidden="true" />ใช้ค่าเริ่มต้น
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
      <SaveBar dirtyCount={dirtyCount} saving={busy} onSave={save} onUndo={() => setRows(base)} saveLabel="บันทึกทั้งหมด" />
    </ConfigPage>
  );
}
