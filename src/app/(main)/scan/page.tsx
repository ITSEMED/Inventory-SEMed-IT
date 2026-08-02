import { PageShell } from "@/components/layout/page-shell";
import { BarcodeScanner } from "@/components/scan/barcode-scanner";

export default function ScanPage() {
  return (
    <PageShell title="สแกนอุปกรณ์" subtitle="ยิงบาร์โค้ดบนสติ๊กเกอร์เพื่อเปิดข้อมูลเครื่อง">
      <BarcodeScanner />
    </PageShell>
  );
}
