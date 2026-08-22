import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { requireAuth } from "@/lib/actions/_session";
import { buildAccessGrantSpec, buildAccessRevokeSpec } from "@/lib/export/access-request-form-specs";
import { ACCESS_GRANT_DOC_META, ACCESS_REVOKE_DOC_META } from "@/lib/utils/access-request-doc-meta";

export default async function AccessRequestPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) notFound();

  await requireAuth();

  const req = await prisma.accessRequest.findUnique({
    where: { id },
    include: {
      department: { select: { name: true } },
      systems: { include: { option: true } },
      steps: { orderBy: { stepNo: "asc" } },
      accounts: true,
    },
  });
  if (!req) notFound();

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const spec = req.kind === "grant"
    ? await buildAccessGrantSpec(req, siteUrl)
    : await buildAccessRevokeSpec(req, siteUrl);
  const meta = req.kind === "grant" ? ACCESS_GRANT_DOC_META : ACCESS_REVOKE_DOC_META;

  return (
    <DocumentPreview
      spec={spec}
      filename={`${req.kind === "grant" ? "access-request" : "access-revoke"}-${req.requestNo}`}
      title={`${spec.title} (${meta.formCode})`}
      subtitle={req.requestNo}
      backFallback={`/access-requests/${req.id}`}
    />
  );
}
