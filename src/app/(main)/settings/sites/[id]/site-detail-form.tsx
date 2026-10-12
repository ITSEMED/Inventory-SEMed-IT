"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { updateSiteCoords, updateSiteDetails } from "@/lib/actions/sites";
import { validateCoords } from "../site-coords-form";

function SaveRow({ pending, saved, label, error }: { pending: boolean; saved: boolean; label: string; error?: string }) {
  return (
    <>
      {error && <p className="nxdm-err" role="alert">{error}</p>}
      <div className="nxloc-acts">
        <button type="submit" className="nxr-btn" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}{pending ? "กำลังบันทึก…" : label}
        </button>
        {saved && <span className="nxloc-saved" role="status"><Check aria-hidden="true" />บันทึกแล้ว</span>}
      </div>
    </>
  );
}

export function SiteDetailForm({ siteId, latitude, longitude, address, contactName, contactPhone }: {
  siteId: number;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
}) {
  const router = useRouter();
  const [lat, setLat] = useState(latitude?.toString() ?? "");
  const [lng, setLng] = useState(longitude?.toString() ?? "");
  const [coordErrors, setCoordErrors] = useState<{ lat?: string; lng?: string; form?: string }>({});
  const [coordsPending, startCoords] = useTransition();
  const [coordsSaved, setCoordsSaved] = useState(false);

  const [addr, setAddr] = useState(address ?? "");
  const [cName, setCName] = useState(contactName ?? "");
  const [cPhone, setCPhone] = useState(contactPhone ?? "");
  const [detailsError, setDetailsError] = useState("");
  const [detailsPending, startDetails] = useTransition();
  const [detailsSaved, setDetailsSaved] = useState(false);

  function saveCoords(e: React.FormEvent) {
    e.preventDefault();
    setCoordsSaved(false);
    const errs = validateCoords(lat, lng);
    setCoordErrors(errs);
    if (Object.keys(errs).length > 0) return;
    startCoords(async () => {
      const r = await updateSiteCoords(siteId, lat.trim() === "" ? null : parseFloat(lat), lng.trim() === "" ? null : parseFloat(lng));
      if (!r.success) { setCoordErrors({ form: r.error ?? "บันทึกไม่สำเร็จ" }); return; }
      setCoordsSaved(true);
      setTimeout(() => setCoordsSaved(false), 2500);
      router.refresh();
    });
  }

  function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setDetailsSaved(false);
    setDetailsError("");
    startDetails(async () => {
      const r = await updateSiteDetails(siteId, { address: addr.trim(), contactName: cName.trim(), contactPhone: cPhone.trim() });
      if (!r.success) { setDetailsError(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setDetailsSaved(true);
      setTimeout(() => setDetailsSaved(false), 2500);
      router.refresh();
    });
  }

  return (
    <>
      {/* form ครอบไว้เพื่อให้กด Enter ในช่องแล้วบันทึกได้เลย ไม่ต้องเล็งเมาส์กดปุ่ม */}
      <form onSubmit={saveCoords} noValidate style={{ display: "grid", gap: 12 }}>
        <div className="nxloc-grid c2">
          <label className="nxdm-fld" htmlFor="sd-lat">ละติจูด
            <input id="sd-lat" className="nxdm-in" type="number" step="0.000001" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="13.756300" aria-invalid={!!coordErrors.lat} aria-describedby={coordErrors.lat ? "sd-lat-e" : undefined} />
            {coordErrors.lat && <span className="nxdm-err" id="sd-lat-e">{coordErrors.lat}</span>}
          </label>
          <label className="nxdm-fld" htmlFor="sd-lng">ลองจิจูด
            <input id="sd-lng" className="nxdm-in" type="number" step="0.000001" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="100.501800" aria-invalid={!!coordErrors.lng} aria-describedby={coordErrors.lng ? "sd-lng-e" : undefined} />
            {coordErrors.lng && <span className="nxdm-err" id="sd-lng-e">{coordErrors.lng}</span>}
          </label>
        </div>
        <p className="nxdm-note">หาพิกัดจาก Google Maps: คลิกขวาที่ตำแหน่ง แล้วเลือกตัวเลขพิกัดที่แสดง · เว้นว่างทั้งสองช่องแล้วบันทึก = ล้างพิกัด</p>
        <SaveRow pending={coordsPending} saved={coordsSaved} label="บันทึกพิกัด" error={coordErrors.form} />
      </form>

      <form onSubmit={saveDetails} style={{ display: "grid", gap: 12, paddingTop: 16, borderTop: "1px solid var(--nx-line)" }}>
        <div className="nxloc-grid c2">
          <label className="nxdm-fld full" htmlFor="sd-addr">ที่อยู่
            <input id="sd-addr" className="nxdm-in" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="เลขที่ ถนน ตำบล อำเภอ จังหวัด" autoComplete="street-address" />
          </label>
          <label className="nxdm-fld" htmlFor="sd-cname">ชื่อผู้ติดต่อ
            <input id="sd-cname" className="nxdm-in" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="เช่น หัวหน้าแผนก" autoComplete="name" />
          </label>
          <label className="nxdm-fld" htmlFor="sd-cphone">เบอร์โทร
            <input id="sd-cphone" className="nxdm-in" value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="0X-XXXX-XXXX" type="tel" inputMode="tel" autoComplete="tel" />
          </label>
        </div>
        <SaveRow pending={detailsPending} saved={detailsSaved} label="บันทึกข้อมูลติดต่อ" error={detailsError} />
      </form>
    </>
  );
}
