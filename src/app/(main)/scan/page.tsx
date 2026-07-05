import { TopBar } from "@/components/layout/topbar";
import { BarcodeScanner } from "@/components/scan/barcode-scanner";

export default function ScanPage() {
  return (
    <div className="flex flex-col">
      <TopBar title="สแกนอุปกรณ์" subtitle="ยิงบาร์โค้ดบนสติ๊กเกอร์เพื่อเปิดข้อมูลเครื่อง" />
      <div className="flex-1 p-6">
        <BarcodeScanner />
      </div>
    </div>
  );
}
