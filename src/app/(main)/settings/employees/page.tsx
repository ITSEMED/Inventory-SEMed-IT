import { redirect } from "next/navigation";

// ย้ายการจัดการพนักงานไปที่ ตั้งค่า → แท็บ "พนักงาน" แล้ว
export default function EmployeesSettingsRedirect() {
  redirect("/settings");
}
