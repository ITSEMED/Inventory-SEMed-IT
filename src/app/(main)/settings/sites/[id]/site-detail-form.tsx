"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { updateSiteCoords, updateSiteDetails } from "@/lib/actions/sites";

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
  const [coordsPending, startCoords] = useTransition();
  const [coordsSaved, setCoordsSaved] = useState(false);

  const [addr, setAddr] = useState(address ?? "");
  const [cName, setCName] = useState(contactName ?? "");
  const [cPhone, setCPhone] = useState(contactPhone ?? "");
  const [detailsPending, startDetails] = useTransition();
  const [detailsSaved, setDetailsSaved] = useState(false);

  function saveCoords(e: React.FormEvent) {
    e.preventDefault();
    startCoords(async () => {
      const r = await updateSiteCoords(siteId, String(lat).trim() === "" ? null : parseFloat(lat), String(lng).trim() === "" ? null : parseFloat(lng));
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setCoordsSaved(true);
      setTimeout(() => setCoordsSaved(false), 2500);
      router.refresh();
    });
  }

  function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    startDetails(async () => {
      const r = await updateSiteDetails(siteId, { address: addr.trim(), contactName: cName.trim(), contactPhone: cPhone.trim() });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      setDetailsSaved(true);
      setTimeout(() => setDetailsSaved(false), 2500);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* form ครอบไว้เพื่อให้กด Enter ในช่องแล้วบันทึกได้เลย ไม่ต้องเล็งเมาส์กดปุ่ม */}
      <form onSubmit={saveCoords} className="contents">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="ละติจูด (Latitude)">
            <Input type="number" step="0.000001" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="13.756300" />
          </Field>
          <Field label="ลองจิจูด (Longitude)">
            <Input type="number" step="0.000001" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="100.501800" />
          </Field>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          หาพิกัดได้จาก Google Maps: คลิกขวาที่ตำแหน่ง &gt; เลือกตัวเลขพิกัดที่แสดง
        </p>
        <div className="mt-3 flex items-center gap-3">
          <Button type="submit" variant="primary" size="sm" loading={coordsPending}>บันทึกพิกัด</Button>
          {coordsSaved && <span className="flex items-center gap-1 text-xs font-medium text-primary"><Check className="h-3.5 w-3.5" /> บันทึกแล้ว</span>}
        </div>
      </form>

      <form onSubmit={saveDetails} className="space-y-3 border-t border-border pt-4">
        <Field label="ที่อยู่">
          <Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="เลขที่ ถนน ตำบล อำเภอ จังหวัด" autoComplete="street-address" />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="ชื่อผู้ติดต่อ">
            <Input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="เช่น หัวหน้าแผนก" autoComplete="name" />
          </Field>
          <Field label="เบอร์โทร">
            <Input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="0X-XXXX-XXXX" type="tel" inputMode="tel" autoComplete="tel" />
          </Field>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" size="sm" loading={detailsPending}>บันทึกข้อมูลติดต่อ</Button>
          {detailsSaved && <span className="flex items-center gap-1 text-xs font-medium text-primary"><Check className="h-3.5 w-3.5" /> บันทึกแล้ว</span>}
        </div>
      </form>
    </div>
  );
}
