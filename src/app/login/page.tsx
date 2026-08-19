import { Suspense } from "react";
import type { Metadata } from "next";
import LoginClient from "./login-client";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ · SEMed IT Inventory",
};

/**
 * เปลือกฝั่งเซิร์ฟเวอร์ — มีไว้สองอย่าง: ตั้ง metadata (client component ทำเองไม่ได้)
 * และคร่อม Suspense ให้ LoginClient ที่ใช้ useSearchParams() อ่าน ?timeout=1 / ?reset=1
 */
export default function LoginPage() {
  return (
    <Suspense>
      <LoginClient />
    </Suspense>
  );
}
