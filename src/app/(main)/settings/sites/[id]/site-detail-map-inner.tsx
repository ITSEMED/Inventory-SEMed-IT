"use client";

import { GoogleMap, Marker, useJsApiLoader } from "@react-google-maps/api";
import { MapPin } from "lucide-react";

export default function SiteDetailMapInner({ name, latitude, longitude }: { name: string; latitude: number | null; longitude: number | null }) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
  const { isLoaded, loadError } = useJsApiLoader({ id: "gmap", googleMapsApiKey: key });

  const notice = (msg: string) => (
    <div className="flex h-[320px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card/40 text-center text-sm text-muted-foreground">
      <MapPin className="h-8 w-8 text-muted-foreground/40" />
      <p className="max-w-md px-6">{msg}</p>
    </div>
  );

  if (latitude == null || longitude == null) return notice("ยังไม่ได้ตั้งพิกัด — กรอกละติจูด/ลองจิจูดด้านล่างแล้วบันทึกก่อน แผนที่จะขึ้นเอง");
  if (!key) return notice("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_GOOGLE_MAPS_API_KEY");
  if (loadError) return notice("โหลด Google Maps ไม่สำเร็จ — ตรวจสอบคีย์และการเปิด Maps JavaScript API + billing");
  if (!isLoaded) return notice("กำลังโหลดแผนที่…");

  const center = { lat: latitude, lng: longitude };

  return (
    <div className="h-[320px] overflow-hidden rounded-xl border border-border">
      <GoogleMap
        mapContainerStyle={{ width: "100%", height: "100%" }}
        center={center}
        zoom={16}
        options={{ streetViewControl: false, mapTypeControl: true, fullscreenControl: true }}
      >
        <Marker position={center} title={name} />
      </GoogleMap>
    </div>
  );
}
