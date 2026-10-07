import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import LoginClient from "./login-client";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ · SEMed Nexus",
};

/** หน้านี้มืดเสมอ — ทับ themeColor ของ layout.tsx ไม่ให้แถบ URL บนมือถือเป็นสีขาว (ค่า = --nx-bg โหมดมืด) */
export const viewport: Viewport = {
  themeColor: "#060709",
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
