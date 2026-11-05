import type { Metadata, Viewport } from "next";
import JoinClient from "./join-client";

/** หน้าลับสมัครเป็นผู้ใช้ด้วย Key สมัคร — ไม่มีลิงก์จากหน้าไหนในเว็บ และไม่ให้เครื่องมือค้นหาเก็บ
 *  แบบหน้าจอ docs/mockups/signup-key.html · action: lib/actions/signup-join.ts */
export const metadata: Metadata = {
  title: "สมัครเป็นผู้ใช้งาน · Nexus",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  themeColor: "#060709",
};

export default function JoinPage() {
  return <JoinClient />;
}
