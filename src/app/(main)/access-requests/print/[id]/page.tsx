import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { OverlayDocumentPreview } from "@/components/assets/overlay-document-preview";
import { requireAuth } from "@/lib/actions/_session";
import { buildAccessGrantSpec, buildAccessModifySpec, buildAccessRevokeSpec } from "@/lib/export/access-request-form-specs";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";
import type { AccessFormCode } from "@/lib/access-form-fields";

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

  const meta = accessDocMetaForKind(req.kind);
  const filenameByKind: Record<typeof req.kind, string> = { grant: "access-request", modify: "access-modify", revoke: "access-revoke" };
  const formCode = `FM-IT-${meta.formNo}` as AccessFormCode;

  // ถ้าแอดมินอัปโหลดแม่แบบ PDF ต้นฉบับ + วางตำแหน่งช่องไว้แล้วสำหรับฟอร์มนี้ ใช้ตัวนั้นแทน react-pdf —
  // เอกสารที่พิมพ์ออกมาจะเหมือนต้นฉบับ 100% เพราะเป็นไฟล์เดียวกันจริง ๆ (ดู access-form-render.ts)
  const overlayTemplate = await prisma.accessFormTemplate.findUnique({ where: { formCode }, select: { id: true } });
  if (overlayTemplate) {
    return (
      <OverlayDocumentPreview
        pdfUrl={`/api/access-request/${req.id}/overlay-pdf`}
        filename={`${filenameByKind[req.kind]}-${req.requestNo}`}
        title={`${accessRequestTitleFor(req.kind)} (${meta.formCode})`}
        subtitle={req.requestNo}
        backFallback={`/access-requests/${req.id}`}
      />
    );
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const spec = req.kind === "grant" ? await buildAccessGrantSpec(req, siteUrl)
    : req.kind === "modify" ? await buildAccessModifySpec(req, siteUrl)
    : await buildAccessRevokeSpec(req, siteUrl);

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

function accessRequestTitleFor(kind: "grant" | "modify" | "revoke"): string {
  if (kind === "grant") return "แบบฟอร์มขอสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน";
  if (kind === "modify") return "แบบฟอร์มขอแก้ไขสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน";
  return "แบบฟอร์มขอยกเลิกสิทธิ์การใช้งานระบบเทคโนโลยีสารสนเทศ";
}
