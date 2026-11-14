import Link from "@/components/ui/link";
import { ArrowRight, ChevronLeft } from "lucide-react";

/** แถวทางออกบนสุดของหน้าคลังความรู้สาธารณะ — ซ้าย: กลับ (หมวดของเอกสาร หรือหน้าบริการ) · ขวา: แจ้งปัญหา */
export function KbPublicNav({ backHref = "/service", backLabel = "บริการทั้งหมด" }: { backHref?: string; backLabel?: string }) {
  return (
    <nav className="nxsf-nav" aria-label="ทางออก">
      <Link href={backHref}>
        <ChevronLeft aria-hidden="true" />
        {backLabel}
      </Link>
      <Link href="/report-issue">แจ้งปัญหา</Link>
    </nav>
  );
}

/** ไม่พบ / ยังไม่มีเอกสาร — ไม่ทำทางตัน: คนที่สแกน QR มายืนอยู่หน้าเครื่องที่มีปัญหา ให้แจ้งฝ่าย IT ได้เลย */
export function KbPublicEmpty({ title, body }: { title: string; body: string }) {
  return (
    <section className="nxtk-nf">
      <h1>{title}</h1>
      <p>{body} ถ้าเครื่องมีปัญหา แจ้งฝ่าย IT ได้เลย</p>
      <div className="nxsf-acts">
        <Link className="nxsf-send" href="/report-issue">
          แจ้งปัญหาให้ฝ่าย IT <ArrowRight aria-hidden />
        </Link>
        <Link className="nxsf-alt" href="/service">
          บริการทั้งหมด
        </Link>
      </div>
    </section>
  );
}
