import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage } from "@/components/settings/nx-data-parts";
import { BarcodeScanner } from "@/components/scan/barcode-scanner";

export default function ScanPage() {
  return (
    <PageShell title="สแกนอุปกรณ์" subtitle="ยิงบาร์โค้ดบนสติ๊กเกอร์เพื่อเปิดข้อมูลเครื่อง">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage title="สแกนอุปกรณ์" sub="เล็งกล้องไปที่บาร์โค้ดบนสติ๊กเกอร์ หรือพิมพ์รหัสเอง — เจอแล้วเปิดหน้าของเครื่องหรือรายการในคลังทันที" back={null}>
            {/* ตัวสแกนใช้ร่วมกับหน้าต่างสแกนของหน้าคลัง (อยู่นอก .nasx) จึงยังเขียนด้วยคลาสกลาง —
                .nxsf-wrap ยกเว้นปุ่มข้างในจาก reset ของธีม (ดู nx-theme.css) */}
            <section className="nx-card nx-still nxsf-wrap" style={{ maxWidth: 560, width: "100%", marginInline: "auto" }}>
              <BarcodeScanner />
            </section>
          </DataPage>
        </div>
      </div>
    </PageShell>
  );
}
