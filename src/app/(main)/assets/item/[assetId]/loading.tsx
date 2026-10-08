import { TopBar } from "@/components/layout/topbar";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/assets/nx-asset-item.css";

/** โครงร่างตอนโหลดของ /assets/item/[assetId] — จองพื้นที่ตามผังจริง
    (หัวหน้า + ปุ่มจัดการ → แถบ "ตอนนี้" → เส้นเวลา → แถบแท็บ → สองคอลัมน์ของแท็บภาพรวม) (DESIGN.md §12)
    ไม่รู้ asset ID/ชื่อเครื่องจนกว่าจะโหลดเสร็จ ใช้หัวเรื่องกลางไปก่อน */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="รายละเอียดทรัพย์สิน" subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxai">
            <div className="nxr-wrap">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <span className="nx-sk h-20 w-96 max-w-full" />
                <span className="nx-sk h-11 w-80 max-w-full" />
              </div>
              <span className="nx-sk h-[132px]" />
              <span className="nx-sk h-[104px]" />
              <span className="nx-sk h-11 w-full max-w-3xl" />
              <div className="nxai-cols">
                <div className="nxai-col">
                  <span className="nx-sk h-[260px]" />
                  <span className="nx-sk h-[420px]" />
                </div>
                <aside className="nxai-col">
                  <span className="nx-sk h-[220px]" />
                  <span className="nx-sk h-[220px]" />
                </aside>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
