-- วันลาของผู้ให้บริการต่อช่องรับงาน (นาฬิกา SLA ของช่องนั้นหยุดเดินในวันที่ลา)
CREATE TABLE "service_leaves" (
    "id" SERIAL NOT NULL,
    "stream_id" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "part" VARCHAR(8) NOT NULL DEFAULT 'full',
    "reason" VARCHAR(20) NOT NULL,
    "note" VARCHAR(200),
    "announce" BOOLEAN NOT NULL DEFAULT true,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_leaves_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "service_leaves_stream_id_start_date_idx" ON "service_leaves"("stream_id", "start_date");

ALTER TABLE "service_leaves" ADD CONSTRAINT "service_leaves_stream_id_fkey" FOREIGN KEY ("stream_id") REFERENCES "request_streams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
