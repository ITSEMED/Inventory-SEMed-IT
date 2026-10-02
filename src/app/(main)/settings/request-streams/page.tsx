import { redirect } from "next/navigation";

/** หน้านี้ถูกรวมเข้า /settings/service-desk แล้ว (ADR 0023) — คงเส้นทางไว้ให้บุ๊กมาร์ก/ลิงก์เก่าไม่ตาย */
export default function RequestStreamsSettingsRedirect() {
  redirect("/settings/service-desk?tab=streams");
}
