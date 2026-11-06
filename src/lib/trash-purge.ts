import "server-only";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/actions/audit";
import { purgeMedia } from "@/lib/storage-cleanup";
import { docPaths, parseSlideDoc } from "@/lib/signage/slide-doc.pure";
import type { TrashKind } from "@/lib/trash-kinds";

/**
 * ลบถาวรหนึ่งรายการจากถังขยะ (แถว + ไฟล์แนบใน Storage + audit) — **ไม่ตรวจสิทธิ์และไม่ล้างแคช**
 * ผู้เรียกต้องตรวจเอง: ปุ่มในหน้าเว็บผ่าน purgeItem() (requireAdmin) · ล้างอัตโนมัติผ่าน cron (CRON_SECRET)
 * อยู่นอกไฟล์ "use server" โดยตั้งใจ — export ในไฟล์นั้นทุกตัวเป็น endpoint ที่เบราว์เซอร์เรียกได้
 */
/**
 * ชื่อ/เลขที่ของรายการ อ่านก่อนลบ — ใส่ลงแถว audit ให้รู้ว่าลบอะไรไป (เดิมบันทึกแค่ entityId
 * หลังลบถาวรแล้วไม่มีทางย้อนหาได้ หน้า /logs เลยขึ้น "ลบถาวรจากถังขยะ" เหมือนกันทุกแถว)
 * ป้ายเดียวกับที่หน้าถังขยะแสดง (listTrash ใน actions/trash.ts) · ไม่พบ = null
 */
async function purgedItemName(kind: Exclude<TrashKind, "asset">, id: number): Promise<string | null> {
  const where = { where: { id } };
  switch (kind) {
    case "employee": return (await prisma.employee.findUnique({ ...where, select: { fullName: true } }))?.fullName ?? null;
    case "department": return (await prisma.department.findUnique({ ...where, select: { name: true } }))?.name ?? null;
    case "software": return (await prisma.softwareLicense.findUnique({ ...where, select: { softwareName: true } }))?.softwareName ?? null;
    case "request": return (await prisma.repairRequest.findUnique({ ...where, select: { requestNo: true } }))?.requestNo ?? null;
    case "procurement": return (await prisma.procurementRequest.findUnique({ ...where, select: { requestNo: true } }))?.requestNo ?? null;
    case "access_request": return (await prisma.accessRequest.findUnique({ ...where, select: { requestNo: true } }))?.requestNo ?? null;
    case "design_request": {
      const r = await prisma.designRequest.findUnique({ ...where, select: { requestNo: true, title: true } });
      return r ? [r.requestNo, r.title].filter(Boolean).join(" ") : null;
    }
    case "idea": return (await prisma.improvementIdea.findUnique({ ...where, select: { ideaNo: true } }))?.ideaNo ?? null;
    case "rca_case": return (await prisma.rcaCase.findUnique({ ...where, select: { caseNo: true } }))?.caseNo ?? null;
    case "budget_project": return (await prisma.budgetProject.findUnique({ ...where, select: { name: true } }))?.name ?? null;
    case "price_comparison": return (await prisma.priceComparison.findUnique({ ...where, select: { compareNo: true } }))?.compareNo ?? null;
    case "signage_screen": return (await prisma.signageScreen.findUnique({ ...where, select: { name: true } }))?.name ?? null;
    case "signage_media": return (await prisma.signageMedia.findUnique({ ...where, select: { name: true } }))?.name ?? null;
    case "expense": return (await prisma.expense.findUnique({ ...where, select: { docNo: true } }))?.docNo ?? null;
    case "purchase_requisition": return (await prisma.purchaseRequisition.findUnique({ ...where, select: { prNo: true } }))?.prNo ?? null;
    case "budget_line": return (await prisma.budgetLine.findUnique({ ...where, select: { name: true } }))?.name ?? null;
    case "pm_batch": return (await prisma.pmBatch.findUnique({ ...where, select: { batchNo: true } }))?.batchNo ?? null;
    case "pm_schedule": return (await prisma.pmSchedule.findUnique({ ...where, select: { pmNo: true } }))?.pmNo ?? null;
    case "contract": return (await prisma.contract.findUnique({ ...where, select: { contractNo: true } }))?.contractNo ?? null;
  }
}

export async function purgeTrashItem(kind: TrashKind, id: number, email: string | null): Promise<{ ok: boolean; error?: string }> {
  try {
    if (kind === "asset") {
      const snap = await prisma.deletedAssetSnapshot.findUnique({ where: { id }, select: { assetId: true, payload: true } });
      if (!snap) return { ok: false, error: "ไม่พบรายการในถังขยะ" };
      await prisma.deletedAssetSnapshot.delete({ where: { id } });
      const imageUrl = (snap.payload as unknown as { asset?: { imageUrl?: string | null } })?.asset?.imageUrl;
      if (imageUrl) await purgeMedia([imageUrl]);
      await logAudit({ entity: "asset", entityRef: snap.assetId, action: "delete", byEmail: email, summary: `ลบถาวรจากถังขยะ: ${snap.assetId}` });
      return { ok: true };
    }
    const name = await purgedItemName(kind, id);
    if (kind === "employee") {
      // เก็บ path รูปก่อนลบ แล้วลบไฟล์ถ้าไม่ถูกใช้ร่วมกับบัญชีผู้ใช้ (กันไฟล์กำพร้า)
      const emp = await prisma.employee.findUnique({ where: { id }, select: { photoPath: true } });
      await prisma.employee.delete({ where: { id } });
      if (emp?.photoPath) {
        const shared = await prisma.appUser.count({ where: { photoPath: emp.photoPath } });
        if (shared === 0) await purgeMedia([emp.photoPath]);
      }
    }
    else if (kind === "department") await prisma.department.delete({ where: { id } });
    else if (kind === "request") {
      // ไฟล์แนบถูกเก็บไว้ตอน soft-delete (เพื่อให้กู้คืนแล้วรูปยังอยู่) — ลบถาวรค่อยเก็บกวาด
      const req = await prisma.repairRequest.findUnique({ where: { id }, select: { attachments: true, requestNo: true } });
      await prisma.repairRequest.delete({ where: { id } });
      await purgeMedia(req?.attachments ?? []);
    }
    else if (kind === "procurement") {
      const req = await prisma.procurementRequest.findUnique({ where: { id }, select: { attachments: true } });
      await prisma.procurementRequest.delete({ where: { id } }); // cascade ลบ ProcurementRequestItem (onDelete: Cascade)
      await purgeMedia(req?.attachments ?? []);
    }
    else if (kind === "access_request") await prisma.accessRequest.delete({ where: { id } }); // cascade ลบ steps/systems/accounts/tokens/tasks
    else if (kind === "design_request") {
      const req = await prisma.designRequest.findUnique({ where: { id }, select: { attachments: true, deliverables: true } });
      await prisma.designRequest.delete({ where: { id } }); // cascade ลบ design_request_pauses (onDelete: Cascade)
      await purgeMedia(req?.attachments ?? []); // deliverables เป็นข้อความอิสระ ไม่ใช่ path ใน storage เสมอไป ไม่ purge
    }
    // ไม่มีไฟล์แนบให้ purge (T-G ตัดช่องแนบไฟล์ออกจากฟอร์มเสนอไอเดีย) — cascade ลบ idea_supporters
    // เอง (onDelete: Cascade) ถ้าไอเดียนี้เคยถูกยกเป็นโครงการแล้ว FK ของ budget_projects.idea_id
    // เป็น ON DELETE SET NULL — โครงการยังอยู่ปกติ แค่ลิงก์ย้อนกลับหายไป
    else if (kind === "idea") await prisma.improvementIdea.delete({ where: { id } });
    // cascade ลบ capa_actions/capa_attachments (แถว) — ไฟล์หลักฐานจริงต้อง purgeMedia เอง · เรื่องที่อ้าง parentCaseId ถึงเคสนี้เป็น SET NULL
    else if (kind === "rca_case") {
      const files = await prisma.capaAttachment.findMany({ where: { action: { rcaCaseId: id } }, select: { filePath: true } });
      await prisma.rcaCase.delete({ where: { id } });
      await purgeMedia(files.map((f) => f.filePath));
    }
    // cascade ลบกิจกรรม/ผลงานรายสัปดาห์/ปัญหา/คำขอแก้ไข/ไฟล์แนบ (onDelete: Cascade ทุกตารางลูก)
    // — ไฟล์แนบยังต้อง purgeMedia เองเพราะ cascade ลบแค่แถวในตาราง ไม่ลบไฟล์จริงใน storage
    else if (kind === "budget_project") {
      const proj = await prisma.budgetProject.findUnique({ where: { id }, select: { attachments: { select: { filePath: true } } } });
      await prisma.budgetProject.delete({ where: { id } });
      await purgeMedia(proj?.attachments.map((a) => a.filePath) ?? []);
    }
    // cascade ลบรายการ/ใบเสนอราคา/บรรทัดราคา/แถวไฟล์แนบ (onDelete: Cascade ทุกตารางลูก) — ไฟล์ใบเสนอราคาจริงต้อง purgeMedia เอง
    else if (kind === "price_comparison") {
      const files = await prisma.priceQuoteAttachment.findMany({ where: { quote: { comparisonId: id } }, select: { filePath: true } });
      await prisma.priceComparison.delete({ where: { id } });
      await purgeMedia(files.map((f) => f.filePath));
    }
    // จอ: ผูกกับ media target (cascade) · รหัสผูกจอ SetNull · ไม่มีไฟล์ใน Storage
    else if (kind === "signage_screen") await prisma.signageScreen.delete({ where: { id } });
    // สื่อ: cascade ลบ target — ไฟล์ภาพ/วิดีโอแนวนอน-แนวตั้งใน Storage ต้อง purgeMedia เอง
    else if (kind === "signage_media") {
      const m = await prisma.signageMedia.findUnique({ where: { id }, select: { landPath: true, portPath: true, thumbPath: true, doc: true } });
      await prisma.signageMedia.delete({ where: { id } });
      await purgeMedia([m?.landPath, m?.portPath, m?.thumbPath, ...docPaths(parseSlideDoc(m?.doc))]);
    }
    // เอกสารการเงิน — ไม่มีไฟล์แนบให้ purge, ลบตรงได้เลย
    else if (kind === "expense") await prisma.expense.delete({ where: { id } });
    else if (kind === "purchase_requisition") await prisma.purchaseRequisition.delete({ where: { id } });
    else if (kind === "budget_line") await prisma.budgetLine.delete({ where: { id } });
    // PM ไม่มีไฟล์แนบให้ purge (checklist/events cascade ลบเอง onDelete: Cascade)
    else if (kind === "pm_schedule") await prisma.pmSchedule.delete({ where: { id } });
    else if (kind === "pm_batch") await prisma.pmBatch.delete({ where: { id } }); // cascade ลบ pm_schedules ลูกทั้งหมด (onDelete: Cascade)
    // ContractAsset/ContractAttachment ลบตาม cascade เอง (onDelete: Cascade ทั้งคู่) — ไฟล์แนบจริง
    // ใน storage ต้อง purgeMedia เองก่อน ไม่งั้นเหลือไฟล์กำพร้าที่ไม่มีแถวไหนอ้างถึงอีกต่อไป
    else if (kind === "contract") {
      const c = await prisma.contract.findUnique({ where: { id }, select: { attachments: { select: { filePath: true } } } });
      await prisma.contract.delete({ where: { id } });
      await purgeMedia(c?.attachments.map((a) => a.filePath) ?? []);
    }
    else await prisma.softwareLicense.delete({ where: { id } });
    // "ลบถาวรจากถังขยะ: <ชื่อ>" — หน้า /logs รวมแถวที่ขึ้นต้นเหมือนกันแล้วใช้ส่วนหลัง ":" เป็นรายชื่อตอนกางดู
    await logAudit({ entity: kind, entityId: id, entityRef: name, action: "delete", byEmail: email, summary: name ? `ลบถาวรจากถังขยะ: ${name}` : "ลบถาวรจากถังขยะ" });
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบถาวรไม่ได้ — ยังมีข้อมูล/ประวัติผูกอยู่ (กู้คืนหรือรวมก่อน)" };
  }
}
