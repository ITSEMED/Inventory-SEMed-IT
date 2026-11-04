import type { Metadata } from "next";
import { TvPlayer } from "./tv-player";

// หน้าเล่นจอประชาสัมพันธ์ — สาธารณะ (ทีวีไม่มี session; อยู่ใน allowlist ของ proxy.ts) อยู่นอก (main) จึงไม่มี app shell
export const metadata: Metadata = { title: "Nexus TV", robots: { index: false, follow: false } };

export default function TvPage() {
  return <TvPlayer />;
}
