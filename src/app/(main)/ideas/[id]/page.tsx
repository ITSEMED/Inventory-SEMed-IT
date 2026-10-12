import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

/**
 * ลิงก์เดิม /ideas/<id> (ผลค้นหา · กฎตรวจคุณภาพข้อมูล · ลิงก์ที่เคยแชร์) — หน้ารายละเอียดรวมเข้าหน้ากระดานแล้ว
 * (รายการซ้าย ใบที่เลือกขึ้นแผงขวา) จึงส่งต่อไปที่ /ideas?id=<id> · ใบที่ไม่มีหรือถูกลบยังคืน 404 เหมือนเดิม
 */
export default async function IdeaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCap("idea:view");
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id)) notFound();

  const idea = await prisma.improvementIdea.findUnique({ where: { id }, select: { deletedAt: true } });
  if (!idea || idea.deletedAt) notFound();

  redirect(`/ideas?id=${id}`);
}
