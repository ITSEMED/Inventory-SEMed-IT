import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { renderAccessFormOverlay } from "@/lib/access-form-render";
import { ACCESS_GRANT_DOC_META, ACCESS_MODIFY_DOC_META, ACCESS_REVOKE_DOC_META } from "@/lib/utils/access-request-doc-meta";
import type { AccessFormCode } from "@/lib/access-form-fields";

export const runtime = "nodejs";

const FORM_CODE_BY_KIND: Record<string, AccessFormCode> = {
  grant: `FM-IT-${ACCESS_GRANT_DOC_META.formNo}` as AccessFormCode,
  modify: `FM-IT-${ACCESS_MODIFY_DOC_META.formNo}` as AccessFormCode,
  revoke: `FM-IT-${ACCESS_REVOKE_DOC_META.formNo}` as AccessFormCode,
};

/** สตรีม PDF ที่พิมพ์แบบวางค่าทับแม่แบบต้นฉบับจริง (pdf-lib) — คืน 404 ถ้าฟอร์มนี้ยังไม่ได้ตั้งค่าแม่แบบ
 *  หน้า print เรียกใช้เป็นทางเลือกแทน react-pdf เมื่อมีแม่แบบให้ใช้แล้วเท่านั้น */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireCap("access:view");
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  const req = await prisma.accessRequest.findUnique({
    where: { id },
    include: {
      department: { select: { name: true } },
      systems: { include: { option: true } },
      steps: { orderBy: { stepNo: "asc" } },
      accounts: true,
    },
  });
  if (!req) return NextResponse.json({ error: "not found" }, { status: 404 });

  const formCode = FORM_CODE_BY_KIND[req.kind];
  const bytes = await renderAccessFormOverlay(formCode, req);
  if (!bytes) return NextResponse.json({ error: "no template configured" }, { status: 404 });

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${req.requestNo}.pdf"`,
    },
  });
}
