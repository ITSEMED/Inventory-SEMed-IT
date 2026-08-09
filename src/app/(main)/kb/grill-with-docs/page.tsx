import { PageShell } from "@/components/layout/page-shell";
import { GrillWithDocsForm } from "@/components/kb/grill-with-docs-form";

export const dynamic = "force-dynamic";

export default function KbGrillWithDocsPage() {
  return (
    <PageShell title="สร้างบทความจากคู่มืออุปกรณ์" subtitle="คลังความรู้ (KEDB) — ร่างด้วย AI">
      <GrillWithDocsForm />
    </PageShell>
  );
}
