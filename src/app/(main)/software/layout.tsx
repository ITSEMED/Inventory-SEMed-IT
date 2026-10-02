import { RequireView } from "@/components/layout/require-view";

export default function SoftwareLayout({ children }: { children: React.ReactNode }) {
  return <RequireView cap="software:view">{children}</RequireView>;
}
