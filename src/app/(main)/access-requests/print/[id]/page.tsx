import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { requireAuth } from "@/lib/actions/_session";
import { buildAccessGrantSpec, buildAccessModifySpec, buildAccessRevokeSpec } from "@/lib/export/access-request-form-specs";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";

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
  const spec = req.kind === "grant" ? await buildAccessGrantSpec(req, siteUrl)
    : req.kind === "modify" ? await buildAccessModifySpec(req, siteUrl)
    : await buildAccessRevokeSpec(req, siteUrl);
  const meta = accessDocMetaForKind(req.kind);
  const filenameByKind: Record<typeof req.kind, string> = { grant: "access-request", modify: "access-modify", revoke: "access-revoke" };

  return (
    <DocumentPreview
      spec={spec}
      filename={`${filenameByKind[req.kind]}-${req.requestNo}`}
      title={`${spec.title} (${meta.formCode})`}
      subtitle={req.requestNo}
      backFallback={`/access-requests/${req.id}`}
    />
  );
}
