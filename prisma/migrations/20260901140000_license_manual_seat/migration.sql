-- ที่นั่ง (seat) ที่ไม่ใช่พนักงานและไม่ใช่เครื่องคอม — เช่น mailbox ส่วนกลางของแผนกใน Microsoft 365
--
-- ทำไมต้องมีตารางใหม่ ใช้ license_installations เดิมไม่ได้: ตารางนั้น asset_db_id เป็น NOT NULL
-- ผูกกับ Asset จริงเสมอ (ออกแบบไว้สำหรับ "ซอฟต์แวร์ตัวนี้ลงเครื่องไหนบ้าง") แต่เมลอย่าง hr@semed.co.th
-- ไม่ใช่อุปกรณ์ในทะเบียนและไม่มีวันเป็น จึงบันทึกลงตารางนั้นไม่ได้เลย
--
-- ที่มา: ไฟล์ export จาก M365 (2569-09-01) มี 138 บัญชีที่กิน seat แต่ 18 บัญชีเป็นเมลกลาง/เมลแผนก
-- ระบบเดิมนับ seat จาก Employee.m365Plan อย่างเดียว ตัวเลขบนหน้า /software จึงต่ำกว่าความจริงถาวร
CREATE TABLE "license_manual_seats" (
    "id" SERIAL NOT NULL,
    "license_id" INTEGER NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "note" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "license_manual_seats_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "license_manual_seats_license_id_idx" ON "license_manual_seats"("license_id");

-- กันบันทึกเมลเดิมซ้ำสองครั้งแล้ว seat พองโดยไม่รู้ตัว
CREATE UNIQUE INDEX "license_manual_seats_license_id_label_key" ON "license_manual_seats"("license_id", "label");

ALTER TABLE "license_manual_seats" ADD CONSTRAINT "license_manual_seats_license_id_fkey"
    FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
