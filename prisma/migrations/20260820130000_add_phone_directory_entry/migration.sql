-- เบอร์ที่ไม่ผูกกับอุปกรณ์ ("เบอร์ลอย") สำหรับ /network/phone-directory — ผู้ใช้แจ้ง 2569-08-20
CREATE TABLE "phone_directory_entries" (
    "id" SERIAL NOT NULL,
    "number" VARCHAR(50) NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "department_id" INTEGER,
    "site_id" INTEGER,
    "note" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "phone_directory_entries_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "phone_directory_entries" ADD CONSTRAINT "phone_directory_entries_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "phone_directory_entries" ADD CONSTRAINT "phone_directory_entries_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;
