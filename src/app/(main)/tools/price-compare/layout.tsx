import { RequireView } from "@/components/layout/require-view";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireView cap="pricecompare:view">{children}</RequireView>;
}
