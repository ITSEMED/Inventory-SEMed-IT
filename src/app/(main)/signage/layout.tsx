import { RequireView } from "@/components/layout/require-view";

/** จอประชาสัมพันธ์ (Digital Signage) — ด่านสิทธิ์ดูของโมดูล (page.tsx มี viewGate ซ้ำตาม ADR 0021) */
export default function SignageLayout({ children }: { children: React.ReactNode }) {
  return <RequireView cap="signage:view">{children}</RequireView>;
}
