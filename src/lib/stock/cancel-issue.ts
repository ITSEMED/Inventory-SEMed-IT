import { Prisma } from "@prisma/client";
import { thTodayDate } from "@/lib/utils";

/**
 * ยกเลิกรายการเบิกโดยไม่ลบแถว — ใช้ที่เดียวทั้งปุ่มยกเลิกในหน้าคลัง/ใบซ่อม และตอนยกเลิกหรือลบใบซ่อมทั้งใบ
 *
 * รายการเบิกเดิมเปลี่ยนชนิดเป็น `issue_cancelled` (คงจำนวนและคงเหลือที่บันทึกไว้) แล้วลงบรรทัด `cancel` เพิ่ม
 * ที่คืนยอดเข้าคลัง สมุดรับ-จ่ายจึงต่อเนื่องทุกบรรทัด — เดิมลบแถวทิ้ง ทำให้ `balanceAfter` ของบรรทัดที่บันทึก
 * หลังรายการนั้นไม่ตรงกับบรรทัดก่อนหน้า
 *
 * รายงานที่นับยอดเบิกกรอง `txnType: "issue"` อยู่แล้ว จึงไม่นับรายการที่ยกเลิกโดยไม่ต้องแก้ · จุดที่อ่านรายการ
 * โดยไม่กรองชนิด (สมุด ประวัติเบิก-จ่าย อะไหล่ของใบซ่อม) ต้องรู้จักสองชนิดนี้
 *
 * คืนคงเหลือหลังยกเลิก หรือ null เมื่อรายการนี้ไม่ใช่รายการเบิกแล้ว (ถูกยกเลิกไปก่อนโดยคำขอที่มาพร้อมกัน)
 */
export async function cancelIssueInTx(
  tx: Prisma.TransactionClient,
  txn: { id: number; stockItemId: number; quantity: number },
  byEmail: string | null,
  reason?: string | null,
): Promise<number | null> {
  // จองแถวก่อนคืนยอด — สองคำขอพร้อมกันผ่านได้คำขอเดียว ไม่คืนยอดซ้ำ
  const claim = await tx.stockTransaction.updateMany({ where: { id: txn.id, txnType: "issue" }, data: { txnType: "issue_cancelled" } });
  if (claim.count === 0) return null;
  // บวกในคำสั่งเดียว ไม่อ่านมาบวกใน JS (รายการที่เกิดพร้อมกันจะถูกเขียนทับ)
  const rows = await tx.$queryRaw<{ on_hand: number }[]>(
    Prisma.sql`UPDATE stock_items SET on_hand = on_hand + ${txn.quantity} WHERE id = ${txn.stockItemId} RETURNING on_hand`
  );
  const balanceAfter = rows[0]?.on_hand ?? 0;
  await tx.stockTransaction.create({
    data: {
      stockItemId: txn.stockItemId,
      txnType: "cancel",
      quantity: txn.quantity,
      balanceAfter,
      txnDate: thTodayDate(),
      performedByEmail: byEmail,
      note: [`ยกเลิกรายการเบิก #${txn.id}`, reason].filter(Boolean).join(" · "),
    },
  });
  return balanceAfter;
}
